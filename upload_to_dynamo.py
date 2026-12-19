import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from decimal import Decimal
import boto3
from boto3.dynamodb.types import TypeSerializer

REGION = "ap-south-1"
TABLE_NAME = "FogModeSchedules"
DEFAULT_DATA_DIR = os.environ.get(
    "RAIL_DATA_DIR",
    os.path.dirname(os.path.abspath(__file__)),
)
DAY_ORDER = ("SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT")
SERIALIZER = TypeSerializer()


def format_running_days(running_days_obj):
    if not isinstance(running_days_obj, dict):
        return ",".join(DAY_ORDER)
    active = [d for d in DAY_ORDER if running_days_obj.get(d)]
    if not active:
        return ",".join(DAY_ORDER)
    return ",".join(active)


def build_items(stations_path, trains_path):
    with open(stations_path, "r", encoding="utf-8") as f:
        raw_stations = json.load(f)

    stations = {}
    for st in raw_stations:
        code = str(st.get("code", "")).strip().upper()
        if not code:
            continue
        coords = st.get("coordinates") or {}
        stations[code] = {
            "name": str(st.get("name", code)),
            "lat": coords.get("latitude"),
            "lng": coords.get("longitude"),
        }

    with open(trains_path, "r", encoding="utf-8") as f:
        trains = json.load(f)

    # Deduplicate by (station_code, train_number) in case a train loops a station
    dedup = {}
    for train in trains:
        t_no = str(train.get("trainNumber", "")).strip()
        if not t_no:
            continue
        t_name = str(train.get("trainName", "")).strip()
        t_type = str(train.get("type", "")).strip()
        running_days = format_running_days(train.get("runningDays"))
        route = train.get("completeOrderedRoute") or []

        for stop in route:
            st_code = str(stop.get("stationCode", "")).strip().upper()
            if not st_code:
                continue
            st_info = stations.get(st_code, {})
            arr = stop.get("arrivalTime")
            dep = stop.get("departureTime")
            item = {
                "station_code": st_code,
                "train_number": t_no,
                "train_name": t_name,
                "train_type": t_type,
                "arrival": str(arr) if arr else "None",
                "departure": str(dep) if dep else "None",
                "day": int(stop.get("journeyDay", 1) or 1),
                "stop_seq": int(stop.get("sequence", 0) or 0),
                "station_name": str(st_info.get("name") or stop.get("stationName") or st_code),
                "running_days": running_days,
            }
            lat = st_info.get("lat")
            lng = st_info.get("lng")
            if lat is not None and lng is not None:
                item["lat"] = Decimal(str(lat))
                item["lng"] = Decimal(str(lng))
            dedup[(st_code, t_no)] = item

    return stations, list(dedup.values())


def serialize_item(item):
    return {k: SERIALIZER.serialize(v) for k, v in item.items()}


def write_chunk(client, chunk):
    written = 0
    for i in range(0, len(chunk), 25):
        batch = chunk[i : i + 25]
        req = {
            TABLE_NAME: [{"PutRequest": {"Item": serialize_item(it)}} for it in batch]
        }
        attempt = 0
        while req.get(TABLE_NAME):
            resp = client.batch_write_item(RequestItems=req)
            unprocessed = resp.get("UnprocessedItems") or {}
            if unprocessed.get(TABLE_NAME):
                attempt += 1
                time.sleep(min(2.0, 0.1 * (2 ** attempt)))
                req = unprocessed
            else:
                break
        written += len(batch)
    return written


def main():
    data_dir = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_DATA_DIR
    stations_path = os.path.join(data_dir, "stations.json")
    trains_path = os.path.join(data_dir, "trains.json")
    write_lookup = "--update-lookup" in sys.argv

    start = time.time()
    print(f"Loading from {data_dir}...")
    stations, items = build_items(stations_path, trains_path)
    total = len(items)
    print(f"Prepared {total:,} unique (station_code, train_number) items across {len(stations):,} stations.")

    if write_lookup:
        with open("stations_lookup.json", "w", encoding="utf-8") as f:
            json.dump(stations, f, separators=(",", ":"))
        print("Updated stations_lookup.json.")

    client = boto3.client("dynamodb", region_name=REGION)
    workers = 8
    chunk_size = 2500
    chunks = [items[i : i + chunk_size] for i in range(0, total, chunk_size)]

    print(f"Uploading {total:,} items to '{TABLE_NAME}' ({REGION}) in {len(chunks)} chunks using {workers} workers...")
    uploaded = 0
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = [pool.submit(write_chunk, client, ch) for ch in chunks]
        for fut in as_completed(futures):
            uploaded += fut.result()
            if uploaded % 25000 < chunk_size or uploaded == total:
                elapsed = time.time() - start
                rate = uploaded / max(elapsed, 0.1)
                print(f"Uploaded {uploaded:,} / {total:,} ({elapsed:.1f}s, {rate:,.0f} items/s)")

    print(f"DONE! Uploaded {uploaded:,} items in {time.time() - start:.1f} seconds.")


if __name__ == "__main__":
    main()

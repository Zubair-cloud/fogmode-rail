import json
import time
from decimal import Decimal
import boto3

REGION = "ap-south-1"
TABLE_NAME = "FogModeSchedules"
JSON_FILE = "fogmode_railways_clean.json"

def main():
    start = time.time()
    print(f"Loading {JSON_FILE}...")
    with open(JSON_FILE, "r", encoding="utf-8") as f:
        data = json.load(f)

    stations = data.get("stations", {})
    schedules = data.get("schedules", [])
    total = len(schedules)
    print(f"Loaded {total:,} schedule stops across {len(stations):,} stations.")

    # Save a lightweight stations lookup file for Lambda (lat/lng for weather API)
    with open("stations_lookup.json", "w", encoding="utf-8") as f:
        json.dump(stations, f, separators=(",", ":"))
    print("Saved stations_lookup.json (use this inside Lambda for fast lat/lng lookup).")

    dynamodb = boto3.resource("dynamodb", region_name=REGION)
    table = dynamodb.Table(TABLE_NAME)

    uploaded = 0
    print(f"Starting batch upload to DynamoDB table '{TABLE_NAME}'...")

    # overwrite_by_pkeys prevents DuplicateItem errors if a train loops a station
    with table.batch_writer(overwrite_by_pkeys=["station_code", "train_number"]) as batch:
        for row in schedules:
            st_code = str(row.get("station_code", "")).strip()
            t_no = str(row.get("train_number", "")).strip()
            if not st_code or not t_no:
                continue

            st_info = stations.get(st_code, {})
            item = {
                "station_code": st_code,
                "train_number": t_no,
                "train_name": str(row.get("train_name", "")),
                "arrival": str(row.get("arrival", "None")),
                "departure": str(row.get("departure", "None")),
                "day": int(row.get("day", 1) or 1),
                "stop_seq": int(row.get("id", 0) or 0),
                "station_name": str(st_info.get("name", st_code)),
            }

            lat = st_info.get("lat")
            lng = st_info.get("lng")
            if lat is not None and lng is not None:
                item["lat"] = Decimal(str(lat))
                item["lng"] = Decimal(str(lng))

            batch.put_item(Item=item)
            uploaded += 1

            if uploaded % 10000 == 0:
                elapsed = time.time() - start
                print(f"Uploaded {uploaded:,} / {total:,} ({elapsed:.1f}s elapsed)...")

    elapsed = time.time() - start
    print(f"DONE! Uploaded {uploaded:,} items in {elapsed:.1f} seconds.")

if __name__ == "__main__":
    main()
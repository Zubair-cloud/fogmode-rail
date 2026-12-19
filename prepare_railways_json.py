import json
import urllib.request

# Direct raw GitHub URLs from datameet/railways
URLS = {
    "stations": "https://raw.githubusercontent.com/datameet/railways/master/stations.json",
    "trains": "https://raw.githubusercontent.com/datameet/railways/master/trains.json",
    "schedules": "https://raw.githubusercontent.com/datameet/railways/master/schedules.json",
}

def download_json(url):
    print(f"Downloading {url}...")
    with urllib.request.urlopen(url) as resp:
        return json.loads(resp.read().decode("utf-8"))

def main():
    # 1. Process Stations (only code, name, lat, lng for Weather API)
    raw_stations = download_json(URLS["stations"])
    stations_clean = {}
    for feat in raw_stations.get("features", []):
        props = feat.get("properties", {})
        geom = feat.get("geometry") or {}
        coords = geom.get("coordinates") or [None, None]
        code = props.get("code")
        if code:
            stations_clean[code] = {
                "name": props.get("name", ""),
                "lat": coords[1],
                "lng": coords[0],
            }

    # 2. Process Trains (only number, name, type)
    raw_trains = download_json(URLS["trains"])
    trains_clean = {}
    for feat in raw_trains.get("features", []):
        props = feat.get("properties", {})
        t_no = props.get("number")
        if t_no:
            trains_clean[t_no] = {
                "name": props.get("name", ""),
                "type": props.get("type", "EXP"),
            }

    # 3. Process Schedules (keep minimal fields for DynamoDB)
    raw_schedules = download_json(URLS["schedules"])
    schedules_clean = []
    # To limit for quick testing, change None to e.g. 100
    MAX_TRAINS = None  
    seen_trains = set()

    for row in raw_schedules:
        t_no = row.get("train_number")
        if not t_no:
            continue
        if MAX_TRAINS and t_no not in seen_trains and len(seen_trains) >= MAX_TRAINS:
            continue
        seen_trains.add(t_no)

        st_code = row.get("station_code")
        if not st_code or st_code not in stations_clean:
            continue

        schedules_clean.append({
            "station_code": st_code,
            "train_number": t_no,
            "train_name": trains_clean.get(t_no, {}).get("name", row.get("train_name", "")),
            "arrival": row.get("arrival", "None"),
            "departure": row.get("departure", "None"),
            "day": int(row.get("day", 1) or 1),
            "id": int(row.get("id", 0) or 0), # stop sequence
        })

    output = {
        "stations": stations_clean,
        "schedules_count": len(schedules_clean),
        "trains_count": len(seen_trains),
        "schedules": schedules_clean,
    }

    out_file = "fogmode_railways_clean.json"
    with open(out_file, "w", encoding="utf-8") as f:
        json.dump(output, f, separators=(",", ":")) # minified for smaller size

    print(f"Done! Saved {out_file} | Trains: {len(seen_trains)} | Stops: {len(schedules_clean)}")

if __name__ == "__main__":
    main()
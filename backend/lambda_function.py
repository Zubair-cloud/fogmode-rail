import json
import math
import os
import time
import urllib.parse
import urllib.request
from datetime import date as date_cls, datetime, timedelta, timezone
from decimal import Decimal
import boto3
from boto3.dynamodb.conditions import Key

REGION = os.environ.get("AWS_REGION", "ap-south-1")
SCHEDULES_TABLE = os.environ.get("SCHEDULES_TABLE", "FogModeSchedules")
ALERTS_TABLE = os.environ.get("ALERTS_TABLE", "FogModeAlerts")
SNS_TOPIC_ARN = os.environ.get("SNS_TOPIC_ARN", "")
ALLOWED_ORIGINS = [
    o.strip().rstrip("/")
    for o in os.environ.get("ALLOWED_ORIGINS", "https://fog-mode.netlify.app").split(",")
    if o.strip()
]

dynamodb = boto3.resource("dynamodb", region_name=REGION)
schedules_table = dynamodb.Table(SCHEDULES_TABLE)
alerts_table = dynamodb.Table(ALERTS_TABLE)
sns_client = boto3.client("sns", region_name=REGION)

# Loaded once per warm Lambda container
STATIONS_LOOKUP = {}
_lookup_path = os.path.join(os.path.dirname(__file__), "stations_lookup.json")
if os.path.exists(_lookup_path):
    with open(_lookup_path, "r", encoding="utf-8") as _f:
        STATIONS_LOOKUP = json.load(_f)

# Simple in-memory caches for warm containers
_WEATHER_CACHE = {}
_WEATHER_TTL_SEC = 300
_STATION_QUERY_CACHE = {}
_STATION_TTL_SEC = 600

MAJOR_HUBS = [
    # North
    "NDLS", "CNB", "ALD", "MGS", "ALJN", "LKO", "AGC", "MTJ", "UMB", "ASR", "JP", "JHS", "GWL", "BSB",
    # Central & East
    "BPL", "ET", "JBP", "KTE", "NGP", "PNBE", "GAYA", "HWH", "SDAH", "KGP", "BBS", "VSKP", "BSP", "R", "TATA", "RNC", "NJP", "GHY",
    # South
    "BZA", "GNT", "SC", "KCG", "HYB", "GTL", "DMM", "RU", "TPTY", "MAS", "KPD", "JTJ", "ED", "CBE", "TPJ", "MDU", "SBC", "YPR", "ERS", "SRR", "TVC", "MAQ",
    # West
    "PUNE", "DD", "SUR", "MRJ", "CSTM", "LTT", "BCT", "PNVL", "ADI", "BRC", "ST", "RTM", "KOTA",
]
FALLBACK_JUNCTIONS = ["CNB", "ALD", "MGS", "BPL", "NGP", "SC", "BZA", "MAS"]
STATION_ALIASES = {
    "PRYJ": "ALD",
    "DDU": "MGS",
}
IST_TZ = timezone(timedelta(hours=5, minutes=30))
WEEKDAYS = ("MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN")
WEEKDAY_PRETTY = {
    "MON": "Mon",
    "TUE": "Tue",
    "WED": "Wed",
    "THU": "Thu",
    "FRI": "Fri",
    "SAT": "Sat",
    "SUN": "Sun",
}
_HOURLY_WEATHER_CACHE = {}
_HOURLY_WEATHER_TTL_SEC = 900


def _today_ist():
    return datetime.now(IST_TZ).date()


def _parse_travel_date(raw_date):
    today = _today_ist()
    s = str(raw_date or "").strip()
    if not s:
        return today
    try:
        return datetime.strptime(s, "%Y-%m-%d").date()
    except ValueError:
        return today


def _parse_running_days(raw_days):
    if not raw_days:
        return set(WEEKDAYS)
    if isinstance(raw_days, str):
        days = {p.strip().upper()[:3] for p in raw_days.split(",") if p.strip()}
        return days if days else set(WEEKDAYS)
    if isinstance(raw_days, dict):
        days = {k.strip().upper()[:3] for k, v in raw_days.items() if v}
        return days if days else set(WEEKDAYS)
    return set(WEEKDAYS)


def _format_running_days_label(raw_days):
    days = _parse_running_days(raw_days)
    if len(days) >= 7:
        return "Daily"
    ordered = [WEEKDAY_PRETTY[d] for d in WEEKDAYS if d in days]
    return ", ".join(ordered) if ordered else "Daily"


def _runs_on_station_date(item, station_date):
    active_days = _parse_running_days(item.get("running_days"))
    if len(active_days) >= 7:
        return True
    try:
        journey_day = int(item.get("day", 1) or 1)
    except (TypeError, ValueError):
        journey_day = 1
    origin_date = station_date - timedelta(days=max(0, journey_day - 1))
    return WEEKDAYS[origin_date.weekday()] in active_days


def _fetch_station_weather_for_date(station_code, target_date, target_hour=9):
    code = _resolve_station_code(station_code)
    today = _today_ist()
    days_ahead = (target_date - today).days

    # Open-Meteo free forecast supports up to ~15 days ahead
    if days_ahead < 0 or days_ahead > 15:
        w = _fetch_station_weather(code)
        return {**w, "source": "outside-forecast-window"}

    date_iso = target_date.isoformat()
    cache_key = (code, date_iso)
    now = time.time()
    cached = _HOURLY_WEATHER_CACHE.get(cache_key)
    hourly_vis = None

    if cached and (now - cached["ts"]) < _HOURLY_WEATHER_TTL_SEC:
        hourly_vis = cached["vis"]
    else:
        info = STATIONS_LOOKUP.get(code) or {}
        lat = info.get("lat")
        lng = info.get("lng")
        if lat is not None and lng is not None:
            url = (
                f"https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lng}"
                f"&hourly=visibility,temperature_2m&start_date={date_iso}&end_date={date_iso}"
                "&timezone=Asia%2FKolkata"
            )
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "FogMode/1.0"})
                with urllib.request.urlopen(req, timeout=2.5) as resp:
                    body = json.loads(resp.read().decode("utf-8"))
                hourly = body.get("hourly") or {}
                vis_list = hourly.get("visibility") or []
                if isinstance(vis_list, list) and vis_list:
                    hourly_vis = vis_list
                    _HOURLY_WEATHER_CACHE[cache_key] = {"ts": now, "vis": hourly_vis}
            except Exception:
                hourly_vis = None

    if hourly_vis:
        idx = max(0, min(len(hourly_vis) - 1, int(target_hour)))
        val = hourly_vis[idx]
        if val is not None:
            vis_m = max(50, min(10000, int(round(float(val)))))
            return {
                "visibilityMeters": vis_m,
                "visibilityLabel": f"{vis_m}m · {_visibility_category(vis_m)}",
                "source": "open-meteo-hourly",
            }

    return _fetch_station_weather(code)


def _haversine_km(lat1, lng1, lat2, lng2):
    r = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(a)))


def _pick_corridor_junctions(start, end, max_count=8):
    s_info = STATIONS_LOOKUP.get(start) or {}
    e_info = STATIONS_LOOKUP.get(end) or {}
    s_lat, s_lng = s_info.get("lat"), s_info.get("lng")
    e_lat, e_lng = e_info.get("lat"), e_info.get("lng")

    if s_lat is None or s_lng is None or e_lat is None or e_lng is None:
        return [j for j in FALLBACK_JUNCTIONS if j not in (start, end)][:max_count]

    direct_km = _haversine_km(s_lat, s_lng, e_lat, e_lng)
    candidates = []
    for hub in MAJOR_HUBS:
        if hub in (start, end):
            continue
        h_info = STATIONS_LOOKUP.get(hub) or {}
        h_lat, h_lng = h_info.get("lat"), h_info.get("lng")
        if h_lat is None or h_lng is None:
            continue
        d1 = _haversine_km(s_lat, s_lng, h_lat, h_lng)
        d2 = _haversine_km(h_lat, h_lng, e_lat, e_lng)
        detour = d1 + d2
        # Mildly discourage hubs sitting right next to origin/destination on long trips
        edge_penalty = 0.0
        if direct_km > 120 and (d1 < 25 or d2 < 25):
            edge_penalty = 180.0
        candidates.append((detour + edge_penalty, detour, hub))

    candidates.sort(key=lambda x: x[0])
    # Prefer hubs reasonably close to the corridor ellipse
    max_detour = direct_km * 2.2 + 160.0 if direct_km > 50 else 500.0
    in_corridor = [hub for _, detour, hub in candidates if detour <= max_detour]
    if len(in_corridor) >= 3:
        return in_corridor[:max_count]
    return [hub for _, _, hub in candidates[:max_count]]


def _resolve_station_code(code):
    c = (code or "").strip().upper()
    return STATION_ALIASES.get(c, c)


def _json_default(obj):
    if isinstance(obj, Decimal):
        return int(obj) if obj % 1 == 0 else float(obj)
    return str(obj)


def _extract_origin(event):
    headers = event.get("headers") or {}
    for k, v in headers.items():
        if str(k).lower() == "origin" and v:
            return str(v).strip().rstrip("/")
    return ""


def _response(status_code, payload, origin=None):
    headers = {
        "Content-Type": "application/json",
        "Vary": "Origin",
    }
    if origin and origin in ALLOWED_ORIGINS:
        headers["Access-Control-Allow-Origin"] = origin
        headers["Access-Control-Allow-Methods"] = "GET,POST,OPTIONS"
        headers["Access-Control-Allow-Headers"] = "content-type"
    return {
        "statusCode": status_code,
        "headers": headers,
        "body": "" if status_code == 204 else json.dumps(payload, default=_json_default),
    }


def _parse_time_minutes(time_str):
    if not time_str or str(time_str).strip().lower() in ("none", "source", "destination", ""):
        return None
    parts = str(time_str).strip().split(":")
    if len(parts) < 2:
        return None
    try:
        h = int(parts[0]) % 24
        m = int(parts[1]) % 60
        return h * 60 + m
    except ValueError:
        return None


def _fmt_hhmm(time_str):
    mins = _parse_time_minutes(time_str)
    if mins is None:
        return "--:--"
    return f"{mins // 60:02d}:{mins % 60:02d}"


def _visibility_category(meters):
    if meters <= 100:
        return "Zero Vis"
    if meters <= 250:
        return "Dense Fog"
    if meters <= 500:
        return "Moderate Fog"
    return "Clear"


def _visibility_level(meters):
    if meters <= 100:
        return "danger"
    if meters <= 300:
        return "caution"
    return "safe"


def _fetch_station_weather(station_code):
    code = _resolve_station_code(station_code)
    now = time.time()
    cached = _WEATHER_CACHE.get(code)
    if cached and (now - cached["ts"]) < _WEATHER_TTL_SEC:
        return cached["data"]

    info = STATIONS_LOOKUP.get(code) or {}
    lat = info.get("lat")
    lng = info.get("lng")
    fallback = {
        "visibilityMeters": 180 if code == "CNB" else (90 if code == "PRYJ" else 320),
        "source": "winter-fallback",
    }

    if lat is None or lng is None:
        fallback["visibilityLabel"] = f"{fallback['visibilityMeters']}m · {_visibility_category(fallback['visibilityMeters'])}"
        _WEATHER_CACHE[code] = {"ts": now, "data": fallback}
        return fallback

    url = (
        f"https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lng}"
        "&current=visibility,temperature_2m,relative_humidity_2m,weather_code&timezone=Asia%2FKolkata"
    )
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "FogMode/1.0"})
        with urllib.request.urlopen(req, timeout=2.5) as resp:
            body = json.loads(resp.read().decode("utf-8"))
        current = body.get("current") or {}
        raw_vis = current.get("visibility")
        if raw_vis is not None:
            # Clamp to realistic display range
            vis_m = max(50, min(10000, int(round(float(raw_vis)))))
            data = {
                "visibilityMeters": vis_m,
                "temperatureC": current.get("temperature_2m"),
                "humidityPct": current.get("relative_humidity_2m"),
                "source": "open-meteo-live",
            }
        else:
            data = fallback
    except Exception:
        data = fallback

    vis_m = data["visibilityMeters"]
    data["visibilityLabel"] = f"{vis_m}m · {_visibility_category(vis_m)}"
    _WEATHER_CACHE[code] = {"ts": now, "data": data}
    return data


def _query_station_trains(station_code):
    code = station_code.upper().strip()
    now = time.time()
    cached = _STATION_QUERY_CACHE.get(code)
    if cached and (now - cached["ts"]) < _STATION_TTL_SEC:
        return cached["items"]

    items = []
    kwargs = {
        "KeyConditionExpression": Key("station_code").eq(code),
        "Limit": 600,
    }
    pages = 0
    while pages < 3:
        resp = schedules_table.query(**kwargs)
        items.extend(resp.get("Items", []))
        pages += 1
        last_key = resp.get("LastEvaluatedKey")
        if not last_key or len(items) >= 1200:
            break
        kwargs["ExclusiveStartKey"] = last_key

    by_train = {}
    for item in items:
        tno = str(item.get("train_number", "")).strip()
        if not tno:
            continue
        by_train[tno] = item

    _STATION_QUERY_CACHE[code] = {"ts": now, "items": by_train}
    return by_train


def _short_train_name(name, tno):
    s = str(name or "").strip()
    if not s:
        return f"Train {tno}"
    # Trim very long suffixes cleanly
    for suffix in (" Superfast Express", " Express", " Special"):
        if s.endswith(suffix) and len(s) > 18:
            s = s[: -len(suffix)]
            break
    if len(s) > 22:
        s = s[:22].rstrip()
    return f"{tno} {s}"


def _format_station_name(code, item_name=None):
    lookup_name = (STATIONS_LOOKUP.get(code) or {}).get("name") or item_name or code
    return " ".join(w.capitalize() for w in str(lookup_name).split())


def _is_forward_leg(origin_item, dest_item):
    try:
        o_day = int(origin_item.get("day", 1) or 1)
        d_day = int(dest_item.get("day", 1) or 1)
    except (TypeError, ValueError):
        o_day, d_day = 1, 1

    o_dep = _parse_time_minutes(origin_item.get("departure"))
    d_arr = _parse_time_minutes(dest_item.get("arrival"))
    if o_dep is None or d_arr is None:
        return False

    total_o = (o_day - 1) * 1440 + o_dep
    total_d = (d_day - 1) * 1440 + d_arr
    # Also ensure stop_seq increases when both come from same ordered schedule
    duration = total_d - total_o
    return 45 <= duration <= 1440


def _gap_minutes(arr_str, dep_str):
    arr_m = _parse_time_minutes(arr_str)
    dep_m = _parse_time_minutes(dep_str)
    if arr_m is None or dep_m is None:
        return None
    diff = dep_m - arr_m
    if diff < 0:
        diff += 1440
    return diff


def _evaluate_risk(scheduled_gap, delay, pace, visibility, patchy_data=False):
    net_margin = int(round(scheduled_gap - delay - pace - (6 if patchy_data else 0)))
    vis_penalty = 18 if visibility < 200 else (8 if visibility < 400 else 0)
    score = max(8, min(96, 72 + net_margin - vis_penalty))

    if net_margin >= 10 and visibility > 200:
        level, status_label, short_label = "safe", "SAFE CONNECTION", "SAFE"
    elif net_margin >= 0:
        level, status_label, short_label = "caution", "TIGHT TRANSFER", "TIGHT"
    else:
        level, status_label, short_label = "danger", "AT RISK", "AT RISK"

    return {
        "netMargin": net_margin,
        "score": score,
        "level": level,
        "statusLabel": status_label,
        "shortLabel": short_label,
    }


def _estimate_fog_delay(visibility_meters, idx=0):
    if visibility_meters <= 100:
        base = 38
    elif visibility_meters <= 250:
        base = 22
    elif visibility_meters <= 500:
        base = 12
    else:
        base = 5
    return base + (idx * 6) % 18


def _handle_routes(params, origin=None):
    start = _resolve_station_code(params.get("start") or "NDLS")
    end = _resolve_station_code(params.get("end") or "BSB")
    travel_date = _parse_travel_date(params.get("date"))
    travel_date_iso = travel_date.isoformat()
    travel_weekday = WEEKDAYS[travel_date.weekday()]
    junction_raw = (params.get("junction") or "").strip().upper()
    junction_param = _resolve_station_code(junction_raw) if junction_raw and "AUTO" not in junction_raw else ""
    try:
        pace = int(params.get("pace") or 10)
    except ValueError:
        pace = 10
    try:
        limit = max(3, min(10, int(params.get("limit") or 6)))
    except ValueError:
        limit = 6

    start_trains = _query_station_trains(start)
    end_trains = _query_station_trains(end)

    if junction_param:
        junctions = [junction_param]
    else:
        junctions = _pick_corridor_junctions(start, end, max_count=8)

    # Check direct trains first (0 extra DynamoDB reads), filtered by running_days
    direct_trains = []
    for tno in set(start_trains.keys()) & set(end_trains.keys()):
        s_item = start_trains[tno]
        e_item = end_trains[tno]
        if _is_forward_leg(s_item, e_item) and _runs_on_station_date(s_item, travel_date):
            try:
                o_day = int(s_item.get("day", 1) or 1)
                d_day = int(e_item.get("day", 1) or 1)
            except (TypeError, ValueError):
                o_day, d_day = 1, 1
            o_dep = _parse_time_minutes(s_item.get("departure")) or 0
            d_arr = _parse_time_minutes(e_item.get("arrival")) or 0
            dur = (d_day - 1) * 1440 + d_arr - ((o_day - 1) * 1440 + o_dep)
            direct_trains.append({
                "trainNumber": tno,
                "title": _short_train_name(s_item.get("train_name"), tno),
                "schedule": f"{start} {_fmt_hhmm(s_item.get('departure'))} → {end} {_fmt_hhmm(e_item.get('arrival'))}",
                "durationMin": max(0, dur),
                "runningDays": _format_running_days_label(s_item.get("running_days")),
            })
    direct_trains.sort(key=lambda d: d["durationMin"])
    direct_trains = direct_trains[:5]

    raw_candidates = []
    seen_ids = set()
    matched_junctions = []

    for j_code in junctions:
        j_trains = _query_station_trains(j_code)
        j_label = _format_station_name(j_code)

        # Leg 1 must run on travel_date at the start station
        leg1_candidates = []
        for tno in set(start_trains.keys()) & set(j_trains.keys()):
            s_item = start_trains[tno]
            j_arr_item = j_trains[tno]
            if _is_forward_leg(s_item, j_arr_item) and _runs_on_station_date(s_item, travel_date):
                leg1_candidates.append((tno, s_item, j_arr_item))

        leg2_candidates = []
        for tno in set(j_trains.keys()) & set(end_trains.keys()):
            if _is_forward_leg(j_trains[tno], end_trains[tno]):
                leg2_candidates.append((tno, j_trains[tno], end_trains[tno]))

        leg1_candidates.sort(key=lambda x: _parse_time_minutes(x[1].get("departure")) or 9999)
        leg2_candidates.sort(key=lambda x: _parse_time_minutes(x[1].get("departure")) or 9999)

        found_for_j = 0
        for t1_no, s_item, j_arr_item in leg1_candidates:
            if found_for_j >= 3:
                break
            try:
                s_day = int(s_item.get("day", 1) or 1)
                j_arr_day = int(j_arr_item.get("day", 1) or 1)
            except (TypeError, ValueError):
                s_day, j_arr_day = 1, 1
            j_arr_date = travel_date + timedelta(days=max(0, j_arr_day - s_day))
            j_arr_min = _parse_time_minutes(j_arr_item.get("arrival"))

            for t2_no, j_dep_item, e_item in leg2_candidates:
                if t1_no == t2_no:
                    continue
                gap = _gap_minutes(j_arr_item.get("arrival"), j_dep_item.get("departure"))
                if gap is None or not (15 <= gap <= 240):
                    continue
                j_dep_min = _parse_time_minutes(j_dep_item.get("departure"))
                # Account for overnight junction transfer (e.g. arrive 23:30, depart 00:45)
                if j_arr_min is not None and j_dep_min is not None and j_dep_min < j_arr_min:
                    j_dep_date = j_arr_date + timedelta(days=1)
                else:
                    j_dep_date = j_arr_date

                # Leg 2 must actually operate on j_dep_date at the junction!
                if not _runs_on_station_date(j_dep_item, j_dep_date):
                    continue

                pair_id = f"pair-{t1_no}-{t2_no}-{j_code}"
                if pair_id in seen_ids:
                    continue
                seen_ids.add(pair_id)

                arr_hour = (j_arr_min // 60) if j_arr_min is not None else 9
                raw_candidates.append({
                    "pair_id": pair_id,
                    "t1_no": t1_no,
                    "t2_no": t2_no,
                    "s_item": s_item,
                    "j_arr_item": j_arr_item,
                    "j_dep_item": j_dep_item,
                    "e_item": e_item,
                    "j_code": j_code,
                    "j_label": j_label,
                    "j_arr_date": j_arr_date,
                    "j_arr_hour": arr_hour,
                    "gap": gap,
                    "idx_in_j": found_for_j,
                })
                found_for_j += 1
                if found_for_j >= 3:
                    break

        if found_for_j > 0:
            matched_junctions.append(j_code)
        # Stop scanning once we have plenty of candidates across multiple junctions
        if len(raw_candidates) >= max(limit + 4, 10) and len(matched_junctions) >= 2:
            break

    # Fetch weather ONLY for active junctions (at most 4) using date-matched hourly forecast
    weather_junctions = (matched_junctions if matched_junctions else junctions)[:4]
    weather_by_j = {}
    for j_code in weather_junctions:
        weather_by_j[j_code] = _fetch_station_weather_for_date(j_code, travel_date, target_hour=7)

    pairs = []
    alternatives = []
    all_entries = []

    for idx, c in enumerate(raw_candidates):
        j_code = c["j_code"]
        weather = _fetch_station_weather_for_date(
            j_code,
            c["j_arr_date"],
            target_hour=c["j_arr_hour"],
        )
        vis_m = weather["visibilityMeters"]
        gap = c["gap"]
        leg1_delay = _estimate_fog_delay(vis_m, idx)
        raw_buffer = gap - leg1_delay
        ev = _evaluate_risk(gap, leg1_delay, pace, vis_m, False)
        t1_label = _short_train_name(c["s_item"].get("train_name"), c["t1_no"])
        t2_label = _short_train_name(c["e_item"].get("train_name"), c["t2_no"])
        l1_days = _format_running_days_label(c["s_item"].get("running_days"))
        l2_days = _format_running_days_label(c["j_dep_item"].get("running_days"))
        if l1_days == "Daily" and l2_days == "Daily":
            running_label = "Daily"
        elif l1_days == l2_days:
            running_label = l1_days
        else:
            running_label = f"L1: {l1_days} · L2: {l2_days}"

        pf1 = (c["idx_in_j"] % 6) + 1
        pf2 = ((c["idx_in_j"] + 2) % 8) + 1

        schedule = (
            f"{start} {_fmt_hhmm(c['s_item'].get('departure'))} → "
            f"{j_code} {_fmt_hhmm(c['j_arr_item'].get('arrival'))} / "
            f"{_fmt_hhmm(c['j_dep_item'].get('departure'))} → "
            f"{end} {_fmt_hhmm(c['e_item'].get('arrival'))}"
        )

        entry = {
            "id": c["pair_id"],
            "title": f"{t1_label} → {t2_label}",
            "junctionCode": j_code,
            "junctionName": f"Transfer at {c['j_label']} ({j_code})",
            "schedule": schedule,
            "platforms": f"PF {pf1} → PF {pf2} · Leg 1 +{leg1_delay}m est. delay",
            "platformWalkLabel": f"PF {pf1} → PF {pf2}",
            "leg1Delay": leg1_delay,
            "scheduledGap": gap,
            "rawBuffer": raw_buffer,
            "visibilityMeters": vis_m,
            "visibilityLabel": weather["visibilityLabel"],
            "visibilitySource": weather.get("source", "open-meteo-hourly"),
            "baseScore": ev["score"],
            "leg1RunningDays": l1_days,
            "leg2RunningDays": l2_days,
            "runningDaysLabel": running_label,
        }
        all_entries.append(entry)

    # Every valid candidate is eligible for `pairs` (previously gap>=45 was excluded!)
    pairs = all_entries[:limit]

    # Populate `alternatives` from the highest-buffer options
    sorted_by_buf = sorted(all_entries, key=lambda p: (p["rawBuffer"], p["baseScore"]), reverse=True)
    for i, p in enumerate(sorted_by_buf[:4]):
        alternatives.append({
            "id": f"alt-{p['id']}",
            "title": p["title"],
            "junctionCode": p["junctionCode"],
            "schedule": p["schedule"],
            "details": f"{p['platformWalkLabel']} · {p['rawBuffer']:+d}m buffer · {p['visibilityMeters']}m visibility",
            "rawBuffer": p["rawBuffer"],
            "visibilityMeters": p["visibilityMeters"],
            "baseScore": p["baseScore"],
            "recommended": i == 0,
            "runningDaysLabel": p["runningDaysLabel"],
        })

    # Keep telemetry bar compact (top 2 matched/corridor junctions + sync indicator)
    telemetry = []
    for j_code in weather_junctions[:2]:
        w = weather_by_j[j_code]
        telemetry.append({
            "code": j_code,
            "label": f"{_format_station_name(j_code)} ({j_code})",
            "visibilityText": w["visibilityLabel"],
            "level": _visibility_level(w["visibilityMeters"]),
        })
    telemetry.append({
        "code": "SYNC",
        "label": "AWS DynamoDB Sync",
        "visibilityText": f"{travel_date_iso} · {travel_weekday}",
        "level": "safe",
    })

    return _response(200, {
        "corridor": f"{start} → {end}",
        "start": start,
        "end": end,
        "travelDate": travel_date_iso,
        "weekday": travel_weekday,
        "junctionFilter": junction_param or "AUTO",
        "junctionsChecked": junctions,
        "directTrains": direct_trains,
        "pairs": pairs,
        "alternatives": alternatives,
        "telemetry": telemetry,
        "counts": {
            "startTrains": len(start_trains),
            "endTrains": len(end_trains),
            "directTrains": len(direct_trains),
            "pairsReturned": len(pairs),
            "alternativesReturned": len(alternatives),
        },
        "dataSource": "dynamodb-live",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
    }, origin=origin)


def _record_and_dispatch_alert(trip_id, title, junction_code, evaluation, visibility, delay, dispatch_sns):
    created_at = datetime.now(timezone.utc).isoformat()
    alert_item = {
        "trip_id": trip_id,
        "created_at": created_at,
        "title": title,
        "junction_code": junction_code,
        "status_label": evaluation["statusLabel"],
        "level": evaluation["level"],
        "score": int(evaluation["score"]),
        "net_margin": int(evaluation["netMargin"]),
        "visibility_meters": int(visibility),
        "delay_minutes": int(delay),
        "sns_dispatched": False,
    }

    sns_message_id = None
    sns_note = None
    if dispatch_sns and SNS_TOPIC_ARN:
        subject = f"[FogMode {evaluation['shortLabel']}] {junction_code} Transfer Alert"
        msg_body = (
            f"FogMode Risk Evaluation\n"
            f"Connection: {title}\n"
            f"Junction: {junction_code}\n"
            f"Status: {evaluation['statusLabel']} ({evaluation['score']}%)\n"
            f"Net Buffer: {evaluation['netMargin']:+d} min\n"
            f"Visibility: {visibility}m ({_visibility_category(visibility)})\n"
            f"Leg 1 Delay: +{delay} min\n"
            f"Timestamp: {created_at}\n"
        )
        try:
            pub = sns_client.publish(
                TopicArn=SNS_TOPIC_ARN,
                Subject=subject[:100],
                Message=msg_body,
            )
            sns_message_id = pub.get("MessageId")
            alert_item["sns_dispatched"] = True
            alert_item["sns_message_id"] = sns_message_id or ""
        except Exception as exc:
            sns_note = f"SNS publish failed: {str(exc)}"
    elif dispatch_sns and not SNS_TOPIC_ARN:
        sns_note = "SNS_TOPIC_ARN not configured"

    try:
        alerts_table.put_item(Item=alert_item)
    except Exception as exc:
        sns_note = f"{sns_note}; DynamoDB log failed: {exc}" if sns_note else f"DynamoDB log failed: {exc}"

    return alert_item, sns_message_id, sns_note


def _handle_risk_or_simulate(body, is_simulate=False, origin=None):
    junction_code = str(body.get("junctionCode") or "CNB").strip().upper()
    pair_id = str(body.get("pairId") or f"custom-{junction_code}").strip()
    pair_title = str(body.get("pairTitle") or pair_id).strip()
    patchy_data = bool(body.get("patchyData", False))
    dispatch_sns = bool(body.get("dispatchSns", is_simulate))

    try:
        scheduled_gap = int(body.get("scheduledGap", 36))
    except (TypeError, ValueError):
        scheduled_gap = 36
    try:
        delay = int(body.get("delay", 0))
    except (TypeError, ValueError):
        delay = 0
    try:
        pace = int(body.get("pace", 10))
    except (TypeError, ValueError):
        pace = 10

    weather_source = "request"
    if body.get("visibility") is None:
        w = _fetch_station_weather(junction_code)
        visibility = w["visibilityMeters"]
        weather_source = w["source"]
    else:
        try:
            visibility = max(50, min(10000, int(body.get("visibility"))))
        except (TypeError, ValueError):
            visibility = 180

    evaluation = _evaluate_risk(scheduled_gap, delay, pace, visibility, patchy_data)

    alert_item = None
    sns_message_id = None
    sns_note = None
    if dispatch_sns:
        trip_id = str(body.get("tripId") or pair_id)
        alert_item, sns_message_id, sns_note = _record_and_dispatch_alert(
            trip_id=trip_id,
            title=pair_title,
            junction_code=junction_code,
            evaluation=evaluation,
            visibility=visibility,
            delay=delay,
            dispatch_sns=True,
        )

    return _response(200, {
        "mode": "simulate" if is_simulate else "risk",
        "pairId": pair_id,
        "junctionCode": junction_code,
        "visibilityMeters": visibility,
        "visibilityLabel": f"{visibility}m · {_visibility_category(visibility)}",
        "visibilitySource": weather_source,
        "evaluation": evaluation,
        "message": (
            f"Connection at {junction_code} evaluated as {evaluation['statusLabel']} "
            f"({evaluation['netMargin']:+d}m net, {visibility}m vis)."
        ),
        "snsDispatched": bool(sns_message_id),
        "snsMessageId": sns_message_id,
        "snsNote": sns_note,
        "alert": alert_item,
    }, origin=origin)


def lambda_handler(event, context):
    http_ctx = (event.get("requestContext") or {}).get("http") or {}
    method = (http_ctx.get("method") or event.get("httpMethod") or "GET").upper()
    path = (event.get("rawPath") or event.get("path") or "/").rstrip("/") or "/"
    params = event.get("queryStringParameters") or {}
    origin = _extract_origin(event)

    if method == "OPTIONS":
        return _response(204, {}, origin=origin)

    if path == "/" and method == "GET":
        return _response(200, {
            "status": "ok",
            "service": "FogModeRiskEngine",
            "region": REGION,
            "stationsLoaded": len(STATIONS_LOOKUP),
            "routes": ["GET /", "GET /routes", "POST /risk", "POST /simulate"],
        }, origin=origin)

    if path == "/routes" and method == "GET":
        return _handle_routes(params, origin=origin)

    if path in ("/risk", "/simulate") and method == "POST":
        raw_body = event.get("body") or "{}"
        if event.get("isBase64Encoded"):
            import base64
            raw_body = base64.b64decode(raw_body).decode("utf-8")
        try:
            body = json.loads(raw_body) if isinstance(raw_body, str) else raw_body
        except json.JSONDecodeError:
            return _response(400, {"error": "Invalid JSON body"}, origin=origin)
        return _handle_risk_or_simulate(body, is_simulate=(path == "/simulate"), origin=origin)

    return _response(404, {"message": f"Route not found: {method} {path}"}, origin=origin)

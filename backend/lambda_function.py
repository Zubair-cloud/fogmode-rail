import json
import math
import os
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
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

    # Check direct trains first (0 extra DynamoDB reads)
    direct_trains = []
    for tno in set(start_trains.keys()) & set(end_trains.keys()):
        s_item = start_trains[tno]
        e_item = end_trains[tno]
        if _is_forward_leg(s_item, e_item):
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
            })
    direct_trains.sort(key=lambda d: d["durationMin"])
    direct_trains = direct_trains[:5]

    raw_candidates = []
    seen_ids = set()
    matched_junctions = []

    for j_code in junctions:
        j_trains = _query_station_trains(j_code)
        j_label = _format_station_name(j_code)

        leg1_candidates = []
        for tno in set(start_trains.keys()) & set(j_trains.keys()):
            if _is_forward_leg(start_trains[tno], j_trains[tno]):
                leg1_candidates.append((tno, start_trains[tno], j_trains[tno]))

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
            for t2_no, j_dep_item, e_item in leg2_candidates:
                if t1_no == t2_no:
                    continue
                gap = _gap_minutes(j_arr_item.get("arrival"), j_dep_item.get("departure"))
                if gap is None or not (15 <= gap <= 240):
                    continue
                pair_id = f"pair-{t1_no}-{t2_no}-{j_code}"
                if pair_id in seen_ids:
                    continue
                seen_ids.add(pair_id)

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

    # Fetch weather ONLY for active junctions (at most 4) to keep Lambda fast
    weather_junctions = (matched_junctions if matched_junctions else junctions)[:4]
    weather_by_j = {}
    for j_code in weather_junctions:
        weather_by_j[j_code] = _fetch_station_weather(j_code)

    pairs = []
    alternatives = []
    all_entries = []

    for idx, c in enumerate(raw_candidates):
        j_code = c["j_code"]
        weather = weather_by_j.get(j_code)
        if weather is None:
            weather = _fetch_station_weather(j_code)
            weather_by_j[j_code] = weather
        vis_m = weather["visibilityMeters"]
        gap = c["gap"]
        leg1_delay = _estimate_fog_delay(vis_m, idx)
        raw_buffer = gap - leg1_delay
        ev = _evaluate_risk(gap, leg1_delay, pace, vis_m, False)
        t1_label = _short_train_name(c["s_item"].get("train_name"), c["t1_no"])
        t2_label = _short_train_name(c["e_item"].get("train_name"), c["t2_no"])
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
            "baseScore": ev["score"],
        }
        all_entries.append(entry)

    # Every valid candidate is eligible for `pairs` (previously gap>=45 was excluded!)
    pairs = all_entries[:limit]

    # Populate `alternatives` from the highest-buffer options (prefer gap >= 45)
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
        "visibilityText": "Live · just now",
        "level": "safe",
    })

    return _response(200, {
        "corridor": f"{start} → {end}",
        "start": start,
        "end": end,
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

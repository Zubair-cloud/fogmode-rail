"""Extract a clean, compact [code, name] station list for the FogMode frontend."""

import json
import os
import re

INPUT_FILE = "stations_lookup.json"
OUTPUT_FILE = os.path.join("src", "data", "stations.json")

# Modern renamed Indian Railways codes already supported by backend STATION_ALIASES
EXTRA_ALIASES = {
    "PRYJ": "Prayagraj Jn",
    "DDU": "Pt. DD Upadhyaya",
}

PRESERVE_UPPER = {
    "CST",
    "CSMT",
    "DD",
    "BG",
    "MG",
    "PH",
    "NH",
    "CH",
    "RK",
    "AC",
    "NDLS",
    "KCG",
    "SBC",
    "MAS",
    "HWH",
    "BCT",
    "LTT",
    "IIT",
    "II",
    "III",
    "IV",
}

TITLE_OVERRIDES = {
    "JN": "Jn",
    "JN.": "Jn",
    "RD": "Rd",
    "CANT": "Cantt",
    "CANTT": "Cantt",
    "PF": "PF",
    "STN": "Stn",
}


def format_station_name(raw_name: str) -> str:
    cleaned = re.sub(r"\s+", " ", raw_name).strip()
    if not cleaned:
        return ""
    words = []
    for token in cleaned.split(" "):
        upper = token.upper()
        if upper in TITLE_OVERRIDES:
            words.append(TITLE_OVERRIDES[upper])
        elif upper in PRESERVE_UPPER:
            words.append(upper)
        elif upper.startswith("PT."):
            words.append("Pt.")
        else:
            words.append(token.capitalize())
    return " ".join(words)


def should_skip(code: str, info: dict) -> bool:
    code_up = code.strip().upper()
    if not code_up or code_up.startswith(("XX-", "YY-")):
        return True

    raw_name = str(info.get("name") or "").strip()
    has_coords = info.get("lat") is not None and info.get("lng") is not None

    if not raw_name:
        return True
    # Skip placeholder entries with no name metadata and no coordinates
    if not has_coords and raw_name.upper() == code_up:
        return True
    # Skip goods-only yards with no coordinates
    if not has_coords and "GOODS" in raw_name.upper():
        return True

    return False


def main() -> None:
    with open(INPUT_FILE, "r", encoding="utf-8") as f:
        data = json.load(f)

    stations: dict[str, str] = {}
    skipped = 0

    for raw_code, info in data.items():
        code = raw_code.strip().upper()
        if not isinstance(info, dict) or should_skip(code, info):
            skipped += 1
            continue
        formatted = format_station_name(str(info.get("name") or ""))
        if not formatted:
            skipped += 1
            continue
        stations[code] = formatted

    # Ensure renamed aliases are searchable right alongside legacy codes
    for code, name in EXTRA_ALIASES.items():
        stations.setdefault(code, name)

    # Compact [code, name] tuples sorted by code keep bundle size minimal
    compact = [[code, stations[code]] for code in sorted(stations.keys())]

    os.makedirs(os.path.dirname(OUTPUT_FILE), exist_ok=True)
    with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
        json.dump(compact, f, ensure_ascii=False, separators=(",", ":"))

    size_kb = os.path.getsize(OUTPUT_FILE) / 1024
    print(
        f"Input: {len(data)} | Skipped: {skipped} | "
        f"Exported: {len(compact)} -> {OUTPUT_FILE} ({size_kb:.1f} KB)"
    )


if __name__ == "__main__":
    main()

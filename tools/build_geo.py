"""Doplní světové řeky a jezera v geo.js z dat Natural Earth.

Použití: python tools/build_geo.py <složka se staženými ne_*.json>
"""
import json
import os
import sys

ROOT = os.path.join(os.path.dirname(__file__), "..")
SRC = sys.argv[1] if len(sys.argv) > 1 else "."
OUT = os.path.join(ROOT, "geo.js")


def points(coords):
    if coords and isinstance(coords[0], (int, float)):
        yield coords
    elif coords:
        for item in coords:
            yield from points(item)


def read_features(filename):
    with open(os.path.join(SRC, filename), encoding="utf8") as f:
        source = json.load(f)["features"]
    features = []
    for feature in source:
        geometry = feature.get("geometry")
        if not geometry:
            continue
        coords = list(points(geometry["coordinates"]))
        if not coords:
            continue
        props = feature.get("properties", {})
        features.append({
            "type": "Feature",
            "properties": {
                "n": props.get("name") or props.get("NAME") or "",
                "cx": round(sum(p[0] for p in coords) / len(coords), 1),
            },
            "geometry": geometry,
        })
    return {"type": "FeatureCollection", "features": features}


with open(OUT, encoding="utf8") as f:
    current = f.read().strip()
if not current.startswith("window.GEO=") or not current.endswith(";"):
    raise SystemExit(f"Unexpected geo.js format: {OUT}")
geo = json.loads(current[len("window.GEO="):-1])
geo["rivers"] = read_features("ne_50m_rivers_lake_centerlines.json")
geo["lakes"] = read_features("ne_50m_lakes.json")

with open(OUT, "w", encoding="utf8", newline="\n") as f:
    f.write("window.GEO=")
    json.dump(geo, f, ensure_ascii=False, separators=(",", ":"))
    f.write(";\n")

print(f"Updated {OUT}: {len(geo['rivers']['features'])} rivers, {len(geo['lakes']['features'])} lakes")

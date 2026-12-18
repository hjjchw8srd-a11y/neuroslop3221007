"""Rebuild and validate the static map data using only the Python standard library."""

import csv
import json
from datetime import date
from pathlib import Path
from urllib.parse import urlparse


DATA = Path(__file__).resolve().parent
STUDY_BOUNDS = [[55.616, 37.683], [55.676, 37.803]]
CATEGORIES = {"water", "waste"}
STATUSES = {"confirmed", "needs_check"}


def read_objects():
    features = []
    seen = set()
    with (DATA / "objects.csv").open(encoding="utf-8-sig", newline="") as stream:
        for line, row in enumerate(csv.DictReader(stream), start=2):
            if None in row or not all(row.values()):
                raise ValueError(f"Missing field or invalid CSV layout on line {line}")
            latitude = float(row.pop("latitude"))
            longitude = float(row.pop("longitude"))
            south_west, north_east = STUDY_BOUNDS
            if not (south_west[0] <= latitude <= north_east[0] and south_west[1] <= longitude <= north_east[1]):
                raise ValueError(f"Point outside the study area on line {line}")
            if row["id"] in seen or not row["id"].isascii() or not row["id"].replace("-", "").isalnum():
                raise ValueError(f"Invalid or duplicate ID on line {line}")
            if row["category"] not in CATEGORIES or row["verification_status"] not in STATUSES:
                raise ValueError(f"Unknown category or status on line {line}")
            source = urlparse(row["source_url"])
            if source.scheme != "https" or not source.hostname:
                raise ValueError(f"Invalid source URL on line {line}")
            observed = row["observed_date"]
            if len(observed) == 4:
                observed += "-01-01"
            if date.fromisoformat(observed) > date.fromisoformat(row["updated_at"]):
                raise ValueError(f"Observation later than update on line {line}")
            seen.add(row["id"])
            features.append({
                "type": "Feature", "id": row["id"], "properties": row,
                "geometry": {"type": "Point", "coordinates": [longitude, latitude]},
            })
    if not 10 <= len(features) <= 20 or {f["properties"]["category"] for f in features} != CATEGORIES:
        raise ValueError("The study requires 10–20 objects across both categories")
    return {
        "type": "FeatureCollection",
        "updated_at": max(f["properties"]["updated_at"] for f in features),
        "study_bounds": STUDY_BOUNDS,
        "features": features,
    }


def main():
    objects = read_objects()
    geography = json.loads((DATA / "basemap.geojson").read_text(encoding="utf-8"))
    (DATA / "objects.geojson").write_text(json.dumps(objects, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    bundle = json.dumps({"objects": objects, "geography": geography}, ensure_ascii=False, separators=(",", ":"))
    (DATA / "map-data.js").write_text("window.ecoMapData = " + bundle + ";\n", encoding="utf-8")
    print(f"Validated and exported {len(objects['features'])} points")


if __name__ == "__main__":
    main()

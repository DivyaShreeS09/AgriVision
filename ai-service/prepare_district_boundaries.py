"""Validate an authorized official export without downloading or repairing geometry."""

import argparse
import json
from hashlib import sha256
from pathlib import Path

from shapely.geometry import shape
from shapely.validation import explain_validity


def prepare(raw_path, metadata_path, output):
    raw = raw_path.read_bytes()
    if len(raw) > 8_000_000:
        raise ValueError("Boundary export exceeds8MB import budget")
    meta = json.loads(metadata_path.read_text(encoding="utf8"))
    if meta.get("raw_sha256") != sha256(raw).hexdigest() or meta.get("reuse_authorized") is not True:
        raise ValueError("Exact raw checksum and explicit reuse authorization required")
    geo = json.loads(raw)
    if geo.get("type") != "FeatureCollection" or len(geo.get("features", [])) != 38:
        raise ValueError("Expected a complete official38district export")
    crs = geo.get("crs", {}).get("properties", {}).get("name", "EPSG:4326")
    if (
        crs not in ("EPSG:4326", "urn:ogc:def:crs:OGC:1.3:CRS84", "urn:ogc:def:crs:EPSG::4326")
        or meta.get("crs") != "EPSG:4326"
    ):
        raise ValueError("Explicit WGS84 coordinates required; no implicit reprojection")
    shapes = []
    for feature in geo["features"]:
        props = feature["properties"]
        props["district"] = props[meta.get("district_property", "district")]
        props["lgd_code"] = str(props[meta.get("lgd_property", "lgd_code")])
        polygon = shape(feature["geometry"])
        if polygon.geom_type not in ("Polygon", "MultiPolygon") or polygon.is_empty or not polygon.is_valid:
            raise ValueError(
                "Invalid official geometry, withheld without repair: " + explain_validity(polygon)
            )
        west, south, east, north = polygon.bounds
        if not (76 <= west < east <= 81 and 8 <= south < north <= 14):
            raise ValueError("Non-Tamil-Nadu extent or wrong coordinate order")
        shapes.append(polygon)
    for index, polygon in enumerate(shapes):
        for other in shapes[index + 1 :]:
            if polygon.intersection(other).area > 1e-12:
                raise ValueError("District polygons overlap; source topology must be reviewed")
    encoded = json.dumps(geo, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    meta["geojson_sha256"] = sha256(encoded.encode()).hexdigest()
    meta["topology_validation"] = {
        "valid": True,
        "validator": "shapely",
        "districts": 38,
        "geometry_repaired": False,
    }
    # Hash exact encoded bytes: Python1.0 and JavaScript1 otherwise serialize
    # differently. Consumers parse the checksummed text after verification.
    bundle = {"metadata": meta, "geojson_text": encoded}
    serialized = json.dumps(bundle, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    if len(serialized.encode()) > 20_000_000:
        raise ValueError("Prepared bundle exceeds runtime20MB limit")
    with output.open("x", encoding="utf8") as target:
        target.write(serialized)
    return {
        "status": "prepared_not_activated",
        "districts": 38,
        "raw_sha256": meta["raw_sha256"],
        "geojson_sha256": meta["geojson_sha256"],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("authorized_geojson", type=Path)
    parser.add_argument("metadata", type=Path)
    parser.add_argument("new_bundle", type=Path)
    args = parser.parse_args()
    print(json.dumps(prepare(args.authorized_geojson, args.metadata, args.new_bundle)))

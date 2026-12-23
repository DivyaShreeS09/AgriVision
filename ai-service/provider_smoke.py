"""Bounded live provider checks for public sample locations. Run separately from unit tests."""

import argparse
import json
import math
from datetime import date

from providers import ProviderUnavailable, soil
from satellite import process, search
from schemas import Coordinates, Polygon, SatelliteProcess, SatelliteSearch

CASES = [
    ("sentinel-2", 78.110, 9.910, 0.010, 40, 2),
    ("landsat", 78.110, 9.910, 0.010, 40, 2),
    ("sentinel-2", 79.135, 10.785, 0.004, 75, 5),
    ("landsat", 79.135, 10.785, 0.004, 75, 5),
]
INDICES = {"NDVI", "NDWI", "NDMI", "NDBI", "EVI", "SAVI"}


def smoke():
    for sensor, x, y, size, cloud, month in CASES:
        spatial = Polygon(coordinates=[[(x, y), (x + size, y), (x + size, y + size), (x, y + size), (x, y)]])
        request = SatelliteSearch(
            sensor=sensor,
            geometry=spatial,
            max_cloud=cloud,
            start_date=date(2025, month, 1),
            end_date=date(2025, month + 1, 28),
        )
        result = {
            "sensor": sensor,
            "public_sample": [x, y],
            "bounding_degrees": size,
            "catalog_cloud_limit": cloud,
        }
        try:
            candidates = search(request)
            result["catalog_count"] = len(candidates)
            if candidates:
                # In the higher-cloud sample, deliberately retain a less-clear candidate.
                scene = (max if cloud > 50 else min)(
                    candidates, key=lambda item: item["properties"]["eo:cloud_cover"]
                )
                observation = process(SatelliteProcess(**request.model_dump(), item_id=scene["id"]))
                assert set(observation["indices"]) == INDICES
                assert 0 <= observation["valid_coverage"] <= 1
                assert observation["acquired_at"] == scene["properties"]["datetime"]
                for key in INDICES:
                    value = observation["indices"][key]["mean"]
                    assert value is None or math.isfinite(value)
                result.update(
                    {
                        key: observation[key]
                        for key in (
                            "status",
                            "item_id",
                            "provider",
                            "acquired_at",
                            "scene_cloud_percent",
                            "valid_coverage",
                            "quality_flags",
                        )
                    }
                )
            else:
                result["status"] = "no matching scenes"
        except ProviderUnavailable as exc:
            result.update(status="unavailable", reason=str(exc))
        print(json.dumps(result), flush=True)
    try:
        result = soil(Coordinates(latitude=9.91, longitude=78.11))
        print(
            json.dumps(
                {
                    "provider": result["source"],
                    "texture": result["texture"],
                    "resolution_m": result["resolution_m"],
                }
            ),
            flush=True,
        )
    except ProviderUnavailable as exc:
        print(json.dumps({"provider": "SoilGrids", "status": "unavailable", "reason": str(exc)}), flush=True)


if __name__ == "__main__":
    argparse.ArgumentParser(description=__doc__).parse_args()
    smoke()

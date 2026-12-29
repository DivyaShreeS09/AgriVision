"""Second, separate calculation of the six satellite indices, used only to check satellite.py.

Nothing here imports the application's own processing. The map projection, the point-in-field test, the cloud rules,
the formulas and the statistics are written again from their published definitions, one pixel at a time.
GeoTIFF decoding (rasterio) is the one part both calculations share.

Run on real scenes: python satellite_reference.py --out result.json
"""

import argparse
import json
import math
import statistics
import urllib.parse
import urllib.request

import rasterio
from rasterio.windows import Window

SIZE = {"sentinel-2": 20, "landsat": 30}


def utm(longitude, latitude, zone):
    """WGS 84 to UTM north by Krueger's series (Karney 2011, order 4)."""
    a, f = 6378137.0, 1 / 298.257223563
    n = f / (2 - f)
    radius = a / (1 + n) * (1 + n**2 / 4 + n**4 / 64)
    alpha = [
        n / 2 - 2 * n**2 / 3 + 5 * n**3 / 16 + 41 * n**4 / 180,
        13 * n**2 / 48 - 3 * n**3 / 5 + 557 * n**4 / 1440,
        61 * n**3 / 240 - 103 * n**4 / 140,
        49561 * n**4 / 161280,
    ]
    e = math.sqrt(f * (2 - f))
    phi, lam = math.radians(latitude), math.radians(longitude - (zone * 6 - 183))
    t = math.sinh(math.atanh(math.sin(phi)) - e * math.atanh(e * math.sin(phi)))
    xi, eta = math.atan2(t, math.cos(lam)), math.asinh(math.sin(lam) / math.hypot(t, math.cos(lam)))
    x = eta + sum(
        c * math.cos(2 * j * xi) * math.sinh(2 * j * eta) for j, c in enumerate(alpha, 1)
    )
    y = xi + sum(c * math.sin(2 * j * xi) * math.cosh(2 * j * eta) for j, c in enumerate(alpha, 1))
    return 500000 + 0.9996 * radius * x, 0.9996 * radius * y


def rezone(x, y, zone, other, near):
    """Moves a map position to the neighbouring UTM zone by solving utm() for longitude and latitude."""
    lon, lat = near
    for _ in range(6):
        here = utm(lon, lat, zone)
        east, north = utm(lon + 1e-6, lat, zone), utm(lon, lat + 1e-6, zone)
        a, c = (east[0] - here[0]) / 1e-6, (east[1] - here[1]) / 1e-6
        b, d = (north[0] - here[0]) / 1e-6, (north[1] - here[1]) / 1e-6
        dx, dy = x - here[0], y - here[1]
        lon, lat = lon + (d * dx - b * dy) / (a * d - b * c), lat + (a * dy - c * dx) / (a * d - b * c)
    return utm(lon, lat, other)


def inside(x, y, ring):
    """Even-odd ray casting."""
    result = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            result = not result
    return result


def usable(quality, sensor):
    """Sentinel-2 scene classes 4-7; Landsat quality bits 0-5 (fill, dilated cloud, cirrus, cloud, shadow, snow) clear."""
    if quality is None:
        return False
    value = int(quality)
    return value in (4, 5, 6, 7) if sensor == "sentinel-2" else not any(value >> bit & 1 for bit in range(6))


def six(blue, green, red, nir, swir):
    """Published formulas. An index is absent when one of its own bands is absent or outside 0-1."""

    def when(bands, top, bottom, gain=1.0):
        if any(band is None or not 0 <= band <= 1 for band in bands):
            return None
        below = bottom()
        return None if abs(below) <= 1e-10 else gain * top() / below

    return {
        "NDVI": when((nir, red), lambda: nir - red, lambda: nir + red),
        "NDWI": when((green, nir), lambda: green - nir, lambda: green + nir),
        "NDMI": when((nir, swir), lambda: nir - swir, lambda: nir + swir),
        "NDBI": when((swir, nir), lambda: swir - nir, lambda: swir + nir),
        "EVI": when((nir, red, blue), lambda: nir - red, lambda: nir + 6 * red - 7.5 * blue + 1, 2.5),
        "SAVI": when((nir, red), lambda: nir - red, lambda: nir + red + 0.5, 1.5),
    }


class Band:
    """One raster, read around the field and looked up by map position."""

    def __init__(self, path, box, scale=1.0, offset=0.0):
        with rasterio.open(path) as source:
            step = source.transform.a
            column, row = (
                math.floor((box[0] - source.transform.c) / step) - 4,
                math.floor((source.transform.f - box[3]) / step) - 4,
            )
            columns, rows = (
                math.ceil((box[2] - box[0]) / step) + 9,
                math.ceil((box[3] - box[1]) / step) + 9,
            )
            self.left, self.top, self.step = (
                source.transform.c + column * step,
                source.transform.f - row * step,
                step,
            )
            self.values = source.read(
                1, window=Window(column, row, columns, rows), boundless=True, fill_value=source.nodata or 0
            ).tolist()
            self.nodata, self.scale, self.offset = source.nodata, scale, offset

    def at(self, x, y):
        raw = self.values[math.floor((self.top - y) / self.step)][math.floor((x - self.left) / self.step)]
        return None if raw == self.nodata else raw * self.scale + self.offset

    def mean(self, x, y, size):
        """Average of every native pixel inside one square of `size` metres."""
        steps = max(1, round(size / self.step))
        found = [
            self.at(x + (i - (steps - 1) / 2) * self.step, y + (j - (steps - 1) / 2) * self.step)
            for i in range(steps)
            for j in range(steps)
        ]
        return None if None in found else sum(found) / len(found)


def calculate(ring, sensor, sources, grid="field"):
    """grid='field' repeats the application's sampling rule; 'native' uses the satellite's own pixels, averaged."""
    size = SIZE[sensor]
    middle = sum(p[0] for p in ring[:-1]) / (len(ring) - 1)
    zone = int((middle + 180) // 6) + 1
    field = [utm(lon, lat, zone) for lon, lat in ring]
    xs, ys = [p[0] for p in field], [p[1] for p in field]
    box = min(xs), min(ys), max(xs), max(ys)
    with rasterio.open(sources["qa"][0]) as image:
        tile = image.crs.to_epsg() - 32600
    if tile != zone and grid == "native":
        # The satellite's own pixels lie on the tile's grid, so the field moves to the tile.
        zone, field = tile, [utm(lon, lat, tile) for lon, lat in ring]
        xs, ys = [p[0] for p in field], [p[1] for p in field]
        box = min(xs), min(ys), max(xs), max(ys)
    seen = [utm(lon, lat, tile) for lon, lat in ring]
    around = (min(p[0] for p in seen), min(p[1] for p in seen), max(p[0] for p in seen), max(p[1] for p in seen))
    bands = {name: Band(path, around, *scaling) for name, (path, *scaling) in sources.items()}
    left, top = box[0], box[3]
    if grid == "native":
        quality = bands["qa"]
        left = quality.left + math.floor((left - quality.left) / size) * size
        top = quality.top - math.floor((quality.top - top) / size) * size
    pixels = 0
    found = {name: [] for name in ("NDVI", "NDWI", "NDMI", "NDBI", "EVI", "SAVI")}
    for row in range(math.ceil((top - box[1]) / size)):
        for column in range(math.ceil((box[2] - left) / size)):
            x, y = left + (column + 0.5) * size, top - (row + 0.5) * size
            if not inside(x, y, field):
                continue
            pixels += 1
            if tile != zone:
                x, y = rezone(x, y, zone, tile, ring[0])
            if not usable(bands["qa"].at(x, y), sensor) or (
                "saturation" in bands and bands["saturation"].at(x, y) != 0
            ):
                continue
            read = (lambda name: bands[name].mean(x, y, size)) if grid == "native" else (lambda name: bands[name].at(x, y))
            for name, value in six(*[read(b) for b in ("blue", "green", "red", "nir", "swir16")]).items():
                if value is not None:
                    found[name].append(value)
    return {
        "field_pixels": pixels,
        "indices": {
            name: {
                "valid_pixels": len(values),
                "valid_coverage": len(values) / pixels if pixels else 0,
                "mean": statistics.fmean(values) if values else None,
                "median": statistics.median(values) if values else None,
                "stddev": statistics.pstdev(values) if values else None,
                "min": min(values, default=None),
                "max": max(values, default=None),
            }
            for name, values in found.items()
        },
    }


# --- Real scenes -------------------------------------------------------------------------------------------------

ARCHIVE = "https://planetarycomputer.microsoft.com/api"
# Open farmland near published places, not anybody's registered field.
PLACES = {
    "Thanjavur delta": (79.10, 10.83),
    "Tiruvarur delta": (79.60, 10.72),
    "Coimbatore plain": (77.10, 10.90),
    "Madurai plain": (78.05, 9.98),
    "Villupuram plain": (79.45, 12.00),
}
ASSETS = {
    "sentinel-2": dict(blue="B02", green="B03", red="B04", nir="B08", swir16="B11", qa="SCL"),
    "landsat": dict(
        blue="blue", green="green", red="red", nir="nir08", swir16="swir16", qa="qa_pixel", saturation="qa_radsat"
    ),
}


def get(url):
    with urllib.request.urlopen(url, timeout=40) as reply:
        return json.load(reply)


def reference_scene(ring, sensor, platform, day, token):
    """The same overpass from Microsoft's archive. For Sentinel-2 the application reads Element 84's copy instead."""
    lon, lat = [p[0] for p in ring], [p[1] for p in ring]
    query = urllib.parse.urlencode(
        {
            "collections": "sentinel-2-l2a" if sensor == "sentinel-2" else "landsat-c2-l2",
            "bbox": f"{min(lon)},{min(lat)},{max(lon)},{max(lat)}",
            "datetime": f"{day}T00:00:00Z/{day}T23:59:59Z",
            "limit": 20,
        }
    )
    for item in get(f"{ARCHIVE}/stac/v1/search?{query}")["features"]:
        properties = item["properties"]
        if properties["platform"].lower() != platform.lower():
            continue
        if sensor == "sentinel-2":
            recent = float(properties["s2:processing_baseline"]) >= 4
            scaling = (0.0001, -0.1 if recent else 0.0)
        else:
            scaling = (0.0000275, -0.2)
        sources = {
            name: (item["assets"][asset]["href"] + "?" + token, *(scaling if name not in ("qa", "saturation") else ()))
            for name, asset in ASSETS[sensor].items()
        }
        yield item["id"], sources


def main():
    import datetime

    from satellite import process, search
    from schemas import Polygon, SatelliteProcess, SatelliteSearch

    options = argparse.ArgumentParser()
    options.add_argument("--out", required=True)
    options.add_argument("--end", default=str(datetime.date.today() - datetime.timedelta(days=2)))
    options.add_argument("--days", type=int, default=45)
    options.add_argument("--scenes", type=int, default=2)
    chosen = options.parse_args()
    end = datetime.date.fromisoformat(chosen.end)
    rows = []
    tokens = {
        "sentinel-2": get(f"{ARCHIVE}/sas/v1/token/sentinel2l2a01/sentinel2-l2")["token"],
        "landsat": get(f"{ARCHIVE}/sas/v1/token/landsateuwest/landsat-c2")["token"],
    }
    for place, (lon, lat) in PLACES.items():
        ring = [(lon, lat), (lon + 0.004, lat + 0.0004), (lon + 0.0037, lat + 0.0038), (lon - 0.0004, lat + 0.003), (lon, lat)]
        geometry = Polygon(coordinates=[ring])
        for sensor in SIZE:
            window = dict(
                geometry=geometry,
                sensor=sensor,
                start_date=end - datetime.timedelta(days=chosen.days),
                end_date=end,
                max_cloud=70,
            )
            try:
                items = search(SatelliteSearch(**window))
            except Exception as error:
                rows.append({"place": place, "sensor": sensor, "error": type(error).__name__})
                continue
            kept = 0
            for item in items:
                if kept == chosen.scenes:
                    break
                row = {"place": place, "sensor": sensor, "item": item["id"], "day": item["properties"]["datetime"][:10]}
                try:
                    ours = process(SatelliteProcess(**window, item_id=item["id"]))
                    if not ours["indices"]["NDVI"]["valid_pixels"]:
                        rows.append(row | {"skipped": "field fully covered by cloud in the application result"})
                        continue
                    matches = list(
                        reference_scene(ring, sensor, item["properties"]["platform"], row["day"], tokens[sensor])
                    )
                    # Neighbouring tiles overlap, so the tile (Sentinel-2) or the scene (Landsat) must match too.
                    part = item["id"].split("_")[1] if sensor == "sentinel-2" else item["id"]
                    matches = [m for m in matches if part in m[0]]
                    if not matches:
                        rows.append(row | {"skipped": "no copy of this overpass in the second archive"})
                        continue
                    name, sources = matches[0]
                    row |= {
                        "reference_item": name,
                        "application": {"field_pixels": ours["coverage_detail"]["field_pixels"], "indices": ours["indices"]},
                        "same_rule": calculate(ring, sensor, sources),
                        "native_grid": calculate(ring, sensor, sources, "native"),
                    }
                    rows.append(row)
                    kept += 1
                except Exception as error:
                    rows.append(row | {"error": f"{type(error).__name__}: {str(error)[:120]}"})
                print(json.dumps({k: row.get(k) for k in ("place", "sensor", "day")}), flush=True)
    with open(chosen.out, "w", encoding="utf8") as target:
        json.dump({"run_at": datetime.datetime.now(datetime.UTC).isoformat(), "rows": rows}, target, indent=1)


if __name__ == "__main__":
    main()

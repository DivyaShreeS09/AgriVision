"""Open Sentinel-1 IW GRDH -> noise-corrected gamma0 for one field window.

Calibrated with ESA's own annotation LUTs and geolocation grid. It is
geometrically height-corrected but NOT radiometrically terrain flattened, so it is never mixed with RTC products.
"""

import hashlib
import math
import re
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request

import numpy as np
import rasterio
from providers import OPENER, ProviderUnavailable, fetch_json
from pyproj import Transformer
from rasterio.enums import Resampling
from rasterio.features import geometry_mask
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
from rasterio.windows import Window
from scipy.interpolate import RectBivariateSpline
from scipy.ndimage import map_coordinates, uniform_filter
from shapely import transform as shape_transform
from shapely.geometry import mapping, shape

METHOD = "sentinel1-grd-gamma0-hc-v1"
COLLECTION = "sentinel-1-grd"
STORAGE = "sentinel1euwest.blob.core.windows.net"
ITEM = re.compile(r"S1[A-D]_IW_GRDH_1SDV_\d{8}T\d{6}_\d{8}T\d{6}_\d{6}_[0-9A-F]{6}")
DEM_STORAGE = "copernicus-dem-30m.s3.eu-central-1.amazonaws.com"
API = "https://planetarycomputer.microsoft.com/api/"
GEOID = Path(__file__).parent / "reference" / "egm96-south-asia.tif"
LOOKS = 3
SPACING = 10


def numbers(node):
    return np.array(node.text.split(), dtype="float64")


def range_vectors(root, tag, value):
    """Return [(line, pixels, values)] in line order."""
    rows = [
        (int(v.findtext("line")), numbers(v.find("pixel")), numbers(v.find(value))) for v in root.iter(tag)
    ]
    rows.sort(key=lambda row: row[0])
    if len(rows) < 2 or any(p.size != v.size or p.size < 2 or not np.isfinite(v).all() for _, p, v in rows):
        raise ValueError("Incomplete annotation vectors")
    return rows


def interpolate(rows, lines, pixels):
    """Bilinear LUT on a line x pixel window (vectors may use different pixel nodes)."""
    table = np.stack([np.interp(pixels, p, v) for _, p, v in rows])
    known = np.array([line for line, _, _ in rows], dtype="float64")
    upper = np.clip(np.searchsorted(known, lines, side="right"), 1, len(known) - 1)
    weight = np.clip((lines - known[upper - 1]) / (known[upper] - known[upper - 1]), 0, 1)[:, None]
    return table[upper - 1] * (1 - weight) + table[upper] * weight


def azimuth_noise(root, lines, pixels):
    scale = np.full((lines.size, pixels.size), np.nan)
    for block in root.iter("noiseAzimuthVector"):
        limit = {
            k: int(block.findtext(k))
            for k in ("firstAzimuthLine", "lastAzimuthLine", "firstRangeSample", "lastRangeSample")
        }
        r = (lines >= limit["firstAzimuthLine"]) & (lines <= limit["lastAzimuthLine"])
        c = (pixels >= limit["firstRangeSample"]) & (pixels <= limit["lastRangeSample"])
        if r.any() and c.any():
            scale[np.ix_(r, c)] = np.interp(
                lines[r], numbers(block.find("line")), numbers(block.find("noiseAzimuthLut"))
            )[:, None]
    if not np.isfinite(scale).all():
        raise ValueError("Field is outside the annotated noise blocks")
    return scale


def calibrate(dn, calibration, noise, lines, pixels):
    """gamma0 = (DN^2 - thermal noise) / A_gamma^2, linear power."""
    gain = interpolate(range_vectors(calibration, "calibrationVector", "gamma"), lines, pixels)
    floor = interpolate(
        range_vectors(noise, "noiseRangeVector", "noiseRangeLut"), lines, pixels
    ) * azimuth_noise(noise, lines, pixels)
    if (gain <= 0).any():
        raise ValueError("Invalid calibration gain")
    return (dn.astype("float64") ** 2 - floor) / gain**2, floor / gain**2


class Geolocation:
    """ESA geolocation grid, inverted by Newton iteration."""

    def __init__(self, points):
        rows, cols = sorted({p.row for p in points}), sorted({p.col for p in points})
        if len(rows) < 4 or len(cols) < 4 or len(rows) * len(cols) != len(points):
            raise ValueError("Regular geolocation grid required")
        at = {(p.row, p.col): p for p in points}
        self.lon, self.lat, self.height = (
            RectBivariateSpline(rows, cols, [[getattr(at[r, c], k) for c in cols] for r in rows])
            for k in ("x", "y", "z")
        )
        design = np.array([[1, p.x, p.y] for p in points])
        self.start = np.linalg.lstsq(design, np.array([[p.row, p.col] for p in points]), rcond=None)[0]

    def pixel(self, lon, lat):
        row, col = (np.stack([np.ones_like(lon), lon, lat], axis=-1) @ self.start).T
        for _ in range(12):
            ex, ey = self.lon.ev(row, col) - lon, self.lat.ev(row, col) - lat
            a, b = self.lon.ev(row, col, dx=1), self.lon.ev(row, col, dy=1)
            c, d = self.lat.ev(row, col, dx=1), self.lat.ev(row, col, dy=1)
            det = a * d - b * c
            step_r, step_c = (d * ex - b * ey) / det, (a * ey - c * ex) / det
            row, col = row - step_r, col - step_c
            if max(np.abs(step_r).max(), np.abs(step_c).max()) < 0.01:
                return row, col
        raise ValueError("Geolocation did not converge")


def range_shift(assumed_height, ground_height, incidence, spacing):
    """Pixels further in range at which a target below the assumed height is imaged."""
    return (assumed_height - ground_height) / np.tan(incidence) / spacing


def geoid(lon, lat):
    """Ellipsoidal height of mean sea level (EGM96). The grid ships with the service, so no download is needed."""
    with rasterio.open(GEOID) as grid:
        column, row = ~grid.transform * (lon, lat)
        if not (0.5 <= column <= grid.width - 0.5 and 0.5 <= row <= grid.height - 0.5):
            raise ValueError("Field is outside the bundled geoid grid; radar geolocation withheld")
        return float(map_coordinates(grid.read(1), [[row - 0.5], [column - 0.5]], "float64", order=1)[0])


def ellipsoid_heights(lon, lat, crs, affine, width, height):
    """Copernicus GLO-30 surface height on the output grid, above WGS84."""
    surface = np.full((height, width), np.nan)
    for south in range(math.floor(lat.min()), math.floor(lat.max()) + 1):
        for west in range(math.floor(lon.min()), math.floor(lon.max()) + 1):
            name = f"Copernicus_DSM_COG_10_{'N' if south >= 0 else 'S'}{abs(south):02d}_00_{'E' if west >= 0 else 'W'}{abs(west):03d}_00_DEM"
            with (
                rasterio.open(f"https://{DEM_STORAGE}/{name}/{name}.tif") as source,
                WarpedVRT(
                    source,
                    crs=crs,
                    transform=affine,
                    width=width,
                    height=height,
                    resampling=Resampling.bilinear,
                    nodata=np.nan,
                    dtype="float32",
                ) as tile,
            ):
                surface = np.where(np.isfinite(surface), surface, tile.read(1))
    if not np.isfinite(surface).all():
        raise ValueError("Terrain height unavailable; radar geolocation withheld")
    return surface + geoid(round(float(lon.mean()), 1), round(float(lat.mean()), 1))


def multilook(power, valid):
    weight = uniform_filter(valid.astype("float64"), LOOKS, mode="constant")
    total = uniform_filter(np.where(valid, power, 0), LOOKS, mode="constant")
    return np.where(valid, total / np.maximum(weight, 1e-9), np.nan)


def annotation(url, token, attempts=2):
    try:
        with OPENER.open(
            Request(url + "?" + token, headers={"User-Agent": "AgriVision-local/1.0"}), timeout=15
        ) as response:
            if urlparse(response.url).hostname != STORAGE:
                raise ProviderUnavailable("Unexpected provider redirect")
            raw = response.read(8_000_001)
    except (HTTPError, URLError, OSError) as exc:
        if attempts > 1 and not isinstance(exc, HTTPError):
            return annotation(url, token, attempts - 1)
        raise ProviderUnavailable(
            "Radar calibration annotation could not be read.", "provider_connection"
        ) from exc
    if len(raw) > 8_000_000 or b"<!DOCTYPE" in raw[:2000] or b"<!ENTITY" in raw[:2000]:
        raise ValueError("Unsafe or oversized annotation")
    return raw, ET.fromstring(raw)


def process_grd(request):
    item = fetch_json(
        API + "stac/v1/collections/" + COLLECTION + "/items/" + request.item_id,
        ttl=3600,
        attempts=1,
        timeout=15,
    )
    props = item["properties"]
    acquired = datetime.fromisoformat(props["datetime"].replace("Z", "+00:00"))
    if (
        item["id"] != request.item_id
        or props.get("sar:instrument_mode") != "IW"
        or acquired > datetime.now(UTC)
    ):
        raise ValueError("Unexpected radar item")
    token = fetch_json(API + "sas/v1/token/" + COLLECTION, ttl=0, attempts=1).get("token")
    if not isinstance(token, str) or len(token) > 4000 or "sig=" not in token:
        raise ProviderUnavailable("Public radar asset signing unavailable")
    urls = {}
    for band in ("vv", "vh"):
        for key in (band, "schema-calibration-" + band, "schema-noise-" + band):
            href = item["assets"][key]["href"]
            parsed = urlparse(href)
            if (
                parsed.scheme != "https"
                or parsed.hostname != STORAGE
                or not parsed.path.startswith("/s1-grd/")
                or parsed.query
            ):
                raise ValueError("Untrusted radar asset")
            urls[key] = href

    field = shape(request.geometry.model_dump())
    crs = "EPSG:" + str(
        (32600 if field.centroid.y >= 0 else 32700) + min(60, int((field.centroid.x + 180) // 6) + 1)
    )
    projected = shape_transform(
        field, Transformer.from_crs("EPSG:4326", crs, always_xy=True).transform, interleaved=False
    )
    left, bottom, right, top = projected.bounds
    left, top = math.floor(left / SPACING) * SPACING, math.ceil(top / SPACING) * SPACING
    width, height = math.ceil((right - left) / SPACING), math.ceil((top - bottom) / SPACING)
    if not 1 <= width * height <= 1_000_000:
        raise ValueError("Field window exceeds bounded radar processing capacity")
    affine = from_origin(left, top, SPACING, SPACING)
    x, y = np.meshgrid(left + (np.arange(width) + 0.5) * SPACING, top - (np.arange(height) + 0.5) * SPACING)
    lon, lat = Transformer.from_crs(crs, "EPSG:4326", always_xy=True).transform(x.ravel(), y.ravel())

    power, floors, checksums, window = {}, {}, {}, None
    with (
        ThreadPoolExecutor(4) as pool,
        rasterio.Env(
            GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
            GDAL_HTTP_TIMEOUT="20",
            GDAL_HTTP_MAX_RETRY="1",
            GDAL_NUM_THREADS="1",
        ),
    ):
        # Lets the terrain read overlap with the annotation downloads.
        notes = {
            key: pool.submit(annotation, url, token) for key, url in urls.items() if key.startswith("schema-")
        }
        surface = ellipsoid_heights(np.asarray(lon), np.asarray(lat), crs, affine, width, height)
        for band in ("vv", "vh"):
            raw_cal, calibration = notes["schema-calibration-" + band].result()
            raw_noise, noise = notes["schema-noise-" + band].result()
            with rasterio.open(urls[band] + "?" + token) as source:
                if source.count != 1 or source.dtypes[0] != "uint16" or source.crs is not None:
                    raise ValueError("Unexpected GRD measurement structure")
                if window is None:
                    geo = Geolocation(source.gcps[0])
                    # GCP and annotation pixel numbers refer to sample centres.
                    row, col = geo.pixel(np.asarray(lon), np.asarray(lat))
                    line, column = np.array([np.median(row)]), np.array([np.median(col)])
                    gain = [
                        interpolate(range_vectors(calibration, "calibrationVector", lut), line, column)[0, 0]
                        for lut in ("gamma", "sigmaNought")
                    ]
                    incidence = math.acos((gain[0] / gain[1]) ** 2)
                    assumed = geo.height.ev(row, col)
                    moved = range_shift(
                        assumed, surface.ravel(), incidence, float(props["sar:pixel_spacing_range"])
                    )
                    col = col + moved
                    r0, c0 = int(row.min()) - 4, int(col.min()) - 4
                    r1, c1 = int(row.max()) + 6, int(col.max()) + 6
                    if r0 < 0 or c0 < 0 or r1 > source.height or c1 > source.width:
                        raise ValueError("Radar swath must cover the entire registered field")
                    window = Window(c0, r0, c1 - c0, r1 - r0)
                dn = source.read(1, window=window)
            checksums[band] = hashlib.sha256(dn.tobytes() + raw_cal + raw_noise).hexdigest()
            lines, pixels = np.arange(r0, r1, dtype="float64"), np.arange(c0, c1, dtype="float64")
            linear, floor = calibrate(dn, calibration, noise, lines, pixels)
            looked = multilook(linear, dn > 0)
            power[band] = map_coordinates(looked, [row - r0, col - c0], order=1, cval=np.nan).reshape(
                height, width
            )
            floors[band] = float(10 * np.log10(np.median(floor)))
    footprint = geometry_mask([mapping(projected)], (height, width), affine, invert=True)
    valid = (
        footprint
        & np.isfinite(power["vv"])
        & np.isfinite(power["vh"])
        & (power["vv"] > 0)
        & (power["vh"] > 0)
    )
    if not valid.any():
        raise ValueError("No common positive valid VV/VH pixels within field")
    values = {
        name: np.where(valid, 10 * np.log10(np.where(valid, power[band], 1)), np.nan)
        for name, band in (("VV_DB", "vv"), ("VH_DB", "vh"))
    }
    values["VV_VH_DB"] = values["VV_DB"] - values["VH_DB"]
    # Backscatter averages are formed in linear power, then expressed in dB.
    means = {
        "VV_DB": 10 * math.log10(power["vv"][valid].mean()),
        "VH_DB": 10 * math.log10(power["vh"][valid].mean()),
    }
    means["VV_VH_DB"] = means["VV_DB"] - means["VH_DB"]
    metrics = {
        name: {
            "mean": means[name],
            "median": float(np.median(a[valid])),
            "min": float(a[valid].min()),
            "max": float(a[valid].max()),
            "unit": "dB",
        }
        for name, a in values.items()
    }
    # 20x22 m resolution cells, ~4.4 equivalent looks each: adjacent 10 m pixels are correlated.
    cells = max(1, valid.sum() * SPACING**2 / (20 * 22))
    from radar import render

    return {
        "status": "available",
        "method": METHOD,
        "item_id": item["id"],
        "acquired_at": props["datetime"],
        "processed_at": datetime.now(UTC).isoformat(),
        "source": "ESA Copernicus Sentinel-1 GRD via Microsoft Planetary Computer",
        "source_url": API + "stac/v1/collections/" + COLLECTION + "/items/" + item["id"],
        "license": "Copernicus Sentinel data terms: free, full and open access. Contains modified Copernicus Sentinel data.",
        "authorization_reference": "Public collection without an account requirement; anonymous provider-issued read token",
        "controlled_fixture": False,
        "source_checksums": checksums,
        "orbit_state": props.get("sat:orbit_state"),
        "relative_orbit": props.get("sat:relative_orbit"),
        "quantity": "gamma0",
        "input_units": "linear_power",
        "metrics": metrics,
        "valid_pixels": int(valid.sum()),
        "field_pixels": int(footprint.sum()),
        "valid_coverage": float(valid.sum() / footprint.sum()),
        "pixel_spacing_m": [SPACING, SPACING],
        "speckle_standard_error_db": float(4.343 / math.sqrt(4.4 * cells)),
        "noise_floor_db": {"VV_DB": floors["vv"], "VH_DB": floors["vh"]},
        "incidence_angle_deg": math.degrees(incidence),
        "terrain_correction": {
            "dem": "Copernicus GLO-30 (© DLR e.V. 2010-2014, © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the EU and ESA)",
            "geoid": "EGM96",
            "median_range_shift_m": float(np.median(moved) * float(props["sar:pixel_spacing_range"])),
            "field_relief_m": float(np.ptp(surface[footprint])),
        },
        "spatial": render(values, crs, affine),
        "limitations": [
            "ESA gamma calibration and thermal-noise removal applied. Position is terrain corrected; brightness is not terrain flattened, so steep fields are unsuitable.",
            "Residual position error of a few 10 m pixels is possible; very small fields may include neighbouring land.",
            "3x3 multilook reduces speckle. Effective resolution is coarser than the 10 m display grid.",
            "No soil moisture, flood, crop-health or yield value is inferred.",
            "Compare only the same relative orbit and processing method.",
        ],
    }

"""Sentinel-1 catalogue and staged RTC processing. Open GRD scenes go to radar_grd."""

import re
from datetime import UTC, datetime

from providers import ProviderUnavailable, fetch_json
from shapely.errors import ShapelyError
from shapely.geometry import shape

CATALOG = "https://planetarycomputer.microsoft.com/api/stac/v1"


def render(values, crs, affine):
    """Fixed-range display PNGs of dB arrays, shared by both radar processors."""
    from base64 import b64encode

    import numpy as np
    from rasterio.transform import array_bounds, from_bounds
    from rasterio.warp import Resampling, calculate_default_transform, reproject, transform_bounds
    from spatial_products import png

    height, width = next(iter(values.values())).shape
    projected, w, h = calculate_default_transform(
        crs, "EPSG:3857", width, height, *array_bounds(height, width, affine)
    )
    bounds = array_bounds(h, w, projected)
    scale = max(1, w / 192, h / 192)
    w, h = max(1, round(w / scale)), max(1, round(h / scale))
    projected = from_bounds(*bounds, w, h)
    layers = {}
    ranges = {"VV_DB": [-30, 0], "VH_DB": [-30, 0], "VV_VH_DB": [0, 20]}
    for name, array in values.items():
        display = np.full((h, w), np.nan, dtype="float32")
        reproject(
            array.astype("float32"),
            display,
            src_transform=affine,
            src_crs=crs,
            src_nodata=np.nan,
            dst_transform=projected,
            dst_crs="EPSG:3857",
            dst_nodata=np.nan,
            resampling=Resampling.nearest,
        )
        mask = np.isfinite(display)
        lo, hi = ranges[name]
        gray = (np.clip((np.nan_to_num(display) - lo) / (hi - lo), 0, 1) * 255).astype("uint8")
        rgba = np.zeros((h, w, 4), dtype="uint8")
        rgba[..., :3] = gray[..., None]
        rgba[..., 3] = mask * 255
        layers[name] = b64encode(png(rgba)).decode("ascii")
    return {
        "bounds": list(transform_bounds("EPSG:3857", "EPSG:4326", *bounds)),
        "crs": str(crs),
        "display_crs": "EPSG:3857",
        "affine": list(affine)[:6],
        "width": w,
        "height": h,
        "layers": layers,
        "display_ranges_db": ranges,
    }


# Server-managed staging only: neither API callers nor STAC asset URLs choose files.
# VV/VH must already be authorized, calibrated RTC gamma0 linear power. This
# processor deliberately does not pretend to calibrate uncorrected GRD products.
def process_radar(request):
    import hashlib
    import json
    import os
    from pathlib import Path

    import numpy as np
    import rasterio
    from rasterio.errors import RasterioError
    from rasterio.features import geometry_mask, geometry_window
    from rasterio.warp import transform_geom

    if not _PROCESSING.acquire(blocking=False):
        raise ProviderUnavailable("Radar processing capacity reached. Retry shortly.", "service_capacity")
    try:
        root = Path(
            os.getenv("AGRIVISION_RADAR_STAGING", Path(__file__).parent / "data" / "authorized-radar")
        ).resolve()
        manifest = root / (request.item_id + ".json")
        if not manifest.is_file():
            from radar_grd import ITEM, process_grd

            if ITEM.fullmatch(request.item_id):
                return process_grd(request)
            raise ProviderUnavailable(
                "No operator-authorized staged RTC bundle for this acquisition. Provide permitted VV/VH files and their reviewed manifest.",
                "authorized_radar_required",
            )
        if manifest.stat().st_size > 32768 or not manifest.resolve().is_relative_to(root):
            raise ValueError("Invalid radar manifest")
        record = json.loads(manifest.read_text(encoding="utf8"))
        if (
            record.get("item_id") != request.item_id
            or record.get("collection") != "sentinel-1-rtc"
            or record.get("quantity") != "gamma0"
            or record.get("units") != "linear_power"
        ):
            raise ValueError("Only reviewed Sentinel1 RTC gamma0 linear-power bundles are supported")
        if record.get("reuse_approved") is not True or not all(
            isinstance(record.get(key), str) and 1 <= len(record[key]) <= 500
            for key in ("license", "authorization_reference", "source_url")
        ):
            raise ProviderUnavailable(
                "Exact bundle reuse approval and provenance are required.", "data_authorization_required"
            )
        if not record["source_url"].startswith("https://") or "?" in record["source_url"]:
            raise ValueError("Use a public provenance URL without access tokens")
        acquired = datetime.fromisoformat(record["acquired_at"].replace("Z", "+00:00"))
        if acquired.tzinfo is None or acquired > datetime.now(UTC):
            raise ValueError("Invalid radar acquisition timestamp")
        paths = {}
        checksums = {}
        for band in ("vv", "vh"):
            asset = record["assets"][band]
            if not re.fullmatch(r"[A-Za-z0-9_.-]{1,150}\.tiff?", asset["file"]) or not re.fullmatch(
                r"[a-f0-9]{64}", asset["sha256"]
            ):
                raise ValueError("Invalid staged radar asset")
            target = (root / asset["file"]).resolve()
            if (
                not target.is_relative_to(root)
                or not target.is_file()
                or target.stat().st_size > 256 * 1024 * 1024
            ):
                raise ValueError("Missing, oversized or untrusted staged radar asset")
            digest = hashlib.sha256()
            with target.open("rb") as stream:
                for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                    digest.update(chunk)
            if digest.hexdigest() != asset["sha256"]:
                raise ValueError("Radar asset checksum mismatch")
            paths[band] = target
            checksums[band] = digest.hexdigest()
        with rasterio.open(paths["vv"]) as vv, rasterio.open(paths["vh"]) as vh:
            if any(
                ds.driver != "GTiff"
                or ds.count != 1
                or ds.crs is None
                or not ds.crs.is_projected
                or ds.crs.linear_units != "metre"
                for ds in (vv, vh)
            ):
                raise ValueError("Single-band projected metre-grid RTC GeoTIFFs required")
            if vv.crs != vh.crs or vv.transform != vh.transform or vv.shape != vh.shape:
                raise ValueError(
                    "VV/VH grids must be identically aligned; implicit polarization resampling is withheld"
                )
            if vv.transform.b or vv.transform.d or vv.transform.a <= 0 or vv.transform.e >= 0:
                raise ValueError("North-up RTC grids required")
            geometry = transform_geom("EPSG:4326", vv.crs, request.geometry.model_dump())
            left, bottom, right, top = shape(geometry).bounds
            if (
                left < vv.bounds.left
                or bottom < vv.bounds.bottom
                or right > vv.bounds.right
                or top > vv.bounds.top
            ):
                raise ValueError(
                    "RTC bundle must cover the entire registered field; partial footprints are withheld"
                )
            window = geometry_window(vv, [geometry])
            if window.width * window.height > 1_048_576:
                raise ValueError("Field window exceeds bounded radar processing capacity")
            affine = vv.window_transform(window)
            arrays = [
                ds.read(1, window=window, masked=True).astype("float32").filled(np.nan) for ds in (vv, vh)
            ]
            footprint = geometry_mask([geometry], out_shape=arrays[0].shape, transform=affine, invert=True)
            field_pixels = int(footprint.sum())
            if not field_pixels:
                raise ValueError("Field has no pixel centres on this RTC grid")
            valid = (
                footprint
                & np.isfinite(arrays[0])
                & np.isfinite(arrays[1])
                & (arrays[0] > 0)
                & (arrays[1] > 0)
            )
            if not valid.any():
                raise ValueError("No common positive valid VV/VH pixels within field")
            values = {}
            for name, array in zip(("VV_DB", "VH_DB"), arrays):
                values[name] = np.where(valid, 10 * np.log10(np.where(valid, array, 1)), np.nan)
            values["VV_VH_DB"] = values["VV_DB"] - values["VH_DB"]
            metrics = {
                name: {
                    "mean": float(array[valid].mean()),
                    "median": float(np.median(array[valid])),
                    "min": float(array[valid].min()),
                    "max": float(array[valid].max()),
                    "unit": "dB",
                }
                for name, array in values.items()
            }
            return {
                "status": "available",
                "method": "sentinel1-rtc-staged-gamma0-v1",
                "item_id": request.item_id,
                "acquired_at": record["acquired_at"],
                "processed_at": datetime.now(UTC).isoformat(),
                "source": "Operator-authorized Sentinel1 RTC bundle",
                "source_url": record["source_url"],
                "license": record["license"],
                "authorization_reference": record["authorization_reference"],
                "controlled_fixture": record.get("controlled_fixture") is True,
                "source_checksums": checksums,
                "orbit_state": record.get("orbit_state"),
                "relative_orbit": record.get("relative_orbit"),
                "quantity": "gamma0",
                "input_units": "linear_power",
                "metrics": metrics,
                "valid_pixels": int(valid.sum()),
                "field_pixels": field_pixels,
                "valid_coverage": float(valid.sum() / field_pixels),
                "pixel_spacing_m": [vv.transform.a, abs(vv.transform.e)],
                "spatial": render(values, vv.crs, affine),
                "limitations": [
                    "RTC calibration/terrain correction must be established by the exact input provenance.",
                    "Display stretches are fixed visualization ranges, not agronomic thresholds.",
                    "Missing, nonpositive, nodata and outside-field pixels are transparent; no optical cloud mask is applied.",
                    "No optical vegetation index, flood diagnosis or crop-health accuracy is inferred.",
                    "Compare acquisitions only with compatible orbit, incidence geometry and processing.",
                ],
            }
    except ProviderUnavailable:
        raise
    except RasterioError as exc:
        raise ProviderUnavailable(
            "Unreadable or non-intersecting RTC raster.", "radar_bundle_invalid"
        ) from exc
    except (KeyError, ValueError, TypeError, OSError) as exc:
        raise ProviderUnavailable("Radar bundle rejected: " + str(exc)[:180], "radar_bundle_invalid") from exc
    finally:
        _PROCESSING.release()


from satellite import PROCESS_SLOTS as _PROCESSING


def discover_radar(request):
    geometry = request.geometry.model_dump()
    payload, freshness = fetch_json(
        CATALOG + "/search",
        ttl=1800,
        attempts=1,
        timeout=15,
        provenance=True,
        body={
            "collections": ["sentinel-1-grd"],
            "intersects": geometry,
            "datetime": request.start_date.isoformat()
            + "T00:00:00Z/"
            + request.end_date.isoformat()
            + "T23:59:59Z",
            "limit": 20,
        },
    )
    if not isinstance(payload, dict) or not isinstance(payload.get("features"), list):
        raise ProviderUnavailable("Invalid radar catalogue response", "provider_schema")
    items = []
    seen = set()
    field = shape(geometry)
    for feature in payload["features"][:20]:
        try:
            item_id = feature["id"]
            props = feature["properties"]
            at = datetime.fromisoformat(props["datetime"].replace("Z", "+00:00"))
            if not isinstance(item_id, str) or not re.fullmatch(r"[A-Za-z0-9_.-]{1,180}", item_id):
                continue
            if (
                item_id in seen
                or at.tzinfo is None
                or at > datetime.now(UTC)
                or not request.start_date <= at.date() <= request.end_date
                or not shape(feature["geometry"]).intersects(field)
            ):
                continue
            seen.add(item_id)
            items.append(
                {
                    "item_id": item_id,
                    "acquired_at": props["datetime"],
                    "sensor": "sentinel-1",
                    "collection": "sentinel-1-grd",
                    "orbit_state": props.get("sat:orbit_state"),
                    "relative_orbit": props.get("sat:relative_orbit"),
                    "polarizations": props.get("sar:polarizations", []),
                    "instrument_mode": props.get("sar:instrument_mode"),
                    "pixel_spacing_m": props.get("sar:pixel_spacing_range"),
                    "raster_access": "open_grd",
                    "catalog_url": CATALOG + "/collections/sentinel-1-grd/items/" + item_id,
                }
            )
        except (KeyError, TypeError, ValueError, ShapelyError):
            continue
    return {
        "status": "available",
        "source": "Microsoft Planetary Computer / ESA Copernicus Sentinel-1 GRD",
        "source_url": "https://planetarycomputer.microsoft.com/dataset/sentinel-1-grd",
        "license": "Copernicus Sentinel data terms",
        "calendar_timezone": "UTC",
        **freshness,
        "observations": items,
        "truncated": any(link.get("rel") == "next" for link in payload.get("links", [])),
        "raster_status": "open_grd_processing",
        "limitations": [
            "Catalogue coverage is not a saved field radar measurement",
            "Processing yields height-corrected gamma0, not terrain-flattened RTC",
            "No flood, waterlogging or crop-health classification is claimed",
        ],
    }

"""Bounded Web Mercator display previews of aligned satellite pixels."""

from base64 import b64encode
from struct import pack
from zlib import compress, crc32

import numpy as np
from rasterio.transform import array_bounds, from_bounds
from rasterio.warp import Resampling, calculate_default_transform, reproject, transform_bounds

MAX_DIMENSION = 192
DISPLAY_CRS = "EPSG:3857"
VERSION = "web-mercator-nearest-v1"


def png(rgba):
    height, width = rgba.shape[:2]

    def chunk(kind, body):
        return pack(">I", len(body)) + kind + body + pack(">I", crc32(kind + body))

    scanlines = b"".join(b"\0" + row.tobytes() for row in rgba)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", compress(scanlines, 6))
        + chunk(b"IEND", b"")
    )


def spatial_products(bands, values, footprint, clear, crs, affine, native_band_m):
    source_height, source_width = footprint.shape
    src_bounds = array_bounds(source_height, source_width, affine)
    target, width, height = calculate_default_transform(
        crs, DISPLAY_CRS, source_width, source_height, *src_bounds
    )
    bounds = array_bounds(height, width, target)
    reduction = max(1, width / MAX_DIMENSION, height / MAX_DIMENSION)
    width, height = max(1, round(width / reduction)), max(1, round(height / reduction))
    target = from_bounds(*bounds, width, height)

    def project(array):
        result = np.full((height, width), np.nan, dtype=np.float32)
        reproject(
            array.astype(np.float32),
            result,
            src_transform=affine,
            src_crs=crs,
            src_nodata=np.nan,
            dst_transform=target,
            dst_crs=DISPLAY_CRS,
            dst_nodata=np.nan,
            resampling=Resampling.nearest,
        )
        return result

    def encode(rgb, valid):
        rgba = np.zeros((height, width, 4), dtype=np.uint8)
        rgba[..., :3][valid] = rgb[valid]
        rgba[..., 3][valid] = 255
        return b64encode(png(rgba)).decode("ascii")

    rgb = np.stack([project(bands[name]) for name in ("red", "green", "blue")], axis=-1)
    valid = np.all(np.isfinite(rgb), axis=-1)
    # Fixed reflectance stretch is for visual display only.
    layers = {"RGB": encode((np.clip(np.nan_to_num(rgb) / 0.3, 0, 1) * 255).astype(np.uint8), valid)}
    for name, array in values.items():
        display = project(array)
        position = np.clip((np.nan_to_num(display) + 1) / 2, 0, 1)
        colors = [(91, 58, 135), (247, 247, 235), (20, 119, 101)]
        palette = np.stack([np.interp(position, [0, 0.5, 1], channel) for channel in zip(*colors)], axis=-1)
        layers[name] = encode(palette.astype(np.uint8), np.isfinite(display))
    within_field = None
    ndvi = values.get("NDVI")
    if ndvi is not None:
        usable = footprint & clear & np.isfinite(ndvi)
        samples = ndvi[usable]
        if samples.size:
            median = float(np.median(samples))
            deviation = project(np.where(usable, ndvi - median, np.nan))
            position = np.clip(np.nan_to_num(deviation) / 2 + 0.5, 0, 1)
            palette = np.stack(
                [
                    np.interp(position, [0, 0.5, 1], channel)
                    for channel in zip((180, 73, 73), (247, 247, 235), (20, 119, 101))
                ],
                axis=-1,
            )
            layers["NDVI_DEVIATION"] = encode(palette.astype(np.uint8), np.isfinite(deviation))
            lo, hi = [float(value) for value in np.quantile(samples, [1 / 3, 2 / 3])]
            within_field = {
                "method": "observed-field-tertiles-v1",
                "valid_pixels": int(samples.size),
                "median_ndvi": median,
                "breaks": [lo, hi],
                "status": "insufficient_variability",
                "groups": [],
                "interpretation": "Relative groups in this acquisition only; not validated stable management zones or treatment prescriptions.",
            }
            if lo < hi and np.unique(samples).size >= 3:
                groups = np.where(ndvi <= lo, 0, np.where(ndvi <= hi, 1, 2))
                zones = project(np.where(usable, groups, np.nan))
                # Light to dark by rank. Red would read as a warning that the image does not support.
                colors = np.array([(240, 210, 138), (111, 174, 143), (15, 90, 76)], dtype=np.uint8)
                layers["NDVI_ZONES"] = encode(colors[np.nan_to_num(zones).astype(int)], np.isfinite(zones))
                pixel_area = abs(affine.a * affine.e - affine.b * affine.d)
                within_field["status"] = "available"
                within_field["groups"] = [
                    {
                        "rank": index + 1,
                        "pixels": int(np.sum(usable & (groups == index))),
                        "valid_raster_area_ha": float(
                            np.sum(usable & (groups == index)) * pixel_area / 10000
                        ),
                    }
                    for index in range(3)
                ]
    common = np.logical_and.reduce([np.isfinite(band) for band in bands.values()])
    # Outside -> transparent; rejected quality, missing bands, all required bands.
    quality = project(np.where(footprint, np.where(clear, np.where(common, 2, 1), 0), np.nan))
    palette = np.array([(117, 124, 139), (239, 164, 65), (20, 119, 101)], dtype=np.uint8)
    layers["QUALITY"] = encode(palette[np.nan_to_num(quality).astype(int)], np.isfinite(quality))
    west, south, east, north = transform_bounds(DISPLAY_CRS, "EPSG:4326", *bounds)
    return {
        "version": VERSION,
        "crs": crs,
        "affine": list(affine)[:6],
        "display_crs": DISPLAY_CRS,
        "bounds": [west, south, east, north],
        "width": width,
        "height": height,
        "source_width": source_width,
        "source_height": source_height,
        "native_band_m": native_band_m,
        "layers": layers,
        **({"within_field": within_field} if within_field else {}),
    }

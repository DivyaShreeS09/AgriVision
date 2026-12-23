import numpy as np


def reflectance(raw, scale, offset, nodata=None):
    raw = np.asarray(raw, dtype=float)
    if not np.isfinite(scale) or not np.isfinite(offset) or scale <= 0:
        raise ValueError("Invalid scaling")
    value = raw * scale + offset
    mask = ~np.isfinite(raw) | (value < 0) | (value > 1)
    if nodata is not None:
        mask |= raw == nodata
    return np.where(mask, np.nan, value)


def clear_pixels(qa, sensor):
    qa = np.asarray(qa)
    if sensor == "sentinel-2":
        # SCL: vegetation, bare soil, water, unclassified. Dark features are excluded.
        return np.isin(qa, [4, 5, 6, 7])
    if sensor == "landsat":
        # QA_PIXEL fill, dilated cloud, cirrus, cloud, shadow, snow; retain water.
        return (qa.astype(np.uint16) & 63) == 0
    raise ValueError("Unsupported sensor")


def indices(bands):
    required = {"blue", "green", "red", "nir", "swir16"}
    if not required.issubset(bands):
        raise ValueError("Missing reflectance bands")
    arrays = {k: np.asarray(bands[k], dtype=float) for k in required}
    if len({a.shape for a in arrays.values()}) != 1:
        raise ValueError("Bands must share a grid")
    b, g, r, n, s = [arrays[k] for k in ["blue", "green", "red", "nir", "swir16"]]

    def ratio(num, den, *inputs):
        valid = np.abs(den) > 1e-10
        for a in inputs:
            valid &= np.isfinite(a) & (a >= 0) & (a <= 1)
        result = np.full(r.shape, np.nan, dtype=float)
        np.divide(num, den, out=result, where=valid)
        return np.where(np.isfinite(result), result, np.nan)

    return {
        "NDVI": ratio(n - r, n + r, n, r),
        "NDWI": ratio(g - n, g + n, g, n),  # McFeeters surface-water index
        "NDMI": ratio(n - s, n + s, n, s),  # vegetation moisture, distinct from NDWI
        "NDBI": ratio(s - n, s + n, s, n),
        "EVI": 2.5 * ratio(n - r, n + 6 * r - 7.5 * b + 1, n, r, b),
        "SAVI": 1.5 * ratio(n - r, n + r + 0.5, n, r),
    }


def summarize(values, footprint):
    total = int(np.count_nonzero(footprint))
    mask = footprint & np.isfinite(values)
    valid = int(np.count_nonzero(mask))
    if not valid:
        return {
            "mean": None,
            "median": None,
            "min": None,
            "max": None,
            "p10": None,
            "p90": None,
            "stddev": None,
            "valid_pixels": 0,
            "valid_coverage": 0,
        }
    v = values[mask]
    p10, p90 = np.quantile(v, [0.1, 0.9])
    return {
        "p10": float(p10),
        "p90": float(p90),
        "stddev": float(np.std(v)),
        "mean": float(np.mean(v)),
        "median": float(np.median(v)),
        "min": float(np.min(v)),
        "max": float(np.max(v)),
        "valid_pixels": valid,
        "valid_coverage": valid / total if total else 0,
    }

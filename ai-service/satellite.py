import math
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import BoundedSemaphore
from urllib.parse import urlencode, urljoin, urlparse

import numpy as np
import rasterio
from providers import ProviderUnavailable, fetch_json
from pyproj import Transformer
from rasterio.enums import Resampling
from rasterio.features import geometry_mask
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
from science import clear_pixels, indices, reflectance, summarize
from shapely import transform as shape_transform
from shapely.errors import ShapelyError
from shapely.geometry import mapping, shape
from spatial_products import spatial_products

CATALOG = "https://earth-search.aws.element84.com/v1"
LANDSAT_CATALOG = "https://planetarycomputer.microsoft.com/api/stac/v1"
LANDSAT_STORAGE = "landsateuwest.blob.core.windows.net"


def catalog(sensor):
    return LANDSAT_CATALOG if sensor == "landsat" else CATALOG


COLLECTIONS = {"sentinel-2": "sentinel-2-c1-l2a", "landsat": "landsat-c2-l2"}
BANDS = {
    "sentinel-2": {
        "blue": "blue",
        "green": "green",
        "red": "red",
        "nir": "nir",
        "swir16": "swir16",
        "qa": "scl",
    },
    "landsat": {
        "blue": "blue",
        "green": "green",
        "red": "red",
        "nir": "nir08",
        "swir16": "swir16",
        "qa": "qa_pixel",
        "saturation": "qa_radsat",
    },
}

MAX_PAGES = 3
PAGE_SIZE = 30


def next_page(result, current, endpoint):
    links = result.get("links", [])
    if not isinstance(links, list):
        return None, True
    for link in links:
        if not isinstance(link, dict) or link.get("rel") != "next":
            continue
        href = link.get("href")
        if not isinstance(href, str) or len(href) > 4096 or link.get("method", "GET") != "GET":
            return None, True
        url = urljoin(current, href)
        parsed = urlparse(url)
        root = urlparse(endpoint)
        if (parsed.scheme, parsed.netloc, parsed.path) != (
            root.scheme,
            root.netloc,
            root.path,
        ) or parsed.fragment:
            return None, True
        return url, False
    return None, False


def discover(request):
    polygon = shape(request.geometry.model_dump())
    end_exclusive = request.end_date + timedelta(days=1)
    params = {
        "collections": COLLECTIONS[request.sensor],
        "bbox": ",".join(map(str, polygon.bounds)),
        "datetime": request.start_date.isoformat() + "T00:00:00Z/" + end_exclusive.isoformat() + "T00:00:00Z",
        "limit": PAGE_SIZE,
    }
    endpoint = catalog(request.sensor) + "/search"
    url = endpoint + "?" + urlencode(params)
    seen = set()
    found = {}
    truncated = False
    for _ in range(MAX_PAGES):
        if url in seen:
            truncated = True
            break
        seen.add(url)
        try:
            result = fetch_json(url, 3600, attempts=1, timeout=7)
        except ProviderUnavailable:
            if len(seen) == 1:
                raise
            truncated = True
            break
        features = result.get("features") if isinstance(result, dict) else None
        if not isinstance(features, list) or len(features) > PAGE_SIZE:
            raise ProviderUnavailable("Invalid STAC response")
        for item in features:
            if not isinstance(item, dict):
                continue
            item_id = item.get("id")
            props = item.get("properties")
            if (
                not isinstance(item_id, str)
                or not re.fullmatch(r"[A-Za-z0-9_.-]{1,180}", item_id)
                or not isinstance(props, dict)
                or item_id in found
            ):
                continue
            cloud = props.get("eo:cloud_cover")
            if (
                isinstance(cloud, bool)
                or not isinstance(cloud, (int, float))
                or not 0 <= cloud <= request.max_cloud
            ):
                continue
            if request.sensor == "landsat" and props.get("platform") not in ("landsat-8", "landsat-9"):
                continue
            try:
                acquired = datetime.fromisoformat(props["datetime"])
                if (
                    acquired.tzinfo is None
                    or not request.start_date <= acquired.astimezone(UTC).date() < end_exclusive
                ):
                    continue
                footprint = shape(item["geometry"])
                overlap = polygon.intersection(footprint).area / polygon.area
                if not footprint.is_valid or overlap <= 0:
                    continue
            except (KeyError, TypeError, ValueError, AttributeError, ShapelyError):
                continue
            found[item_id] = (acquired, {**item, "farm_footprint_overlap": min(1.0, overlap)})
        url, truncated = next_page(result, url, endpoint)
        if not url:
            break
    return [
        item for _, item in sorted(found.values(), key=lambda row: (row[0], row[1]["id"]), reverse=True)
    ], truncated or bool(url)


def search(request):
    return discover(request)[0]


def metadata(item, sensor):
    p = item["properties"]
    return {
        "item_id": item["id"],
        "provider": "Microsoft Planetary Computer / USGS"
        if sensor == "landsat"
        else "Element 84 Earth Search / AWS Open Data",
        "sensor": sensor,
        "platform": p.get("platform"),
        "acquired_at": p["datetime"],
        "scene_cloud_percent": p.get("eo:cloud_cover"),
        "license": "Copernicus Sentinel data terms" if sensor == "sentinel-2" else "USGS public domain",
        "collection": COLLECTIONS[sensor],
        "farm_footprint_overlap": item.get("farm_footprint_overlap"),
        "catalog_url": catalog(sensor) + "/collections/" + COLLECTIONS[sensor] + "/items/" + item["id"],
    }


def safe_asset(url, landsat_token=None):
    p = urlparse(url)
    allowed = {
        "sentinel-cogs.s3.us-west-2.amazonaws.com",
        "e84-earth-search-sentinel-data.s3.us-west-2.amazonaws.com",
        "usgs-landsat.s3.us-west-2.amazonaws.com",
        "landsatlook.usgs.gov",
    }
    if (
        landsat_token
        and p.scheme == "https"
        and p.hostname == LANDSAT_STORAGE
        and p.path.startswith("/landsat-c2/")
        and not p.query
        and not p.username
        and not p.password
    ):
        return url + "?" + landsat_token
    if p.scheme != "https" or p.hostname not in allowed or p.username or p.password:
        raise ProviderUnavailable(
            "Asset needs unsupported credentials or storage access; no substitute values generated"
        )
    return url


PROCESS_SLOTS = BoundedSemaphore(2)


def process(request):
    if not PROCESS_SLOTS.acquire(blocking=False):
        raise ProviderUnavailable("Satellite processing is busy; retry later")
    try:
        return process_item(request)
    except rasterio.errors.RasterioError:
        raise ProviderUnavailable("Satellite raster access or alignment failed") from None
    finally:
        PROCESS_SLOTS.release()


def process_item(request):
    item = next((i for i in search(request) if i["id"] == request.item_id), None)
    if item is None:
        raise ProviderUnavailable("Acquisition not found within requested geometry, dates and cloud filter")
    poly = shape(request.geometry.model_dump())
    center = poly.centroid
    crs = "EPSG:" + str((32600 if center.y >= 0 else 32700) + min(60, int((center.x + 180) // 6) + 1))
    projected = shape_transform(
        poly, Transformer.from_crs("EPSG:4326", crs, always_xy=True).transform, interleaved=False
    )
    resolution = 20 if request.sensor == "sentinel-2" else 30
    left, bottom, right, top = projected.bounds
    width, height = math.ceil((right - left) / resolution), math.ceil((top - bottom) / resolution)
    if width * height > 1_000_000 or width < 1 or height < 1:
        raise ProviderUnavailable("Raster processing pixel budget exceeded")
    affine = from_origin(left, top, resolution, resolution)
    footprint = geometry_mask([mapping(projected)], (height, width), affine, invert=True)
    token = None
    if request.sensor == "landsat":
        authorization = fetch_json(
            "https://planetarycomputer.microsoft.com/api/sas/v1/token/landsateuwest/landsat-c2",
            ttl=0,
            attempts=1,
        )
        token = authorization.get("token")
        if not isinstance(token, str) or len(token) > 4000 or "sig=" not in token:
            raise ProviderUnavailable("Landsat public asset signing unavailable")

    def read_band(name):
        asset = item.get("assets", {}).get(BANDS[request.sensor][name])
        if not asset:
            raise ProviderUnavailable("Required satellite band missing: " + BANDS[request.sensor][name])
        href = safe_asset(asset["href"], token) if token else safe_asset(asset["href"])
        # GDAL reads only the bounded farm window. No directory enumeration or full scene downloads.
        with rasterio.Env(
            GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
            GDAL_HTTP_TIMEOUT="15",
            GDAL_HTTP_MAX_RETRY="0",
            GDAL_NUM_THREADS="1",
            AWS_NO_SIGN_REQUEST="YES",
            CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif,.TIF",
            # Fewer round trips to storage on another continent: no HEAD, and headers read in one request.
            CPL_VSIL_CURL_USE_HEAD="NO",
            GDAL_INGESTED_BYTES_AT_OPEN="65536",
            GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES",
            GDAL_HTTP_VERSION="2",
        ):
            try:
                source = rasterio.open(href)
            except rasterio.errors.RasterioIOError as exc:
                raise ProviderUnavailable(
                    "Could not open the provider raster; access may require credentials"
                ) from exc
            with source as src:
                with WarpedVRT(
                    src,
                    crs=crs,
                    transform=affine,
                    width=width,
                    height=height,
                    resampling=Resampling.nearest,
                    nodata=np.nan,
                    dtype="float32",
                ) as vrt:
                    raw = vrt.read(1, masked=True).filled(np.nan)
                if name in ["qa", "saturation"]:
                    return raw
                band = asset.get("raster:bands", [{}])[0]
                scale = band.get("scale", 0.0000275 if request.sensor == "landsat" else None)
                offset = band.get("offset", -0.2 if request.sensor == "landsat" else None)
                if scale is None or offset is None:
                    raise ProviderUnavailable("Explicit surface reflectance scale/offset missing")
                return reflectance(raw, scale, offset, src.nodata)

    names = [name for name in BANDS[request.sensor] if name != "qa"]
    pool = ThreadPoolExecutor(max_workers=len(names) + 1)
    try:
        qa_read = pool.submit(read_band, "qa")
        # The quality mask decides which pixels count. Bands start with it unless the scene is mostly cloud,
        # where the field is often covered and the bands would be downloaded for nothing.
        mostly_cloud = (item["properties"].get("eo:cloud_cover") or 0) >= 60
        band_reads = {} if mostly_cloud else {name: pool.submit(read_band, name) for name in names}
        qa = qa_read.result()
        clear = np.isfinite(qa) & clear_pixels(np.nan_to_num(qa).astype(np.uint16), request.sensor)
        usable = np.any(clear & footprint)
        if usable and not band_reads:
            band_reads = {name: pool.submit(read_band, name) for name in names}
        arrays = {name: read.result() for name, read in band_reads.items()} if usable else {}
    finally:
        pool.shutdown(wait=False, cancel_futures=True)
    if usable:
        if "saturation" in arrays:
            clear &= arrays.pop("saturation") == 0
    else:
        arrays = {
            name: np.full((height, width), np.nan, dtype="float32") for name in names if name != "saturation"
        }
    for name in arrays:
        arrays[name] = np.where(clear & footprint, arrays[name], np.nan)
    index_arrays = indices(arrays)
    statistics = {name: summarize(value, footprint) for name, value in index_arrays.items()}
    coverage = statistics["NDVI"]["valid_coverage"]
    field_pixels = int(np.count_nonzero(footprint))

    def fraction(mask):
        return int(np.count_nonzero(mask & footprint)) / field_pixels if field_pixels else 0

    coverage_detail = {
        "field_pixels": field_pixels,
        "clear_pixel_coverage": fraction(clear),
        "rgb_valid_coverage": fraction(
            np.logical_and.reduce([np.isfinite(arrays[name]) for name in ("red", "green", "blue")])
        ),
        "common_band_coverage": fraction(
            np.logical_and.reduce([np.isfinite(value) for value in arrays.values()])
        ),
    }
    flags = []
    if coverage < 0.5:
        flags.append("low_valid_coverage")
    if field_pixels < 9:
        flags.append("small_farm_relative_to_resolution")
    result = metadata(item, request.sensor) | {
        "status": "available"
        if any(s["valid_pixels"] for s in statistics.values()) or coverage_detail["rgb_valid_coverage"]
        else "unavailable",
        "processed_at": datetime.now(UTC).isoformat(),
        "processing_method": (
            "sentinel-c1-nearest-v3" if request.sensor == "sentinel-2" else "nearest-per-index-v2"
        ),
        "resolution_m": resolution,
        "crs": crs,
        "valid_coverage": coverage,
        "coverage_detail": coverage_detail,
        "quality_flags": flags,
        "indices": statistics,
        "limitations": "Reflectance indices do not diagnose field conditions. Overall valid_coverage is the historical NDVI alias. Catalogue overlap and scene cloud are distinct from measured within-field coverage.",
    }
    if request.include_spatial and field_pixels:
        native = {name: 30 for name in ("red", "green", "blue", "nir", "swir16")}
        if request.sensor == "sentinel-2":
            native.update(red=10, green=10, blue=10, nir=10, swir16=20)
        result["spatial"] = spatial_products(arrays, index_arrays, footprint, clear, crs, affine, native)
    return result

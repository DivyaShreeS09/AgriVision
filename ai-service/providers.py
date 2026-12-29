import hashlib
import json
import os
import sqlite3
import threading
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import UTC, datetime, timedelta, timezone
from http.client import HTTPException, HTTPSConnection, IncompleteRead
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener

import met_norway
from soil_texture import classify_texture


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = build_opener(NoRedirect())

CACHE = Path(os.environ.get("AGRIVISION_CACHE", Path(__file__).parent / ".cache" / "providers.sqlite"))
ALLOWED = {
    "earth-search.aws.element84.com",
    "api.open-meteo.com",
    "archive-api.open-meteo.com",
    "previous-runs-api.open-meteo.com",
    "rest.isric.org",
    "api.data.gov.in",
    "api.dharun.dev",
    "planetarycomputer.microsoft.com",
    "power.larc.nasa.gov",
}
SOIL_LOCK = threading.Lock()
SOIL_SPACING = 13
SOIL_PROPERTIES = {"phh2o": "-", "soc": "g/kg", "sand": "%", "silt": "%", "clay": "%"}
SOIL_VALUES = ("mean", "Q0.05", "Q0.95")
SOIL_COVERAGE_SECONDS = 10
LOOKBACK_DAYS = 14
soil_last = float("-inf")
forecast_paused_until = 0.0
forecast_issue = None


class ProviderUnavailable(Exception):
    def __init__(self, message, code="provider_unavailable"):
        super().__init__(message)
        self.code = code


def _get_json(url, body, timeout):
    req = Request(
        url,
        data=json.dumps(body).encode() if body is not None else None,
        headers={
            "Accept": "application/json",
            "Content-Type": "application/json",
            "User-Agent": "AgriVision-local/1.0",
        },
    )
    with OPENER.open(req, timeout=timeout) as response:
        if urlparse(response.url).hostname not in ALLOWED:
            raise ProviderUnavailable("Unexpected provider redirect")
        raw = response.read(8_000_001)
        if len(raw) > 8_000_000:
            raise ProviderUnavailable("Provider response exceeds budget")
        # A bounded read ends quietly when the connection drops, so half a reply would look like bad data.
        missing = getattr(response, "length", None)
        if isinstance(missing, int) and missing > 0:
            raise IncompleteRead(raw, missing)
        return json.loads(raw)


def fetch_json(
    url,
    ttl=3600,
    body=None,
    before_fetch=None,
    attempts=2,
    timeout=12,
    *,
    provenance=False,
    cache_period="",
    stale_seconds=0,
    validate=None,
    first=None,
):
    """`first` may return the same payload from a quicker service, or None to use the URL."""
    if urlparse(url).scheme != "https" or urlparse(url).hostname not in ALLOWED:
        raise ValueError("Untrusted provider URL")
    # Hash keys; never persist API key URLs.
    namespace = "retrieval-v1:" + cache_period + ":" if provenance else ""
    key = hashlib.sha256((namespace + url + json.dumps(body, sort_keys=True)).encode()).hexdigest()
    previous = None
    if ttl > 0:
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(CACHE)) as db, db:
            db.execute("CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, expires REAL, payload TEXT)")
            db.execute(
                "CREATE TABLE IF NOT EXISTS stale_cache (key TEXT PRIMARY KEY, expires REAL, payload TEXT)"
            )
            hit = db.execute(
                "SELECT payload FROM cache WHERE key=? AND expires>?", (key, time.time())
            ).fetchone()
            if hit:
                cached = json.loads(hit[0])
                if not provenance:
                    return cached
                return cached["data"], retrieval_metadata(cached["retrieved"], True)
            if provenance and stale_seconds:
                row = db.execute(
                    "SELECT payload FROM stale_cache WHERE key=? AND expires>?", (key, time.time())
                ).fetchone()
                if row:
                    previous = json.loads(row[0])
    quick = first() if first else None
    if before_fetch and quick is None:
        try:
            before_fetch()
        except ProviderUnavailable as error:
            if previous:
                return previous["data"], {
                    **retrieval_metadata(previous["retrieved"], True),
                    "cache_stale": True,
                    "provider_issue": error.code,
                }
            raise
    for attempt in range(attempts):
        try:
            data = quick if quick is not None else _get_json(url, body, timeout)
            if validate is not None:
                validate(data)
            retrieved = time.time()
            stored = {"data": data, "retrieved": retrieved} if provenance else data
            if ttl > 0:
                serialized = json.dumps(stored, allow_nan=False)
                with closing(sqlite3.connect(CACHE)) as db, db:
                    db.execute("DELETE FROM cache WHERE expires<?", (time.time(),))
                    db.execute("DELETE FROM stale_cache WHERE expires<?", (time.time(),))
                    db.execute(
                        "INSERT OR REPLACE INTO cache VALUES (?,?,?)", (key, retrieved + ttl, serialized)
                    )
                    if stale_seconds:
                        db.execute(
                            "INSERT OR REPLACE INTO stale_cache VALUES (?,?,?)",
                            (key, retrieved + ttl + stale_seconds, serialized),
                        )
            return (data, retrieval_metadata(retrieved, False)) if provenance else data
        except HTTPError as exc:
            if exc.code in (401, 403):
                error = ProviderUnavailable("The data provider denied access.", "provider_access_denied")
                break
            if exc.code == 429:
                error = ProviderUnavailable(
                    "The data provider is rate limiting requests.", "provider_rate_limited"
                )
                break
            error = ProviderUnavailable("The data provider returned an HTTP error.", "provider_http_error")
            if exc.code < 500:
                break
        except (OSError, URLError, HTTPException) as exc:
            timed_out = isinstance(exc, TimeoutError) or isinstance(
                getattr(exc, "reason", None), TimeoutError
            )
            error = ProviderUnavailable(
                "The data provider timed out." if timed_out else "The data provider could not be reached.",
                "provider_timeout" if timed_out else "provider_connection",
            )
        except ProviderUnavailable as exc:
            error = exc
            break
        except (ValueError, TypeError, KeyError, AttributeError):
            error = ProviderUnavailable("The data provider returned invalid data.", "provider_schema")
            break
        if attempt + 1 < attempts:
            time.sleep(0.2 * 2**attempt)
    if previous and error.code not in ("provider_access_denied", "provider_schema", "provider_no_coverage"):
        return previous["data"], {
            **retrieval_metadata(previous["retrieved"], True),
            "cache_stale": True,
            "provider_issue": error.code,
        }
    raise error


def retrieval_metadata(retrieved, cached):
    return {
        "retrieved_at": datetime.fromtimestamp(retrieved, UTC).isoformat(),
        "cache_hit": cached,
        "cache_age_seconds": max(0, int(time.time() - retrieved)),
    }


def require_open_meteo_access():
    if os.getenv("OPEN_METEO_NONCOMMERCIAL", "false").lower() != "true":
        raise ProviderUnavailable(
            "Weather is switched off on this server. The operator must set OPEN_METEO_NONCOMMERCIAL=true for noncommercial use.",
            "provider_not_configured",
        )


def era5_daily(latitude, longitude, start, end, variables, *, reference=False, indian_calendar=False):
    require_open_meteo_access()
    calendar = "Asia/Kolkata" if indian_calendar else "UTC"
    params = {
        "latitude": latitude,
        "longitude": longitude,
        "timezone": calendar,
        "models": "era5",
        "daily": ",".join(variables),
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
    }
    result, freshness = fetch_json(
        "https://archive-api.open-meteo.com/v1/archive?" + urlencode(params),
        ttl=(30 if reference else 1) * 86400,
        attempts=1,
        provenance=True,
    )
    validate_weather(result, daily_only=True)
    if result.get("utc_offset_seconds") != (19800 if indian_calendar else 0):
        message = (
            "ERA5 dates must use Indian local days"
            if indian_calendar
            else "ERA5 observations must use UTC days"
        )
        raise ProviderUnavailable(message, "provider_schema")
    if any(
        result.get("daily_units", {}).get(name) != unit or name not in result["daily"]
        for name, unit in variables.items()
    ):
        raise ProviderUnavailable("ERA5 variable units or fields do not match the request")
    return result["daily"], freshness


def era5_precipitation(latitude, longitude, start, end, *, reference=False):
    return era5_daily(latitude, longitude, start, end, {"precipitation_sum": "mm"}, reference=reference)


def weather(data, *, climate_archive=False):
    """Open-Meteo first. A forecast it cannot supply comes from MET Norway until the pause is over."""
    global forecast_paused_until, forecast_issue
    require_open_meteo_access()
    if data.start_date is not None or not met_norway.contact():
        return open_meteo(data, climate_archive=climate_archive)
    try:
        return open_meteo(data, backed_up=True)
    except ProviderUnavailable as error:
        if time.time() >= forecast_paused_until:
            forecast_paused_until = time.time() + (900 if error.code == "provider_rate_limited" else 120)
            forecast_issue = error.code
        try:
            return met_norway.forecast(data.latitude, data.longitude, forecast_issue)
        except ProviderUnavailable:
            raise error from None


def forecast_pause():
    if time.time() < forecast_paused_until:
        raise ProviderUnavailable("The primary forecast is paused after a failure.", forecast_issue)


def open_meteo(data, *, climate_archive=False, backed_up=False):
    historical = data.start_date is not None
    from datetime import timedelta

    local_now = datetime.now(timezone(timedelta(hours=5, minutes=30)))
    calendar = "UTC" if historical else "Asia/Kolkata"
    params = {
        "latitude": data.latitude,
        "longitude": data.longitude,
        "timezone": calendar,
        "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum,et0_fao_evapotranspiration",
        "hourly": "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,soil_moisture_0_to_7cm"
        if historical
        else "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,soil_moisture_0_to_1cm",
    }
    if historical:
        params.update(start_date=data.start_date.isoformat(), end_date=data.end_date.isoformat())
        if climate_archive:
            params.pop("hourly")
            params["models"] = "era5"
    else:
        params.update(
            current="temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m",
            # Named dates: just after midnight in India the provider's own "today" is still yesterday.
            start_date=local_now.date().isoformat(),
            end_date=(local_now.date() + timedelta(days=6)).isoformat(),
        )
    url = (
        (
            "https://archive-api.open-meteo.com/v1/archive"
            if historical
            else "https://api.open-meteo.com/v1/forecast"
        )
        + "?"
        + urlencode(params)
    )
    result, freshness = fetch_json(
        url,
        86400 if historical else 1800,
        provenance=True,
        cache_period="" if historical else local_now.date().isoformat(),
        # With a backup ready, one short try is enough. A saved answer is still used during a pause.
        **({"before_fetch": forecast_pause, "attempts": 1, "timeout": 8} if backed_up else {}),
    )
    validate_weather(result, daily_only=historical and climate_archive)
    periods = result["daily"]
    dates = periods["time"]
    if not historical:
        expected = [(local_now.date() + timedelta(days=i)).isoformat() for i in range(7)]
        if result.get("utc_offset_seconds") != 19800 or dates != expected:
            raise ProviderUnavailable("Weather forecast does not match the current Indian calendar")
    rain = periods.get("precipitation_sum", [])
    et0 = periods.get("et0_fao_evapotranspiration", [])
    balance = [
        {"date": day, "precipitation_minus_reference_et_mm": round(r - e, 2)}
        for day, r, e in zip(dates, rain, et0)
        if r is not None and e is not None
    ]
    result["reference_water_balance"] = balance
    result["reference_water_balance_note"] = (
        "Negative values indicate precipitation below reference evapotranspiration for that day. "
        "Crop water demand, irrigation, runoff, and soil storage are not included."
    )
    return {
        "status": "available",
        "kind": "modeled_estimate",
        "source": "Open-Meteo / underlying forecast or reanalysis models",
        "source_url": "https://open-meteo.com/",
        "license": "CC BY 4.0; hosted API noncommercial terms",
        **freshness,
        "calendar_timezone": calendar,
        "period_kind": "archive" if historical else "forecast",
        "limitations": "Grid model estimates; not a farm weather station. Check provider model resolution.",
        "data": result,
    }


def validate_weather(data, *, daily_only=False):
    if not isinstance(data, dict) or not isinstance(data.get("daily"), dict):
        raise ProviderUnavailable("Invalid weather response")
    for section in ["daily"] if daily_only else ["hourly", "daily"]:
        block = data.get(section)
        if not isinstance(block, dict) or not isinstance(block.get("time"), list):
            raise ProviderUnavailable("Missing weather times")
        if any(
            not isinstance(v, list) or len(v) != len(block["time"]) for k, v in block.items() if k != "time"
        ):
            raise ProviderUnavailable("Misaligned weather series")
        for k, v in block.items():
            if k != "time" and any(
                x is not None and (not isinstance(x, (int, float)) or not -1e6 < x < 1e6) for x in v
            ):
                raise ProviderUnavailable("Invalid weather value")


def parse_soil(result):
    layers = result.get("properties", {}).get("layers")
    if not isinstance(layers, list) or not layers:
        raise ProviderUnavailable("Soil properties missing")
    output = []
    for layer in layers:
        factor = layer.get("unit_measure", {}).get("d_factor")
        if not isinstance(factor, (int, float)) or factor <= 0:
            raise ProviderUnavailable("Soil conversion factor missing")
        for depth in layer.get("depths", []):
            raw = depth.get("values", {})
            values = {}
            for key in ["mean", "Q0.05", "Q0.95"]:
                value = raw.get(key)
                if value is not None and (not isinstance(value, (int, float)) or value < 0):
                    raise ProviderUnavailable("Invalid soil value")
                values[key] = value / factor if value is not None else None
            output.append(
                {
                    "property": layer["name"],
                    "depth": depth.get("label"),
                    "unit": layer["unit_measure"].get("target_units"),
                    **values,
                }
            )
    return output


def soil_coverage(longitude, latitude):
    """The same 250 m SoilGrids square from ISRIC's coverage service, which answers sooner than its point service."""
    import rasterio
    from pyproj import Transformer

    grid = Transformer.from_crs(
        "EPSG:4326", "+proj=igh +lat_0=0 +lon_0=0 +datum=WGS84 +units=m +no_defs", always_xy=True
    )
    left, bottom = [int(v // 250 * 250) for v in grid.transform(longitude, latitude)]
    crs = "http://www.opengis.net/def/crs/EPSG/0/152160"

    def layer(name):
        connection = HTTPSConnection("maps.isric.org", timeout=6)
        try:
            values = {}
            for value in SOIL_VALUES:
                query = [
                    ("map", f"/map/{name}.map"),
                    ("SERVICE", "WCS"),
                    ("VERSION", "2.0.1"),
                    ("REQUEST", "GetCoverage"),
                    ("COVERAGEID", f"{name}_0-5cm_{value}"),
                    ("FORMAT", "image/tiff"),
                    ("SUBSET", f"X({left},{left + 250})"),
                    ("SUBSET", f"Y({bottom},{bottom + 250})"),
                    ("SUBSETTINGCRS", crs),
                    ("OUTPUTCRS", crs),
                ]
                connection.request(
                    "GET", "/mapserv?" + urlencode(query), headers={"User-Agent": "AgriVision-local/1.0"}
                )
                response = connection.getresponse()
                raw = response.read(1_000_001)
                if response.status != 200 or len(raw) > 1_000_000:
                    raise ValueError("Unexpected soil coverage response")
                with rasterio.MemoryFile(raw) as memory, memory.open() as image:
                    if image.shape != (1, 1):
                        raise ValueError("Unexpected soil coverage size")
                    values[value] = int(image.read(1)[0, 0])
            return name, values
        finally:
            connection.close()

    pool = ThreadPoolExecutor(max_workers=len(SOIL_PROPERTIES))
    try:
        found = dict(pool.map(layer, SOIL_PROPERTIES, timeout=SOIL_COVERAGE_SECONDS))
    except (OSError, HTTPException, ValueError):
        return None
    finally:
        pool.shutdown(wait=False, cancel_futures=True)
    # Soil never has pH 0: the map stores 0 where it has no estimate, such as towns and water.
    mapped = found["phh2o"]["mean"] > 0
    return {
        "properties": {
            "layers": [
                {
                    "name": name,
                    "unit_measure": {"d_factor": 10, "target_units": unit},
                    "depths": [
                        {"label": "0-5cm", "values": found[name] if mapped else dict.fromkeys(SOIL_VALUES)}
                    ],
                }
                for name, unit in SOIL_PROPERTIES.items()
            ]
        }
    }


def soil(data):
    params = [("lon", data.longitude), ("lat", data.latitude), ("depth", "0-5cm")]
    params += [("property", p) for p in SOIL_PROPERTIES]
    params += [("value", v) for v in SOIL_VALUES]

    def limit_soil_fetch():
        # ISRIC allows five requests a minute. A second field waits its turn instead of being refused.
        global soil_last
        with SOIL_LOCK:
            now = time.monotonic()
            turn = max(now, soil_last + SOIL_SPACING)
            if turn - now > SOIL_SPACING:
                raise ProviderUnavailable(
                    "Several soil requests are waiting; retry shortly.", "provider_rate_limited"
                )
            soil_last = turn
        time.sleep(turn - now)

    def validate_soil(payload):
        if not any(row["mean"] is not None for row in parse_soil(payload)):
            raise ProviderUnavailable(
                "SoilGrids has no usable estimates at this point.", "provider_no_coverage"
            )

    result, freshness = fetch_json(
        "https://rest.isric.org/soilgrids/v2.0/properties/query?" + urlencode(params),
        30 * 86400,
        before_fetch=limit_soil_fetch,
        attempts=1,  # A second try would break the spacing; the caller asks again instead.
        provenance=True,
        timeout=13,
        stale_seconds=60 * 86400,
        validate=validate_soil,
        cache_period="soil-validated-v1",
        first=lambda: soil_coverage(data.longitude, data.latitude),
    )
    properties = parse_soil(result)
    reported = [p for p in properties if p.get("mean") is not None]
    expected = set(SOIL_PROPERTIES)
    present = {p["property"] for p in reported}
    status = "available" if expected.issubset(present) else "partial" if reported else "unavailable"
    reason = None if status == "available" else "Some or all requested soil estimates are missing"
    if freshness.get("cache_stale"):
        status, reason = "stale", "Showing older saved soil estimates because refresh failed."
    return {
        "status": status,
        "reason": reason,
        "kind": "modeled_estimate",
        "source": "ISRIC SoilGrids 2.0",
        "source_url": "https://isric.org/explore/soilgrids",
        "license": "CC BY 4.0",
        "resolution_m": 250,
        **freshness,
        "limitations": "Coarse model estimates, not direct farm measurements. Q0.05/Q0.95 are model prediction quantiles.",
        "properties": properties,
        "texture": classify_texture(properties),
    }


def climatology(data):
    """Long-term monthly means for one point; a grid climatology, not a station."""
    months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]

    def parse(payload):
        values = payload["properties"]["parameter"]
        units = {k: payload["parameters"][k]["units"] for k in ("T2M", "PRECTOTCORR")}
        if units != {"T2M": "C", "PRECTOTCORR": "mm/day"}:
            raise ProviderUnavailable("Unexpected climatology units", "provider_schema")
        temperature, rain = [[float(values[k][m]) for m in months] for k in ("T2M", "PRECTOTCORR")]
        if any(not -60 <= v <= 60 for v in temperature) or any(not 0 <= v <= 100 for v in rain):
            raise ProviderUnavailable(
                "Climatology has no usable values at this point.", "provider_no_coverage"
            )
        return temperature, rain

    query = urlencode(
        {
            "parameters": "T2M,PRECTOTCORR",
            "community": "AG",
            "longitude": round(data.longitude, 2),
            "latitude": round(data.latitude, 2),
            "format": "JSON",
        }
    )
    payload, freshness = fetch_json(
        "https://power.larc.nasa.gov/api/temporal/climatology/point?" + query,
        30 * 86400,
        attempts=1,
        timeout=20,
        provenance=True,
        validate=parse,
    )
    temperature, rain = parse(payload)
    return {
        "status": "available",
        "kind": "modeled_climatology",
        "source": "NASA POWER (MERRA-2) monthly climatology",
        "source_url": "https://power.larc.nasa.gov/",
        "license": "NASA open data; acknowledgement requested",
        "period": payload["header"].get("range"),
        **freshness,
        "mean_temperature_c": temperature,
        "rain_mm_per_day": rain,
        "limitations": "About 50 km grid average over many years. Local fields and any single season will differ.",
    }


def commodity_official(state="Tamil Nadu", commodity=None, offset=0):
    key = os.getenv("DATA_GOV_IN_API_KEY")
    if not key:
        raise ProviderUnavailable("DATA_GOV_IN_API_KEY is required")
    params = {"api-key": key, "format": "json", "limit": 100, "offset": offset, "filters[state]": state}
    if commodity:
        params["filters[commodity]"] = commodity
    data = fetch_json(
        "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070?" + urlencode(params), 3600
    )
    records = data.get("records")
    if not isinstance(records, list):
        raise ProviderUnavailable("Invalid commodity response")
    cleaned = []
    for row in records:
        try:
            low, modal, high = [float(row[k]) for k in ["min_price", "modal_price", "max_price"]]
            if not 0 <= low <= modal <= high < 1e8:
                raise ValueError()
            acquired = datetime.strptime(row["arrival_date"], "%d/%m/%Y").date().isoformat()
            cleaned.append(
                {k: row.get(k) for k in ["state", "district", "market", "commodity", "variety"]}
                | {
                    "grade": row.get("grade") or "Unspecified",
                    "observed_date": acquired,
                    "min_price": low,
                    "modal_price": modal,
                    "max_price": high,
                }
            )
        except (KeyError, ValueError, TypeError):
            raise ProviderUnavailable("Malformed commodity record")
    return {
        "status": "available" if cleaned else "unavailable",
        "source": "AGMARKNET via data.gov.in",
        "kind": "reported_wholesale_market_price",
        "unit": "INR/quintal",
        "records": cleaned,
        "next_offset": offset + 100 if len(records) == 100 else None,
        "limitations": "Up to 100 records; not a demand measure, platform listing price or completed transaction price.",
    }


def commodity_mandi(
    state="Tamil Nadu",
    commodity=None,
    offset=0,
    district=None,
    observed_date=None,
    *,
    coverage_only=False,
    ttl=1800,
):
    if offset < 0 or offset >= 1000:
        raise ProviderUnavailable("Unsupported Mandi result offset")

    params = {"state": state, "limit": 1000}

    if commodity:
        params["commodity"] = commodity
    if district:
        params["district"] = district
    if observed_date:
        params["date"] = observed_date

    payload, freshness = fetch_json(
        "https://api.dharun.dev/v1/mandi?" + urlencode(params),
        ttl=ttl,
        timeout=7,
        attempts=1 if coverage_only else 2,
        provenance=True,
    )

    if not isinstance(payload, dict):
        raise ProviderUnavailable("Invalid Mandi response")

    records = payload.get("data")
    meta = payload.get("meta", {})

    if not isinstance(records, list) or not isinstance(meta, dict):
        raise ProviderUnavailable("Invalid Mandi records")

    source = meta.get("source", {})
    if not isinstance(source, dict):
        raise ProviderUnavailable("Missing Mandi provenance")

    cleaned = []

    page_size = 1000 if coverage_only else 100
    for row in records[offset : offset + page_size]:
        try:
            low, modal, high = [float(row[k]) for k in ["min_price", "modal_price", "max_price"]]

            if not 0 <= low <= modal <= high < 1e8:
                raise ValueError("Invalid prices")

            acquired = datetime.strptime(row["date"], "%Y-%m-%d").date().isoformat()

            fields = ["state", "district", "market", "commodity", "variety"]

            if any(not isinstance(row.get(k), str) or not row[k].strip() for k in fields):
                raise ValueError("Missing market identity")

            if row["state"].casefold() != state.casefold():
                raise ValueError("Unexpected state")

            if commodity and row["commodity"].casefold() != commodity.casefold():
                raise ValueError("Unexpected commodity")

            if district and row["district"].casefold() != district.casefold():
                raise ValueError("Unexpected district")

            if observed_date and acquired != observed_date:
                raise ValueError("Unexpected observation date")

            cleaned.append(
                {
                    **{k: row[k] for k in fields},
                    "grade": row.get("grade") or "Unspecified",
                    "observed_date": acquired,
                    "min_price": low,
                    "modal_price": modal,
                    "max_price": high,
                }
            )

        except (KeyError, ValueError, TypeError):
            raise ProviderUnavailable("Malformed Mandi record")

    next_offset = offset + page_size if offset + page_size < len(records) else None

    return {
        "status": "available" if cleaned else "unavailable",
        "reason": None if cleaned else "No reported prices matched the requested market filters.",
        **({} if cleaned else {"reason_code": "no_matching_prices"}),
        **freshness,
        "source": "AGMARKNET via India Mandi API",
        "source_url": source.get("url"),
        "license": source.get("licence"),
        "attribution": source.get("attribution"),
        "provider_retrieved_at": source.get("retrieved"),
        "source_version": source.get("version"),
        "kind": "reported_wholesale_market_price",
        "unit": "INR/quintal",
        "records": cleaned,
        "next_offset": next_offset,
        "provider_total": meta.get("total"),
        "truncated": (isinstance(meta.get("total"), int) and meta["total"] > len(records)),
        "limitations": (
            "Third-party AGMARKNET distribution. "
            "Maximum 1000 records per query. "
            "Not a demand measure or guaranteed selling price."
        ),
    }


def commodity(
    state="Tamil Nadu", commodity=None, offset=0, district=None, observed_date=None, *, check_coverage=False
):
    provider = os.getenv("COMMODITY_PROVIDER", "mandi").strip().lower()

    if provider == "official":
        if district or observed_date:
            raise ProviderUnavailable("Historical date and district queries require the Mandi provider")
        return commodity_official(state, commodity, offset)

    if provider == "mandi":
        result = commodity_mandi(state, commodity, offset, district, observed_date)
        if commodity and not observed_date and not result.get("provider_total") and not result["records"]:
            result = latest_reported_day(result, state, commodity, offset, district)
        if (
            check_coverage
            and district
            and commodity
            and offset == 0
            and result.get("reason_code") == "no_matching_prices"
        ):
            return district_market_coverage(result, state, district, commodity, observed_date)
        return result

    raise ProviderUnavailable("Unknown commodity provider")


def latest_reported_day(empty, state, commodity, offset, district):
    """Without a date the feed answers for today only, and paddy markets do not report at weekends."""
    today = datetime.now(timezone(timedelta(hours=5, minutes=30))).date()

    def day(ago):
        try:
            return commodity_mandi(
                state, commodity, offset, district, (today - timedelta(days=ago)).isoformat(), ttl=21600
            )
        except ProviderUnavailable:
            return empty

    with ThreadPoolExecutor(4) as pool:
        for start in range(1, LOOKBACK_DAYS + 1, 4):
            days = range(start, min(start + 4, LOOKBACK_DAYS + 1))
            for result in pool.map(day, days):
                if result["records"]:
                    return result
    return empty


def district_market_coverage(exact, state, district, commodity, observed_date):
    try:
        broad = commodity_mandi(state, district=district, observed_date=observed_date, coverage_only=True)
    except ProviderUnavailable as error:
        return {
            **exact,
            "coverage": {"status": "unavailable", "reason": str(error), "reason_code": error.code},
        }

    # Only formatting variants of the same market product are eligible.
    # Paddy is unmilled grain and remains distinct from the published Rice series.
    def key(label):
        return " ".join(unicodedata.normalize("NFKC", label).casefold().split())

    rows = broad["records"]
    local_today = datetime.now(timezone(timedelta(hours=5, minutes=30))).date().isoformat()
    valid = [row for row in rows if row["observed_date"] <= local_today]
    matching = [row for row in valid if key(row["commodity"]) == key(commodity)]
    coverage = {
        "status": "checked",
        "district": district,
        "requested_commodity": commodity,
        "reports_checked": len(valid),
        "markets_checked": len({row["market"] for row in valid}),
        "earliest_report_date": min((row["observed_date"] for row in valid), default=None),
        "latest_report_date": max((row["observed_date"] for row in valid), default=None),
        "truncated": broad["truncated"]
        or (broad.get("provider_total") is None and len(rows) == 1000)
        or len(matching) > 100,
        "retrieved_at": broad.get("retrieved_at"),
        "cache_hit": broad.get("cache_hit"),
    }
    if matching:
        return {**broad, "records": matching[:100], "next_offset": None, "coverage": coverage}
    return {**exact, "coverage": coverage}


def commodity_catalogue(state="Tamil Nadu"):
    provider = os.getenv("COMMODITY_PROVIDER", "mandi").strip().lower()

    if provider != "mandi":
        raise ProviderUnavailable("Dynamic catalogue requires the Mandi provider")

    payload = fetch_json(
        "https://api.dharun.dev/v1/mandi/commodities?" + urlencode({"state": state}), ttl=1800
    )

    if not isinstance(payload, dict):
        raise ProviderUnavailable("Invalid commodity catalogue")

    records = payload.get("data")
    meta = payload.get("meta", {})

    if not isinstance(records, list) or not isinstance(meta, dict):
        raise ProviderUnavailable("Invalid catalogue records")

    names = set()

    for row in records:
        if not isinstance(row, dict):
            raise ProviderUnavailable("Malformed catalogue entry")

        name = row.get("commodity")

        if not isinstance(name, str) or not name.strip():
            raise ProviderUnavailable("Invalid commodity name")

        if len(name.strip()) > 100:
            raise ProviderUnavailable("Commodity name exceeds limit")

        names.add(name.strip())

    source = meta.get("source", {})

    if not isinstance(source, dict):
        raise ProviderUnavailable("Invalid catalogue provenance")

    return {
        "status": "available" if names else "unavailable",
        "state": state,
        "commodities": sorted(names, key=str.casefold),
        "count": len(names),
        "source": "AGMARKNET via India Mandi API",
        "source_url": source.get("url"),
        "license": source.get("licence"),
        "attribution": source.get("attribution"),
        "provider_retrieved_at": source.get("retrieved"),
        "limitations": "Reported commodities only. Availability may vary by date and market.",
    }

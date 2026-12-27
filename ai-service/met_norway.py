"""Backup forecast from MET Norway (https://api.met.no/doc/TermsOfService), used when Open-Meteo is unavailable."""

import gzip
import json
import os
import threading
import time
import zlib
from collections import OrderedDict
from datetime import UTC, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from http.client import HTTPException
from urllib.error import HTTPError
from urllib.parse import urlencode, urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener

URL = "https://api.met.no/weatherapi/locationforecast/2.0/complete"
IST = timezone(timedelta(hours=5, minutes=30))
HOUR = timedelta(hours=1)
REUSE_SECONDS = 3 * 3600  # Outside the Nordic area the terms ask for three hours between identical requests.
MAX_PLACES = 256
UNITS = {
    "air_temperature": "celsius",
    "relative_humidity": "%",
    "wind_speed": "m/s",
    "precipitation_amount": "mm",
}


class SameHost(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        target = urlparse(newurl)
        if target.scheme != "https" or target.hostname != "api.met.no":
            return None
        return super().redirect_request(req, fp, code, msg, headers, newurl)


OPENER = build_opener(SameHost())
_lock = threading.Lock()
_places = OrderedDict()
_paused_until = 0.0


def contact():
    """The address MET Norway asks every client to identify itself with. Without one the backup stays off."""
    value = os.environ.get("MET_NORWAY_CONTACT", "").strip()
    return value if value.startswith("https://") and value.isascii() and value.isprintable() else None


def _request(place, modified):
    headers = {
        "Accept": "application/json",
        "Accept-Encoding": "gzip",
        "User-Agent": f"AgriVision/1.0 {contact()}",
    }
    if modified:
        headers["If-Modified-Since"] = modified
    query = urlencode({"lat": f"{place[0]:.2f}", "lon": f"{place[1]:.2f}"})
    try:
        with OPENER.open(Request(f"{URL}?{query}", headers=headers), timeout=10) as response:
            raw = response.read(8_000_001)
            if len(raw) > 8_000_000:
                raise ValueError("Oversized forecast")
            if response.headers.get("Content-Encoding") == "gzip":
                raw = gzip.decompress(raw)
            return json.loads(raw), response.headers
    except HTTPError as error:
        if error.code == 304 and modified:
            return None, error.headers
        raise


def _fetch(latitude, longitude):
    """The provider's own answer for a place rounded to about 1 km, reused for as long as its terms ask."""
    from providers import ProviderUnavailable

    global _paused_until
    place = (round(latitude, 2), round(longitude, 2))
    with _lock:
        now = time.time()
        held = _places.get(place)
        if held and now < held["until"]:
            return held, True
        if now < _paused_until:
            raise ProviderUnavailable("The backup forecast is paused after a failure.", "provider_unavailable")
        try:
            data, headers = _request(place, held and held["modified"])
            data = data or held["data"]
            normalize(data, datetime.fromtimestamp(now, UTC))
        except (
            OSError,
            EOFError,
            zlib.error,
            HTTPException,
            ValueError,
            TypeError,
            KeyError,
            AttributeError,
        ) as error:
            refused = isinstance(error, HTTPError) and error.code in (403, 429)
            _paused_until = now + (600 if refused else 120)
            raise ProviderUnavailable(
                "The backup forecast is unavailable.",
                "provider_rate_limited" if refused else "provider_unavailable",
            ) from error
        try:
            expires = parsedate_to_datetime(headers.get("Expires") or "").timestamp()
        except (TypeError, ValueError):
            expires = 0
        held = {
            "data": data,
            "modified": headers.get("Last-Modified") or (held and held["modified"]),
            "retrieved": now,
            # A wrong header must not hold one forecast for days.
            "until": min(max(expires, now + REUSE_SECONDS), now + 2 * REUSE_SECONDS),
        }
        _places[place] = held
        _places.move_to_end(place)
        while len(_places) > MAX_PLACES:
            _places.popitem(last=False)
        return held, False


def normalize(answer, now):
    """MET Norway's steps in the shape of the primary forecast. What it does not supply stays None."""
    properties = answer["properties"]
    units = properties["meta"]["units"]
    if any(units.get(name) != unit for name, unit in UNITS.items()):
        raise ValueError("Unexpected forecast units")
    steps = [
        (datetime.fromisoformat(step["time"].replace("Z", "+00:00")).astimezone(IST), step["data"])
        for step in properties["timeseries"]
    ]
    if not steps or any(a[0] >= b[0] for a, b in zip(steps, steps[1:])):
        raise ValueError("Forecast times are missing or out of order")
    today = now.astimezone(IST).date()
    midnight = datetime.combine(today, datetime.min.time(), IST)
    days = [today + timedelta(days=i) for i in range(7)]
    start = max(steps[0][0], midnight)
    if start.date() != today:
        raise ValueError("Forecast does not begin today")

    # Rain: follow the shortest periods end to end, sharing one that crosses midnight by time.
    rain = dict.fromkeys(days, 0.0)
    covered = dict.fromkeys(days, timedelta())
    hourly_rain = {}
    lows, highs = {day: [] for day in days}, {day: [] for day in days}
    reached = steps[0][0]
    for at, data in steps:
        reading = data["instant"]["details"]
        if at.date() in lows:
            lows[at.date()].append(reading["air_temperature"])
            highs[at.date()].append(reading["air_temperature"])
        if at < reached:
            continue
        length = 1 if "next_1_hours" in data else 6
        period = data.get(f"next_{length}_hours", {}).get("details", {})
        amount = period.get("precipitation_amount")
        if amount is None:
            continue
        if amount < 0:
            raise ValueError("Negative rain")
        end = reached = at + length * HOUR
        if length == 1:
            hourly_rain[end] = amount
        for day in days:
            opens = datetime.combine(day, datetime.min.time(), IST)
            overlap = min(end, opens + 24 * HOUR) - max(at, opens)
            if overlap > timedelta():
                rain[day] += amount * (overlap / (length * HOUR))
                covered[day] += overlap
        middle = (at + length * HOUR / 2).date()
        if length == 6 and middle in lows and "air_temperature_max" in period:
            lows[middle].append(period["air_temperature_min"])
            highs[middle].append(period["air_temperature_max"])
    expected = {day: 24 * HOUR for day in days}
    expected[today] = midnight + 24 * HOUR - start

    shown = [(at, data["instant"]["details"]) for at, data in steps if at.date() in rain]
    past = [(at, reading) for at, reading in shown if at <= now]
    stamp = "%Y-%m-%dT%H:%M"

    def values(at, reading):
        return {
            "time": at.strftime(stamp),
            "temperature_2m": reading["air_temperature"],
            "relative_humidity_2m": reading["relative_humidity"],
            # Reported against the hour that has just ended, as the primary provider does.
            "precipitation": hourly_rain.get(at),
            "wind_speed_10m": round(reading["wind_speed"] * 3.6, 1),
        }

    rows = [values(at, reading) for at, reading in shown]
    return {
        "utc_offset_seconds": 19800,
        "first_day_from": start.strftime(stamp) if start > midnight else None,
        "current": values(*past[-1]) if past and now - past[-1][0] <= HOUR else None,
        "hourly": {key: [row[key] for row in rows] for key in rows[0]},
        "daily": {
            "time": [day.isoformat() for day in days],
            "temperature_2m_max": [max(highs[day], default=None) for day in days],
            "temperature_2m_min": [min(lows[day], default=None) for day in days],
            "precipitation_sum": [
                round(rain[day], 1) if covered[day] == expected[day] else None for day in days
            ],
            "et0_fao_evapotranspiration": [None] * 7,
        },
    }


def forecast(latitude, longitude, issue):
    """The backup forecast, in the same envelope as the primary one. `issue` says why it was needed."""
    held, hit = _fetch(latitude, longitude)
    now = time.time()
    data = normalize(held["data"], datetime.fromtimestamp(now, UTC))
    return {
        "status": "available",
        "kind": "modeled_estimate",
        "source": "Based on data from MET Norway (CC BY 4.0), backup forecast",
        "source_url": "https://api.met.no/doc/License",
        "license": "CC BY 4.0 / NLOD 2.0; daily values calculated by AgriVision",
        "retrieved_at": datetime.fromtimestamp(held["retrieved"], UTC).isoformat(),
        "cache_hit": hit,
        "cache_age_seconds": max(0, int(now - held["retrieved"])),
        # Callers keep an answer for up to 15 minutes themselves.
        "valid_until": datetime.fromtimestamp(held["until"] + 900, UTC).isoformat(),
        "backup": True,
        "primary_issue": issue,
        "first_day_from": data.pop("first_day_from"),
        "calendar_timezone": "Asia/Kolkata",
        "period_kind": "forecast",
        "limitations": (
            "Backup grid model forecast, not a farm weather station. Today may cover only the hours still ahead. "
            "Later days use six-hour steps; a six-hour rain total that crosses midnight is divided by time. "
            "Reference water loss (ET0) and soil moisture are not supplied."
        ),
        "data": {**data, "reference_water_balance": []},
    }

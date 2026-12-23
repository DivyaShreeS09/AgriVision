from datetime import UTC, date, datetime, timedelta
from math import isfinite
from numbers import Real
from statistics import median

from providers import ProviderUnavailable, era5_precipitation, weather
from schemas import WeatherRequest

NORMAL_FIRST, NORMAL_LAST = 1991, 2020
ARCHIVE_LAG_DAYS = 7
WINDOWS = (1, 3, 6)


def shift_month(day, offset):
    year, month = divmod(day.year * 12 + day.month - 1 + offset, 12)
    return date(year, month + 1, 1)


def monthly_precipitation(daily, start, end):
    times = daily.get("time", [])
    values = daily.get("precipitation_sum", [])
    expected = [start + timedelta(days=i) for i in range((end - start).days + 1)]
    if times != [day.isoformat() for day in expected] or len(values) != len(expected):
        raise ProviderUnavailable("ERA5 precipitation dates are missing or misaligned")
    months = {}
    for day, value in zip(expected, values):
        key = day.replace(day=1)
        if type(value) not in (float, int) or not isfinite(value) or value < 0:
            months[key] = None
        elif key not in months or months[key] is not None:
            months[key] = months.get(key, 0) + value
    return months


def rainfall_context(coords, today=None):
    today = today or datetime.now(UTC).date()
    cutoff = today - timedelta(days=ARCHIVE_LAG_DAYS)
    target_end_month = shift_month(cutoff, -1)
    if shift_month(cutoff, 1) - timedelta(days=1) == cutoff:
        target_end_month = cutoff.replace(day=1)
    target_start = shift_month(target_end_month, 1 - max(WINDOWS))
    target_end = shift_month(target_end_month, 1) - timedelta(days=1)
    source = {
        "source": "Open-Meteo / ECMWF ERA5 reanalysis",
        "source_url": "https://open-meteo.com/en/docs/historical-weather-api",
        "model": "ERA5",
        "nominal_grid_degrees": 0.25,
        "calendar_timezone": "UTC",
        "reference_start_year": NORMAL_FIRST,
        "reference_end_year": NORMAL_LAST,
        "archive_lag_days": ARCHIVE_LAG_DAYS,
        "end_date": target_end,
        "limitations": "Historical precipitation rank only. It does not classify drought or measure field soil moisture, crop stress or irrigation.",
    }
    if target_end_month.year <= NORMAL_LAST:
        return {**source, "status": "unavailable", "reason": "Target must follow the climate reference years"}
    ref_start = shift_month(date(NORMAL_FIRST, 1, 1), 1 - max(WINDOWS))
    ref_end = date(NORMAL_LAST, 12, 31)
    baseline, ref_meta = era5_precipitation(
        coords.latitude, coords.longitude, ref_start, ref_end, reference=True
    )
    recent, metadata = era5_precipitation(coords.latitude, coords.longitude, target_start, target_end)
    references = monthly_precipitation(baseline, ref_start, ref_end)
    target = monthly_precipitation(recent, target_start, target_end)

    def accumulated(monthly, last, count):
        values = [monthly.get(shift_month(last, -offset)) for offset in range(count)]
        return None if None in values else sum(values)

    windows = []
    for count in WINDOWS:
        amount = accumulated(target, target_end_month, count)
        totals = [
            accumulated(references, date(year, target_end_month.month, 1), count)
            for year in range(NORMAL_FIRST, NORMAL_LAST + 1)
        ]
        valid = [value for value in totals if value is not None]
        entry = {
            "months": count,
            "start_date": shift_month(target_end_month, 1 - count),
            "reference_samples": len(valid),
        }
        if amount is None or len(valid) != len(totals):
            windows.append({**entry, "status": "unavailable"})
            continue
        center = median(valid)
        # Midrank makes ties explicit without assigning a drought severity category.
        below = sum(value < amount for value in valid)
        tied = sum(value == amount for value in valid)
        windows.append(
            {
                **entry,
                "status": "available",
                "precipitation_mm": round(amount, 2),
                "reference_median_mm": round(center, 2),
                "median_difference_mm": round(amount - center, 2),
                "percentile": round(100 * (below + tied / 2) / len(valid), 1),
            }
        )
    any_available = any(entry["status"] == "available" for entry in windows)
    return {
        **source,
        "status": "available" if any_available else "unavailable",
        "reason": None if any_available else "Complete recent and 30-year rainfall coverage is required",
        "recent_provenance": metadata,
        "reference_provenance": ref_meta,
        "windows": windows,
    }


def summarize_weather(daily, dates):
    if not isinstance(daily, dict):
        return None

    times = daily.get("time", [])
    rain = daily.get("precipitation_sum", [])
    et0 = daily.get("et0_fao_evapotranspiration", [])

    if not all(isinstance(x, list) for x in (times, rain, et0)):
        return None

    if not times or not len(times) == len(rain) == len(et0):
        return None

    if not all(isinstance(day, str) for day in times):
        return None

    if len(set(times)) != len(times):
        return None

    requested = [day.isoformat() for day in dates]

    if not requested or len(set(requested)) != len(requested):
        return None

    lookup = dict(zip(times, zip(rain, et0)))
    values = [lookup.get(day) for day in requested]

    def valid(value):
        return isinstance(value, Real) and not isinstance(value, bool) and isfinite(value) and value >= 0

    if any(pair is None or not all(valid(v) for v in pair) for pair in values):
        return None

    rainfall = sum(pair[0] for pair in values)
    reference_et = sum(pair[1] for pair in values)

    return {
        "rain_mm": round(rainfall, 2),
        "et0_mm": round(reference_et, 2),
        "rain_minus_et0_mm": round(rainfall - reference_et, 2),
        "days": len(values),
    }


def temperature_context(daily, dates):
    times = daily.get("time", [])
    lows, highs = daily.get("temperature_2m_min"), daily.get("temperature_2m_max")
    if not isinstance(lows, list) or not isinstance(highs, list) or not len(times) == len(lows) == len(highs):
        return None
    lookup = dict(zip(times, zip(lows, highs)))
    pairs = [lookup.get(day.isoformat()) for day in dates]
    if any(
        pair is None
        or any(type(value) not in (int, float) or not isfinite(value) for value in pair)
        or not -90 <= pair[0] <= pair[1] <= 65
        for pair in pairs
    ):
        return None
    return {
        "mean_daily_min_c": round(sum(low for low, _ in pairs) / len(pairs), 2),
        "mean_daily_max_c": round(sum(high for _, high in pairs) / len(pairs), 2),
        "highest_daily_max_c": max(high for _, high in pairs),
    }


def trailing_windows(daily, end):
    windows = []
    for days in (7, 30):
        start = end - timedelta(days=days - 1)
        totals = summarize_weather(daily, [start + timedelta(days=i) for i in range(days)])
        windows.append(
            {
                "status": "available" if totals else "unavailable",
                "start": start,
                "end": end,
                "window_days": days,
                **(totals or {"reason": "One or more days is missing or invalid"}),
            }
        )
    return windows


def compare_weather(data):
    dates = [data.start_date + timedelta(days=i) for i in range((data.end_date - data.start_date).days + 1)]
    try:
        earlier = [item.replace(year=item.year - data.start_date.year + data.baseline_year) for item in dates]
    except ValueError:
        return {
            "status": "unavailable",
            "reason": "Select matched calendar periods without leap-day mismatch",
        }
    if (earlier[-1] - earlier[0]).days != len(dates) - 1:
        return {
            "status": "unavailable",
            "reason": "The matched comparison periods have different calendar day coverage",
        }
    requested = weather(WeatherRequest(**data.model_dump(exclude={"baseline_year"})), climate_archive=True)
    reference = weather(
        WeatherRequest(
            latitude=data.latitude, longitude=data.longitude, start_date=earlier[0], end_date=earlier[-1]
        ),
        climate_archive=True,
    )
    current_daily = requested["data"]["daily"]
    earlier_daily = reference["data"]["daily"]
    current = summarize_weather(current_daily, dates)
    historical = summarize_weather(earlier_daily, earlier)
    if not current or not historical:
        return {
            "status": "unavailable",
            "reason": "One or more daily precipitation or reference ET values is missing",
        }
    difference = round(current["rain_mm"] - historical["rain_mm"], 2)
    return {
        "status": "available",
        "source": "Open-Meteo / ECMWF ERA5 reanalysis",
        "source_url": "https://open-meteo.com/en/docs/historical-weather-api",
        "kind": "matched calendar period comparison",
        "calendar_timezone": "UTC",
        "model": "ERA5",
        "nominal_grid_degrees": 0.25,
        "current_period": {
            "start": dates[0],
            "end": dates[-1],
            **current,
            "temperature": temperature_context(current_daily, dates),
            "retrieved_at": requested.get("retrieved_at"),
            "cache_hit": requested.get("cache_hit"),
        },
        "comparison_period": {
            "start": earlier[0],
            "end": earlier[-1],
            **historical,
            "temperature": temperature_context(earlier_daily, earlier),
            "retrieved_at": reference.get("retrieved_at"),
            "cache_hit": reference.get("cache_hit"),
        },
        "trailing_windows": trailing_windows(current_daily, dates[-1]),
        "rainfall_difference_mm": difference,
        "rainfall_shortfall_mm": max(0, -difference),
        "limitations": "One comparison year, not a climatological normal or drought classification. Reference ET does not include actual crop water demand, irrigation or soil storage.",
    }

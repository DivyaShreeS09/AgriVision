"""Compare a public GHCN-Daily station to ERA5 and backtest station baselines."""

import argparse
import json
from calendar import monthrange
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from hashlib import sha256
from math import isfinite
from pathlib import Path
from statistics import mean, median
from urllib.parse import urlencode

from climate import monthly_precipitation, shift_month
from providers import era5_daily, era5_precipitation, fetch_json, require_open_meteo_access


def read_ghcn(raw, station):
    records = {key: {} for key in ("PRCP", "TMAX", "TMIN")}
    seen = set()
    for line in raw.decode("ascii").splitlines():
        if line[:11] != station or len(line) != 269:
            raise ValueError("Expected a complete fixed-width record for the requested station")
        key = line[17:21]
        if key not in records:
            continue
        year, month = int(line[11:15]), int(line[15:17])
        identity = year, month, key
        if identity in seen:
            raise ValueError("Duplicate station month and element")
        seen.add(identity)
        for index in range(monthrange(year, month)[1]):
            offset = 21 + 8 * index
            value = int(line[offset : offset + 5])
            measurement, quality, source = line[offset + 5 : offset + 8]
            if value == -9999 or quality != " " or source == " ":
                continue
            if key == "PRCP" and (value < 0 or measurement not in " BDFGT"):
                continue
            records[key][date(year, month, index + 1)] = value / 10
    return records


def station_months(daily):
    counts = defaultdict(list)
    for day, value in daily.items():
        counts[day.replace(day=1)].append(value)
    return {
        month: sum(values)
        for month, values in counts.items()
        if len(values) == monthrange(month.year, month.month)[1]
    }


def metrics(errors):
    return {
        "n": len(errors),
        **(
            {
                "bias": round(mean(errors), 3),
                "mae": round(mean(abs(value) for value in errors), 3),
                "rmse": round(mean(value**2 for value in errors) ** 0.5, 3),
            }
            if errors
            else {}
        ),
    }


def paired_errors(reference, estimates, start, end):
    return metrics(
        [
            estimates[day] - reference[day]
            for day in sorted(reference.keys() & estimates.keys())
            if start <= day <= end and estimates[day] is not None
        ]
    )


def holdout(observed, train_start, test_start, test_end, lags):
    training = defaultdict(list)
    for day, value in observed.items():
        if train_start <= day < test_start:
            training[day.month].append(value)
    normals = {month: median(values) for month, values in training.items() if len(values) >= 5}
    errors = defaultdict(list)
    dates = []
    for day in sorted(observed):
        if not test_start <= day <= test_end or day.month not in normals:
            continue
        earlier = [lag(day) for lag in lags.values()]
        if any(previous not in observed or previous >= day for previous in earlier):
            continue
        dates.append(day.isoformat())
        for name, value in zip(
            ["seasonal_median", *lags], [normals[day.month], *(observed[d] for d in earlier)]
        ):
            errors[name].append(value - observed[day])
    return {
        "training_counts": {month: len(values) for month, values in training.items()},
        "first_scored": dates[0] if dates else None,
        "last_scored": dates[-1] if dates else None,
        "methods": {name: metrics(errors[name]) for name in ["seasonal_median", *lags]},
    }


def validate(raw, station, lat, lon):
    observations = read_ghcn(raw, station)
    station_rain = station_months(observations["PRCP"])
    rain_start, rain_end = date(1950, 1, 1), date(1969, 12, 31)
    temp_start, temp_end = date(2020, 1, 1), date(2024, 12, 31)
    rain, rain_source = era5_precipitation(lat, lon, rain_start, rain_end)
    temperatures, temp_source = era5_daily(
        lat, lon, temp_start, temp_end, {"temperature_2m_max": "°C", "temperature_2m_min": "°C"}
    )
    expected = [(temp_start + timedelta(days=i)).isoformat() for i in range((temp_end - temp_start).days + 1)]
    if temperatures["time"] != expected:
        raise ValueError("Temperature archive dates do not match the requested interval")
    report = {
        "station": station,
        "latitude": lat,
        "longitude": lon,
        "station_sha256": sha256(raw).hexdigest(),
        "era5_rainfall": paired_errors(
            station_rain, monthly_precipitation(rain, rain_start, rain_end), rain_start, rain_end
        ),
        "era5_provenance": {"monthly_rainfall": rain_source, "daily_temperature": temp_source},
        "rainfall_holdout": holdout(
            station_rain,
            rain_start,
            date(1960, 1, 1),
            rain_end,
            {"prior_month": lambda d: shift_month(d, -1), "prior_year": lambda d: shift_month(d, -12)},
        ),
    }
    for variable, key in (("temperature_2m_max", "TMAX"), ("temperature_2m_min", "TMIN")):
        estimates = dict(zip(map(date.fromisoformat, expected), temperatures[variable]))
        report["era5_" + key] = paired_errors(observations[key], estimates, temp_start, temp_end)
        report[key + "_holdout"] = holdout(
            observations[key],
            date(2010, 1, 1),
            temp_start,
            temp_end,
            {"prior_day": lambda d: d - timedelta(days=1), "prior_week": lambda d: d - timedelta(days=7)},
        )
    return report


def utc_extrema(payload, start, end, variable):
    hourly = payload.get("hourly", {})
    expected = [
        f"{(start + timedelta(days=i)).isoformat()}T{hour:02}:00"
        for i in range((end - start).days + 1)
        for hour in range(24)
    ]
    values = hourly.get(variable, [])
    if (
        payload.get("utc_offset_seconds") != 0
        or payload.get("hourly_units", {}).get(variable) != "°C"
        or hourly.get("time") != expected
        or len(values) != len(expected)
    ):
        raise ValueError("Forecast archive time axis or temperature units do not match")
    extrema = {"TMAX": {}, "TMIN": {}}
    for i in range(0, len(values), 24):
        day = values[i : i + 24]
        if all(type(value) in (float, int) and isfinite(value) for value in day):
            day_key = date.fromisoformat(expected[i][:10])
            extrema["TMAX"][day_key] = max(day)
            extrema["TMIN"][day_key] = min(day)
    return extrema


def forecast_holdout(observed, estimates, start, end, lead):
    training = defaultdict(list)
    for day, value in observed.items():
        if date(start.year - 10, 1, 1) <= day < start:
            training[day.month].append(value)
    month_medians = {month: median(values) for month, values in training.items() if len(values) >= 5}
    errors = {"archive_forecast": [], "seasonal_median": [], "lagged_station": []}
    paired_dates = []
    for day in sorted(observed.keys() & estimates.keys()):
        # Use a full observed day with an extra reporting buffer before the earliest archive lead.
        persistence_day = day - timedelta(days=lead + 2)
        if not start <= day <= end or day.month not in month_medians or persistence_day not in observed:
            continue
        paired_dates.append(day)
        errors["archive_forecast"].append(estimates[day] - observed[day])
        errors["seasonal_median"].append(month_medians[day.month] - observed[day])
        errors["lagged_station"].append(observed[persistence_day] - observed[day])
    coverage = len({day.month for day in paired_dates})
    methods = {name: metrics(values) for name, values in errors.items()}
    meets_coverage = len(paired_dates) >= 60 and coverage >= 4
    # Compare unrounded errors. An equal score gives no evidence to prefer the candidate.
    supported = meets_coverage and all(
        mean(map(abs, errors["archive_forecast"])) < mean(map(abs, errors[baseline]))
        for baseline in ("seasonal_median", "lagged_station")
    )
    return {
        "paired_months": coverage,
        "first_scored": paired_dates[0].isoformat() if paired_dates else None,
        "last_scored": paired_dates[-1].isoformat() if paired_dates else None,
        "archive_run": "meets_comparison_gate" if supported else "withhold",
        "gate_reason": None
        if supported
        else "baseline_not_beaten"
        if meets_coverage
        else "insufficient_coverage",
        "methods": methods,
    }


def verify_operational(raw, station, lat, lon, year):
    if not 2022 <= year < datetime.now(UTC).year:
        raise ValueError("Use one completed GFS archive year from 2022 onward")
    require_open_meteo_access()
    observations = read_ghcn(raw, station)
    start, end = date(year, 1, 1), date(year, 12, 31)
    variables = {lead: f"temperature_2m_previous_day{lead}" for lead in (2, 3)}
    params = {
        "latitude": lat,
        "longitude": lon,
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
        "models": "gfs_global",
        "timezone": "UTC",
        "hourly": ",".join(variables.values()),
    }
    url = "https://previous-runs-api.open-meteo.com/v1/forecast?" + urlencode(params)
    payload, provenance = fetch_json(url, ttl=30 * 86400, attempts=1, provenance=True)
    report = {
        "station": station,
        "station_sha256": sha256(raw).hexdigest(),
        "archive_url": url,
        "archive_sha256": sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest(),
        "archive_provenance": provenance,
        "test_year": year,
        "results": {},
    }
    for lead, variable in variables.items():
        extrema = utc_extrema(payload, start, end, variable)
        report["results"][lead * 24] = {
            key: forecast_holdout(observations[key], values, start, end, lead)
            for key, values in extrema.items()
        }
    return report


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("archive", type=Path)
    cli.add_argument("station")
    cli.add_argument("latitude", type=float)
    cli.add_argument("longitude", type=float)
    cli.add_argument(
        "--forecast-year", type=int, help="Compare archived 48/72-hour GFS temperature forecasts"
    )
    args = cli.parse_args()
    inputs = args.archive.read_bytes(), args.station, args.latitude, args.longitude
    result = verify_operational(*inputs, args.forecast_year) if args.forecast_year else validate(*inputs)
    print(json.dumps(result, indent=2))

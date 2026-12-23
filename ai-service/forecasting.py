from datetime import UTC, timedelta

import numpy as np
from climate import summarize_weather
from providers import ProviderUnavailable, weather
from schemas import WeatherRequest


def trailing_balance(data, observations):
    if data.latitude is None or data.longitude is None:
        return None, "No weather coordinates were supplied."
    days = [o.acquired_at.astimezone(UTC).date() for o in observations]
    # Leave a seven-day publication buffer before the issue date.
    start = days[0] - timedelta(days=13)
    end = days[-1] - timedelta(days=7)
    if (end - start).days > 366:
        return None, "Weather-aware evaluation is limited to one year per request."
    try:
        daily = weather(
            WeatherRequest(latitude=data.latitude, longitude=data.longitude, start_date=start, end_date=end),
            climate_archive=True,
        )["data"]["daily"]
    except (ProviderUnavailable, ValueError, KeyError):
        return None, "Historical weather was unavailable. The satellite-only methods remain available."
    result = [summarize_weather(daily, [day - timedelta(days=i) for i in range(7, 14)]) for day in days]
    if any(item is None for item in result):
        return None, "Missing daily weather prevents matched rolling validation."
    return np.array([item["rain_minus_et0_mm"] for item in result]), ""


def forecast(data):
    observations = sorted(
        [o for o in data.observations if o.valid_coverage >= 0.5], key=lambda o: o.acquired_at
    )
    utc_dates = [o.acquired_at.astimezone(UTC).date() for o in observations]
    if len(observations) < 12 or len(set(utc_dates)) != len(observations):
        return {
            "status": "unavailable",
            "reason": "At least 12 comparable acquisitions with at least 50% valid coverage and one acquisition per UTC date are required",
        }
    if len({o.source for o in observations}) != 1:
        return {"status": "unavailable", "reason": "A comparable single-source series is required"}
    x = np.array(
        [(o.acquired_at - observations[0].acquired_at).total_seconds() / 86400 for o in observations]
    )
    y = np.array([o.ndvi for o in observations])
    if x[-1] < 60 or data.forecast_days > min(30, (x[-1] - x[0]) / 4):
        return {
            "status": "unavailable",
            "reason": "At least 60 days of history and a short forecast horizon are required",
        }
    if data.as_of is not None:
        days_since = (data.as_of - observations[-1].acquired_at.astimezone(UTC).date()).days
        if days_since < 0 or days_since >= data.forecast_days:
            return {
                "status": "unavailable",
                "reason": "The latest usable acquisition is too old for the requested forecast horizon. Process a newer scene.",
            }
    horizon = timedelta(days=data.forecast_days)
    by_date = {day: index for index, day in enumerate(utc_dates)}
    pairs = [
        (i, by_date[day + horizon]) for i, day in enumerate(utc_dates) if i >= 5 and day + horizon in by_date
    ]
    evaluation = pairs[len(pairs) // 2 :]
    # The test starts only after every outcome used for method selection could have been seen.
    selection = (
        [(anchor, target) for anchor, target in pairs[: len(pairs) // 2] if target <= evaluation[0][0]]
        if evaluation
        else []
    )
    if len(selection) < 3 or len(evaluation) < 3:
        return {
            "status": "unavailable",
            "reason": "Not enough matched satellite dates to validate the requested forecast horizon.",
            "validation": {
                "horizon_days": data.forecast_days,
                "selection_points": len(selection),
                "evaluation_points": len(evaluation),
            },
        }
    balances, weather_reason = trailing_balance(data, observations)
    candidates = {"last observation baseline": [], "linear trend": []}
    if balances is not None:
        candidates["weather-conditioned change"] = []

    def weather_predict(count, gap):
        # The predictor for an interval is known before the interval starts.
        exposure = balances[: count - 1] / 100
        rates = np.diff(y[:count]) / np.diff(x[:count])
        matrix = np.column_stack([np.ones(len(exposure)), exposure])
        coefficients = np.linalg.solve(matrix.T @ matrix + np.diag([0, 1.0]), matrix.T @ rates)
        return np.clip(y[count - 1] + gap * (coefficients @ [1, balances[count - 1] / 100]), -1, 1)

    for anchor, target in selection + evaluation:
        count = anchor + 1
        slope, intercept = np.polyfit(x[:count], y[:count], 1)
        candidates["linear trend"].append(abs(y[target] - np.clip(slope * x[target] + intercept, -1, 1)))
        candidates["last observation baseline"].append(abs(y[target] - y[anchor]))
        if balances is not None:
            candidates["weather-conditioned change"].append(
                abs(y[target] - weather_predict(count, x[target] - x[anchor]))
            )
    split = len(selection)
    method = min(candidates, key=lambda name: float(np.mean(candidates[name][:split])))
    metrics = {name: float(np.mean(errors[split:])) for name, errors in candidates.items()}
    validation = {
        "method": "fixed UTC-date horizon, expanding training, nonoverlapping selection and evaluation outcomes",
        "linear_mae": metrics["linear trend"],
        "persistence_mae": metrics["last observation baseline"],
        "horizon_days": data.forecast_days,
        "candidate_mae": metrics,
        "selection_points": split,
        "evaluation_points": len(evaluation),
    }
    if metrics[method] > metrics["last observation baseline"] + 1e-12:
        return {
            "status": "unavailable",
            "reason": "The selected trend performed worse than the last-observation baseline on the later holdout.",
            "validation": validation,
        }
    slope, intercept = np.polyfit(x, y, 1)
    day = data.forecast_days
    if method == "linear trend":
        value = np.clip(slope * (x[-1] + day) + intercept, -1, 1)
    elif method == "weather-conditioned change":
        value = weather_predict(len(y), day)
    else:
        value = y[-1]
    return {
        "status": "available",
        "kind": "modeled_estimate",
        "method": method,
        "forecast": [{"days_after_last_observation": day, "ndvi": float(value)}],
        "last_acquired_at": observations[-1].acquired_at.isoformat(),
        "weather_context": {
            "available": balances is not None,
            "source": "ERA5 P minus reference ET with a seven-day archive buffer"
            if balances is not None
            else None,
            "reason": weather_reason,
            "latest_7day_prior_balance_mm": float(balances[-1]) if balances is not None else None,
        },
        "validation": validation,
        "uncertainty": {
            "empirical_target_absolute_error_p90": float(np.quantile(candidates[method][split:], 0.9)),
            "limitations": "Held-out absolute error summarizes retrospective performance for this field and forecast horizon. It is not a calibrated prediction interval.",
        },
    }

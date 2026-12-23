import unittest
from datetime import date, timedelta

from validate_station_climate import forecast_holdout, holdout, read_ghcn, station_months, utc_extrema


class StationClimateTests(unittest.TestCase):
    def test_preserves_reported_zero_and_excludes_flagged_or_missing_rain(self):
        station = "IN020040900"
        values = ["    0  S", "   25G S", "    0P S", "   40 XS"] + ["-9999   "] * 27
        row = (station + "202001PRCP" + "".join(values)).encode("ascii")
        daily = read_ghcn(row, station)["PRCP"]
        self.assertEqual(daily, {date(2020, 1, 1): 0, date(2020, 1, 2): 2.5})
        self.assertEqual(station_months(daily), {})
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            read_ghcn(row + b"\n" + row, station)

    def test_fixed_training_ignores_later_outcomes_and_baselines_share_dates(self):
        series = {date(year, 1, 1): 10 for year in range(2010, 2015)}
        series.update({date(2015, 1, 1): 99, date(2016, 1, 1): 100, date(2017, 1, 1): 170})
        report = holdout(
            series,
            date(2010, 1, 1),
            date(2015, 1, 1),
            date(2016, 1, 1),
            {"prior_year": lambda day: day.replace(year=day.year - 1)},
        )
        self.assertEqual(report["first_scored"], "2015-01-01")
        self.assertEqual(report["last_scored"], "2016-01-01")
        self.assertEqual(report["methods"]["seasonal_median"]["mae"], 89.5)
        self.assertEqual(report["methods"]["prior_year"]["mae"], 45)

    def test_archive_requires_hourly_alignment_and_excludes_incomplete_days(self):
        day = date(2024, 1, 1)
        key = "temperature_2m_previous_day2"
        payload = {
            "utc_offset_seconds": 0,
            "hourly_units": {key: "°C"},
            "hourly": {"time": [f"2024-01-01T{hour:02}:00" for hour in range(24)], key: list(range(24))},
        }
        self.assertEqual(utc_extrema(payload, day, day, key)["TMAX"], {day: 23})
        payload["hourly"][key][0] = None
        self.assertEqual(utc_extrema(payload, day, day, key)["TMIN"], {})
        payload["hourly"]["time"][1] = payload["hourly"]["time"][0]
        with self.assertRaisesRegex(ValueError, "time axis"):
            utc_extrema(payload, day, day, key)

    def test_operational_gate_withholds_small_samples_and_baseline_ties(self):
        start = date(2024, 1, 1)
        observed = {start + timedelta(days=day): 22 for day in range(-400, 121)}
        one = {start: 22}
        self.assertEqual(
            forecast_holdout(observed, one, start, start, 2)["gate_reason"], "insufficient_coverage"
        )
        forecasts = {day: value for day, value in observed.items() if day >= start}
        report = forecast_holdout(observed, forecasts, start, start + timedelta(days=120), 2)
        self.assertEqual(report["archive_run"], "withhold")
        self.assertEqual(report["gate_reason"], "baseline_not_beaten")

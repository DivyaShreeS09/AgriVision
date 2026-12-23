import unittest
from datetime import date, timedelta
from unittest.mock import patch

from climate import compare_weather, rainfall_context, summarize_weather
from providers import ProviderUnavailable, era5_precipitation
from schemas import ClimateComparison, Coordinates


class ClimateQualityTests(unittest.TestCase):
    def setUp(self):
        self.days = [date(2025, 2, 10), date(2025, 2, 11)]
        self.daily = {
            "time": ["2025-02-10", "2025-02-11"],
            "precipitation_sum": [5.0, 2.0],
            "et0_fao_evapotranspiration": [4.0, 4.5],
        }

    def test_valid_water_balance(self):
        result = summarize_weather(self.daily, self.days)
        self.assertEqual(result["rain_mm"], 7)
        self.assertEqual(result["et0_mm"], 8.5)
        self.assertEqual(result["rain_minus_et0_mm"], -1.5)
        self.assertEqual(result["days"], 2)

    def test_missing_value(self):
        self.daily["precipitation_sum"][0] = None
        self.assertIsNone(summarize_weather(self.daily, self.days))

    def test_negative_precipitation(self):
        self.daily["precipitation_sum"][0] = -1
        self.assertIsNone(summarize_weather(self.daily, self.days))

    def test_nonfinite_measurement(self):
        self.daily["precipitation_sum"][0] = float("nan")
        self.assertIsNone(summarize_weather(self.daily, self.days))

    def test_infinite_measurement(self):
        self.daily["et0_fao_evapotranspiration"][0] = float("inf")
        self.assertIsNone(summarize_weather(self.daily, self.days))

    def test_inconsistent_lengths(self):
        self.daily["precipitation_sum"].pop()
        self.assertIsNone(summarize_weather(self.daily, self.days))

    def test_duplicate_provider_dates(self):
        self.daily["time"][1] = self.daily["time"][0]
        self.assertIsNone(summarize_weather(self.daily, self.days))

    def test_missing_requested_date(self):
        self.days.append(date(2025, 2, 12))
        self.assertIsNone(summarize_weather(self.daily, self.days))

    def test_empty_period(self):
        self.assertIsNone(summarize_weather(self.daily, []))

    def test_boolean_measurement(self):
        self.daily["precipitation_sum"][0] = True
        self.assertIsNone(summarize_weather(self.daily, self.days))

    def test_comparison_pins_one_model_and_retains_retrieval_evidence(self):
        current = {**self.daily, "temperature_2m_min": [20, 21], "temperature_2m_max": [29, 30]}
        older = {**current, "time": ["2015-02-10", "2015-02-11"], "temperature_2m_max": [22, None]}
        with patch(
            "climate.weather",
            side_effect=[
                {"data": {"daily": current}, "retrieved_at": "fixture-1", "cache_hit": False},
                {"data": {"daily": older}, "retrieved_at": "fixture-2", "cache_hit": True},
            ],
        ) as weather:
            result = compare_weather(
                ClimateComparison(
                    latitude=10,
                    longitude=78,
                    start_date=self.days[0],
                    end_date=self.days[1],
                    baseline_year=2015,
                )
            )
        self.assertEqual(result["model"], "ERA5")
        self.assertTrue(all(call.kwargs["climate_archive"] for call in weather.call_args_list))
        self.assertEqual(result["rainfall_difference_mm"], 0)
        self.assertEqual(result["current_period"]["temperature"]["highest_daily_max_c"], 30)
        self.assertIsNone(result["comparison_period"]["temperature"])
        self.assertEqual(result["current_period"]["retrieved_at"], "fixture-1")
        self.assertTrue(result["comparison_period"]["cache_hit"])

    def test_historical_rainfall_seasonality_ranking_and_archive_lag(self):
        def archive(lat, lon, start, end, *, reference=False):
            days = [start + timedelta(days=i) for i in range((end - start).days + 1)]
            return {
                "time": [day.isoformat() for day in days],
                "precipitation_sum": [float(day.month) if reference else 0.0 for day in days],
            }, {
                "cache_hit": reference,
                "retrieved_at": "fixture",
            }

        coords = Coordinates(latitude=10, longitude=78)
        with patch("climate.era5_precipitation", side_effect=archive) as fetch:
            result = rainfall_context(coords, date(2026, 12, 6))
        self.assertEqual(fetch.call_count, 2)
        self.assertEqual(fetch.call_args_list[0].args[2], date(1990, 8, 1))
        self.assertEqual(result["end_date"], date(2026, 10, 31))
        self.assertEqual([row["reference_samples"] for row in result["windows"]], [30, 30, 30])
        self.assertEqual([row["percentile"] for row in result["windows"]], [0, 0, 0])
        self.assertEqual(result["windows"][0]["reference_median_mm"], 310)
        self.assertEqual(result["windows"][2]["start_date"], date(2026, 5, 1))
        self.assertTrue(result["reference_provenance"]["cache_hit"])

    def test_missing_recent_days_withhold_only_affected_windows_and_ties_use_midrank(self):
        def archive(lat, lon, start, end, *, reference=False):
            days = [start + timedelta(days=i) for i in range((end - start).days + 1)]
            return {
                "time": [day.isoformat() for day in days],
                "precipitation_sum": [None if day == date(2026, 6, 1) else 0.0 for day in days],
            }, {}

        with patch("climate.era5_precipitation", side_effect=archive):
            result = rainfall_context(Coordinates(latitude=10, longitude=78), date(2026, 12, 7))
        self.assertEqual(result["end_date"], date(2026, 11, 30))
        self.assertEqual(
            [row["status"] for row in result["windows"]], ["available", "available", "unavailable"]
        )
        self.assertEqual(result["windows"][0]["percentile"], 50)

    def test_archive_checks_units_and_uses_only_requested_daily_variable(self):
        result = {
            "daily": {"time": ["2020-01-01"], "precipitation_sum": [1]},
            "daily_units": {"precipitation_sum": "inch"},
            "utc_offset_seconds": 0,
        }
        with (
            patch.dict("os.environ", {"OPEN_METEO_NONCOMMERCIAL": "true"}),
            patch("providers.fetch_json", return_value=(result, {})) as fetch,
        ):
            with self.assertRaisesRegex(ProviderUnavailable, "units"):
                era5_precipitation(10, 78, date(2020, 1, 1), date(2020, 1, 1))
            url = fetch.call_args.args[0]
            self.assertIn("models=era5", url)
            self.assertIn("daily=precipitation_sum", url)
            self.assertNotIn("hourly", url)


if __name__ == "__main__":
    unittest.main()

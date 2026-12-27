import json
import tempfile
import unittest
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import MagicMock, patch
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlparse

from providers import (
    SOIL_SPACING,
    ProviderUnavailable,
    era5_daily,
    fetch_json,
    parse_soil,
    soil,
    soil_coverage,
    weather,
)
from schemas import WeatherRequest


class ProviderFreshnessTests(unittest.TestCase):
    def test_soil_requests_take_turns_and_only_a_third_is_refused(self):
        clock = MagicMock()
        clock.monotonic.return_value = 1000.0
        place = MagicMock(longitude=78.1, latitude=9.9)
        queue = []

        def reach_provider(*_args, before_fetch, **_kwargs):
            before_fetch()
            raise ProviderUnavailable("stop after the queue")

        with (
            patch("providers.time", clock),
            patch("providers.soil_last", float("-inf")),
            patch("providers.fetch_json", side_effect=reach_provider),
        ):
            for _ in range(3):
                with self.assertRaises(ProviderUnavailable) as raised:
                    soil(place)
                queue.append(raised.exception.code)
        self.assertEqual([call.args[0] for call in clock.sleep.call_args_list], [0.0, SOIL_SPACING])
        self.assertEqual(queue[2], "provider_rate_limited")

    def test_soil_coverage_reads_one_map_square_and_keeps_missing_values_missing(self):
        from urllib.parse import unquote_plus

        import numpy as np
        import rasterio

        stored, asked = {}, []

        class Service:
            def __init__(self, host, timeout):
                self.host = host

            def request(self, _method, path, headers):
                query = unquote_plus(path)
                asked.append(query)
                name = query.split("COVERAGEID=")[1].split("&")[0]
                with rasterio.MemoryFile() as memory:
                    with memory.open(driver="GTiff", width=1, height=1, count=1, dtype="int16") as image:
                        image.write(np.array([[[stored.get(name, 0)]]], dtype="int16"))
                    self.body = memory.read()

            def getresponse(self):
                return MagicMock(status=200, read=lambda _limit: self.body)

            def close(self):
                pass

        with patch("providers.HTTPSConnection", Service):
            town = parse_soil(soil_coverage(77.02, 11.01))
            stored.update({"phh2o_0-5cm_mean": 70, "phh2o_0-5cm_Q0.05": 50, "clay_0-5cm_mean": 306})
            field = {row["property"]: row for row in parse_soil(soil_coverage(79.1, 12.6))}
        self.assertTrue(all(row[key] is None for row in town for key in ("mean", "Q0.05", "Q0.95")))
        self.assertEqual((field["phh2o"]["mean"], field["phh2o"]["Q0.05"]), (7.0, 5.0))
        self.assertEqual((field["clay"]["mean"], field["clay"]["unit"]), (30.6, "%"))
        self.assertEqual(len(asked), 30)
        self.assertRegex(asked[0], r"SUBSET=X\(\d+,\d+\)&SUBSET=Y\(\d+,\d+\)")

    def test_soil_uses_the_point_service_when_the_coverage_service_fails(self):
        refused = MagicMock()
        refused.return_value.request.side_effect = ConnectionRefusedError
        with patch("providers.HTTPSConnection", refused):
            self.assertIsNone(soil_coverage(79.1, 12.6))
        url = "https://rest.isric.org/example"
        with patch("providers._get_json", return_value={"from": "point"}) as point:
            waited = MagicMock()
            self.assertEqual(fetch_json(url, 0, first=lambda: None, before_fetch=waited), {"from": "point"})
            waited.assert_called_once()
            self.assertEqual(fetch_json(url, 0, first=lambda: {"from": "map"}, before_fetch=waited), {"from": "map"})
            waited.assert_called_once()
            point.assert_called_once()

    def test_historical_crop_archive_explicitly_checks_indian_time_and_units(self):
        from datetime import date

        day = date(2025, 1, 1)
        payload = {
            "daily": {"time": [day.isoformat()], "precipitation_sum": [2]},
            "daily_units": {"precipitation_sum": "mm"},
            "utc_offset_seconds": 19800,
        }
        with (
            patch.dict("os.environ", {"OPEN_METEO_NONCOMMERCIAL": "true"}),
            patch("providers.fetch_json", return_value=(payload, {})) as fetch,
        ):
            data, _ = era5_daily(10, 78, day, day, {"precipitation_sum": "mm"}, indian_calendar=True)
            self.assertEqual(data, payload["daily"])
            self.assertEqual(parse_qs(urlparse(fetch.call_args.args[0]).query)["timezone"], ["Asia/Kolkata"])
            payload["utc_offset_seconds"] = 0
            with self.assertRaises(ProviderUnavailable):
                era5_daily(10, 78, day, day, {"precipitation_sum": "mm"}, indian_calendar=True)

    def test_stale_fallback_preserves_time_and_expires(self):
        url = "https://rest.isric.org/example"
        response = MagicMock()
        response.url = url
        response.read.return_value = b'{"checked":true}'
        config = {"ttl": 10, "provenance": True, "stale_seconds": 20, "attempts": 1}
        with (
            tempfile.TemporaryDirectory() as directory,
            patch("providers.CACHE", Path(directory) / "test.sqlite"),
        ):
            with patch("providers.time.time", return_value=1000), patch("providers.OPENER.open") as opener:
                opener.return_value.__enter__.return_value = response
                _, fresh = fetch_json(url, **config)
            with (
                patch("providers.time.time", return_value=1020),
                patch("providers.OPENER.open", side_effect=TimeoutError),
            ):
                data, stale = fetch_json(url, **config)
                self.assertTrue(data["checked"])
                self.assertTrue(stale["cache_stale"])
                self.assertEqual(stale["retrieved_at"], fresh["retrieved_at"])
                self.assertEqual(stale["provider_issue"], "provider_timeout")
            with (
                patch("providers.time.time", return_value=1031),
                patch("providers.OPENER.open", side_effect=TimeoutError),
            ):
                with self.assertRaises(ProviderUnavailable) as failure:
                    fetch_json(url, **config)
                self.assertEqual(failure.exception.code, "provider_timeout")

    def test_access_and_rate_limit_errors_do_not_retry_or_expose_request_details(self):
        url = "https://api.data.gov.in/test?api-key=fixture"
        for status, code in ((403, "provider_access_denied"), (429, "provider_rate_limited")):
            with patch("providers.OPENER.open", side_effect=HTTPError(url, status, url, {}, None)) as opener:
                with self.assertRaises(ProviderUnavailable) as failure:
                    fetch_json(url, ttl=0)
                self.assertEqual(failure.exception.code, code)
                self.assertNotIn("api-key", str(failure.exception))
                opener.assert_called_once()

    def test_cache_preserves_original_retrieval_in_new_connection(self):
        url = "https://api.open-meteo.com/v1/forecast"
        response = MagicMock()
        response.url = url
        response.read.return_value = json.dumps({"data": "provider fixture"}).encode()
        with (
            tempfile.TemporaryDirectory() as directory,
            patch("providers.CACHE", Path(directory) / "test.sqlite"),
        ):
            with patch("providers.time.time", return_value=1000), patch("providers.OPENER.open") as opener:
                opener.return_value.__enter__.return_value = response
                first, fresh = fetch_json(url, provenance=True, cache_period="2026-12-04")
                self.assertFalse(fresh["cache_hit"])
            with patch("providers.time.time", return_value=1060), patch("providers.OPENER.open") as opener:
                second, cached = fetch_json(url, provenance=True, cache_period="2026-12-04")
                opener.assert_not_called()
            self.assertEqual(first, second)
            self.assertEqual(fresh["retrieved_at"], cached["retrieved_at"])
            self.assertEqual(cached["cache_age_seconds"], 60)
            self.assertTrue(cached["cache_hit"])

    def test_seven_days_begin_on_indian_date_even_on_previous_utc_day(self):
        payload = {
            "daily": {"time": [f"2026-12-{day:02}" for day in range(4, 11)]},
            "hourly": {"time": []},
            "utc_offset_seconds": 19800,
        }
        with (
            patch.dict("os.environ", {"OPEN_METEO_NONCOMMERCIAL": "true"}),
            patch("providers.datetime") as clock,
        ):
            clock.now.side_effect = lambda tz: datetime(2026, 12, 3, 18, 40, tzinfo=UTC).astimezone(tz)
            with patch("providers.fetch_json", return_value=(payload, {"retrieved_at": "fixture"})) as fetch:
                result = weather(WeatherRequest(latitude=9.91, longitude=78.11))
                self.assertEqual(result["calendar_timezone"], "Asia/Kolkata")
                self.assertEqual(fetch.call_args.kwargs["cache_period"], "2026-12-04")
                self.assertEqual(
                    parse_qs(urlparse(fetch.call_args.args[0]).query)["timezone"], ["Asia/Kolkata"]
                )
                payload["daily"]["time"][0] = "2026-12-03"
                with self.assertRaises(ProviderUnavailable):
                    weather(WeatherRequest(latitude=9.91, longitude=78.11))

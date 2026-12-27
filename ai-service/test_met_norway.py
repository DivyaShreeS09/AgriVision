import io
import json
import unittest
from datetime import UTC, datetime, timedelta
from email.message import Message
from unittest.mock import MagicMock, patch
from urllib.error import HTTPError

import met_norway
import providers
from providers import ProviderUnavailable, weather
from schemas import WeatherRequest

START = datetime(2026, 12, 27, 18, tzinfo=UTC)  # 23:30 in India, half an hour before the new day
NOW = datetime(2026, 12, 27, 19, 10, tzinfo=UTC)
UNITS = dict(met_norway.UNITS)


def answer(start=START, hours=60, rain=1.0):
    steps, at = [], start
    while at < start + timedelta(days=9):
        hourly = at < start + timedelta(hours=hours) or at.hour % 6
        details = {"air_temperature": 25.0, "relative_humidity": 80.0, "wind_speed": 5.0}
        data = {"instant": {"details": details}}
        if hourly:
            data["next_1_hours"] = {"details": {"precipitation_amount": rain}}
        else:
            data["next_6_hours"] = {
                "details": {
                    "precipitation_amount": 6 * rain,
                    "air_temperature_max": 31.0,
                    "air_temperature_min": 21.0,
                }
            }
        steps.append({"time": at.strftime("%Y-%m-%dT%H:%M:%SZ"), "data": data})
        at += timedelta(hours=1 if hourly else 6)
    return {"properties": {"meta": {"units": UNITS}, "timeseries": steps}}


class Clock:
    """Replaces the time module inside both providers."""

    def __init__(self, now):
        self.now = now.timestamp()

    def time(self):
        return self.now


class NormalizeTests(unittest.TestCase):
    def test_units_days_and_missing_values(self):
        data = met_norway.normalize(answer(), NOW)
        self.assertEqual(data["daily"]["time"][0], "2026-12-28")
        self.assertIsNone(data["first_day_from"])  # the first step began before midnight
        self.assertEqual(data["daily"]["precipitation_sum"], [24.0] * 7)
        self.assertEqual(data["hourly"]["wind_speed_10m"][0], 18.0)
        self.assertEqual(data["daily"]["et0_fao_evapotranspiration"], [None] * 7)
        self.assertNotIn("soil_moisture_0_to_1cm", data["hourly"])
        self.assertEqual(data["daily"]["temperature_2m_max"][0], 25.0)
        self.assertEqual(data["daily"]["temperature_2m_max"][5], 31.0)
        self.assertEqual(data["current"]["time"], "2026-12-28T00:30")
        # An hour's rain is reported when that hour ends, and six-hour rain is not shown as hourly rain.
        self.assertEqual(data["hourly"]["precipitation"][0], 1.0)
        self.assertIsNone(data["hourly"]["precipitation"][-1])

    def test_a_day_already_under_way_is_marked(self):
        now = datetime(2026, 12, 28, 9, 5, tzinfo=UTC)
        data = met_norway.normalize(answer(datetime(2026, 12, 28, 9, tzinfo=UTC)), now)
        self.assertEqual(data["first_day_from"], "2026-12-28T14:30")
        self.assertEqual(data["daily"]["precipitation_sum"][:2], [9.5, 24.0])

    def test_a_gap_leaves_the_day_missing(self):
        source = answer()
        del source["properties"]["timeseries"][30]
        self.assertEqual(met_norway.normalize(source, NOW)["daily"]["precipitation_sum"][:2], [24.0, None])

    def test_other_units_are_refused(self):
        source = answer()
        source["properties"]["meta"]["units"] = {**UNITS, "wind_speed": "knots"}
        with self.assertRaises(ValueError):
            met_norway.normalize(source, NOW)


class FallbackTests(unittest.TestCase):
    def setUp(self):
        self.clock = Clock(NOW)
        self.sent = []
        self.reply = lambda: (answer(), {"Last-Modified": "Sun, 27 Dec 2026 17:24:03 GMT"})
        met_norway._places.clear()
        frozen = MagicMock(wraps=datetime)
        frozen.now.side_effect = lambda tz: datetime.fromtimestamp(self.clock.now, tz)
        self.primary = MagicMock(side_effect=self.refuse)
        for item in (
            patch.dict(
                "os.environ",
                {"OPEN_METEO_NONCOMMERCIAL": "true", "MET_NORWAY_CONTACT": "https://site.example"},
            ),
            patch("providers.time", self.clock),
            patch("providers.datetime", frozen),
            patch("providers.forecast_paused_until", 0.0),
            patch("providers.fetch_json", self.primary),
            patch("met_norway.time", self.clock),
            patch("met_norway._paused_until", 0.0),
            patch.object(met_norway.OPENER, "open", self.open),
        ):
            item.start()
            self.addCleanup(item.stop)
        self.contacted = 0

    def refuse(self, *_args, before_fetch=None, **_kwargs):
        before_fetch()
        self.contacted += 1
        raise ProviderUnavailable("limited", "provider_rate_limited")

    def open(self, request, timeout):
        self.sent.append(request)
        reply = self.reply()
        if isinstance(reply, Exception):
            raise reply
        body, headers = reply
        message = Message()
        for key, value in headers.items():
            message[key] = value
        response = MagicMock(headers=message)
        response.__enter__.return_value = response
        response.read.return_value = json.dumps(body).encode()
        return response

    def ask(self):
        return weather(WeatherRequest(latitude=11.00461, longitude=79.48239))

    def error(self, code):
        return HTTPError("https://api.met.no", code, "", Message(), io.BytesIO())

    def test_only_rounded_coordinates_and_identification_are_sent(self):
        result = self.ask()
        self.assertTrue(result["backup"])
        self.assertEqual(result["primary_issue"], "provider_rate_limited")
        self.assertTrue(self.sent[0].full_url.endswith("/complete?lat=11.00&lon=79.48"))
        self.assertEqual(self.sent[0].get_header("User-agent"), "AgriVision/1.0 https://site.example")
        self.assertIsNone(self.sent[0].data)

    def test_answers_are_reused_then_revalidated(self):
        self.ask()
        self.clock.now += 3 * 3600 - 1
        self.assertTrue(self.ask()["cache_hit"])
        self.assertEqual(len(self.sent), 1)
        self.clock.now += 2
        self.reply = lambda: self.error(304)
        self.assertEqual(self.ask()["status"], "available")
        self.assertEqual(self.sent[1].get_header("If-modified-since"), "Sun, 27 Dec 2026 17:24:03 GMT")

    def test_primary_is_left_alone_during_the_pause_and_used_after_it(self):
        self.ask()
        self.clock.now += 899
        self.ask()
        self.assertEqual(self.contacted, 1)
        self.clock.now += 2
        self.primary.side_effect = None
        first = datetime.fromtimestamp(self.clock.now, met_norway.IST).date()
        payload = {
            "utc_offset_seconds": 19800,
            "hourly": {"time": []},
            "daily": {"time": [(first + timedelta(days=i)).isoformat() for i in range(7)]},
        }
        self.primary.return_value = (payload, {"retrieved_at": "fixture"})
        self.assertNotIn("backup", self.ask())

    def test_both_down_reports_the_failure_and_pauses_the_backup(self):
        self.reply = lambda: self.error(429)
        for _ in range(3):
            with self.assertRaises(ProviderUnavailable) as raised:
                self.ask()
            self.assertEqual(raised.exception.code, "provider_rate_limited")
        self.assertEqual((self.contacted, len(self.sent)), (1, 1))

    def test_without_identification_the_backup_is_off(self):
        with patch.dict("os.environ", {"MET_NORWAY_CONTACT": ""}):
            self.primary.side_effect = ProviderUnavailable("limited", "provider_rate_limited")
            with self.assertRaises(ProviderUnavailable):
                self.ask()
        self.assertEqual(self.sent, [])


if __name__ == "__main__":
    unittest.main()

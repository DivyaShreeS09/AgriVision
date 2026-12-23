"""Catalogue fixtures verify filtering, not physical radar measurements."""

import unittest
from unittest.mock import patch

from providers import ProviderUnavailable
from radar import discover_radar
from schemas import RadarSearch


class RadarTests(unittest.TestCase):
    def request(self, **updates):
        return RadarSearch(
            **dict(
                geometry={
                    "type": "Polygon",
                    "coordinates": [[[78, 10], [78.01, 10], [78.01, 10.01], [78, 10.01], [78, 10]]],
                },
                start_date="2025-02-01",
                end_date="2025-02-11",
                **updates,
            )
        )

    def test_catalogue_filters_duplicates_future_dates_and_non_intersections(self):
        request = self.request()
        feature = {
            "id": "fixture-rtc",
            "geometry": request.geometry.model_dump(),
            "properties": {"datetime": "2025-02-05T00:00:00Z", "sar:polarizations": ["VV", "VH"]},
            "assets": {"vv": {"href": "https://private.example.invalid/token"}},
        }
        outside = {**feature, "id": "outside", "geometry": {"type": "Point", "coordinates": [80, 12]}}
        future = {**feature, "id": "future", "properties": {"datetime": "2099-01-01T00:00:00Z"}}
        with patch(
            "radar.fetch_json",
            return_value=(
                {"features": [feature, feature, outside, future], "links": [{"rel": "next"}]},
                {"retrieved_at": "2025-02-12T00:00:00Z"},
            ),
        ):
            result = discover_radar(request)
        self.assertEqual(len(result["observations"]), 1)
        self.assertEqual(result["raster_status"], "open_grd_processing")
        self.assertTrue(result["truncated"])
        self.assertNotIn("private.example", str(result))
        self.assertEqual(result["retrieved_at"], "2025-02-12T00:00:00Z")

    def test_bad_provider_schema_is_not_an_empty_success(self):
        with patch("radar.fetch_json", return_value=({"features": None}, {})):
            with self.assertRaises(ProviderUnavailable):
                discover_radar(self.request())

    def test_future_and_overlong_searches_rejected(self):
        from pydantic import ValidationError

        geometry = self.request().geometry.model_dump()
        for start, end in [("2025-01-01", "2025-03-01"), ("2099-01-01", "2099-01-02")]:
            with self.assertRaises(ValidationError):
                RadarSearch(geometry=geometry, start_date=start, end_date=end)


if __name__ == "__main__":
    unittest.main()

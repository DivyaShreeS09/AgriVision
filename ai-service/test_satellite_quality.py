import unittest
from datetime import date, timedelta
from unittest.mock import patch

import numpy as np
from forecasting import forecast
from satellite import CATALOG, discover
from schemas import GrowthForecastRequest, SatelliteSearch, india_today
from science import indices, summarize


class SatelliteQualityTests(unittest.TestCase):
    def setUp(self):
        self.geometry = {
            "type": "Polygon",
            "coordinates": [[(78, 10), (78.01, 10), (78.01, 10.01), (78, 10.01), (78, 10)]],
        }
        self.query = SatelliteSearch(geometry=self.geometry, start_date="2025-02-01", end_date="2025-02-02")

    def item(self, name, day, geometry=None):
        return {
            "id": name,
            "properties": {"eo:cloud_cover": 10, "datetime": day},
            "geometry": geometry or self.geometry,
        }

    def test_search_accepts_today_in_india_but_not_tomorrow(self):
        today = india_today()
        SatelliteSearch(geometry=self.geometry, start_date=today, end_date=today)
        with self.assertRaises(ValueError):
            SatelliteSearch(geometry=self.geometry, start_date=today, end_date=today + timedelta(days=1))

    def test_catalog_pagination_deduplication_and_utc_filter(self):
        early = self.item("early", "2025-02-01T00:05:00Z")
        late = self.item("late", "2025-02-02T23:59:59.999Z")
        wrong = self.item("wrong", "2025-02-03T00:00:00Z")
        edge = self.item(
            "edge",
            "2025-02-01T01:00:00Z",
            {
                "type": "Polygon",
                "coordinates": [[(78.01, 10), (78.02, 10), (78.02, 10.01), (78.01, 10.01), (78.01, 10)]],
            },
        )
        with patch(
            "satellite.fetch_json",
            side_effect=[
                {"features": [early, edge, wrong], "links": [{"rel": "next", "href": "?page=2"}]},
                {"features": [early, late]},
            ],
        ) as fetch:
            rows, incomplete = discover(self.query)
        self.assertFalse(incomplete)
        self.assertEqual([row["id"] for row in rows], ["late", "early"])
        self.assertEqual(rows[0]["farm_footprint_overlap"], 1)
        self.assertEqual(fetch.call_count, 2)

    def test_untrusted_or_unfinished_pagination_is_bounded(self):
        page = {"features": [], "links": [{"rel": "next", "href": "https://example.invalid/search"}]}
        with patch("satellite.fetch_json", return_value=page) as fetch:
            self.assertEqual(discover(self.query), ([], True))
        self.assertEqual(fetch.call_count, 1)
        pages = [
            {"features": [], "links": [{"rel": "next", "href": CATALOG + f"/search?page={i}"}]}
            for i in (2, 3, 4)
        ]
        with patch("satellite.fetch_json", side_effect=pages) as fetch:
            self.assertEqual(discover(self.query), ([], True))
        self.assertEqual(fetch.call_count, 3)

    def test_index_coverage_depends_only_on_its_required_bands(self):
        result = indices(
            {
                "blue": [np.nan, 0.1],
                "green": [0.3, 0.3],
                "red": [0.2, 0.2],
                "nir": [0.6, 0.4],
                "swir16": [0.4, np.nan],
            }
        )
        np.testing.assert_allclose(result["NDVI"], [0.5, 1 / 3])
        self.assertEqual(np.isfinite(result["EVI"]).tolist(), [False, True])
        self.assertEqual(np.isfinite(result["NDMI"]).tolist(), [True, False])
        stats = summarize(result["NDVI"], np.array([True, True]))
        self.assertAlmostEqual(stats["stddev"], 1 / 12)
        self.assertLess(stats["p10"], stats["p90"])

    def test_stale_forecast_is_not_presented_as_current(self):
        from datetime import timedelta

        days = [date(2025, 1, 1) + timedelta(days=i * 7) for i in range(12)]
        request = GrowthForecastRequest(
            farm_id="test",
            observations=[
                {
                    "acquired_at": day.isoformat() + "T09:00:00Z",
                    "ndvi": 0.4,
                    "valid_coverage": 0.9,
                    "source": "sentinel-2",
                }
                for day in days
            ],
            as_of=date(2025, 7, 1),
        )
        self.assertIn("too old", forecast(request)["reason"])

    def test_rolling_windows_do_not_fill_missing_days(self):
        from datetime import timedelta

        from climate import trailing_windows

        end = date(2025, 3, 1)
        days = [end - timedelta(days=i) for i in range(30)]
        daily = {
            "time": [d.isoformat() for d in days],
            "precipitation_sum": [1] * 30,
            "et0_fao_evapotranspiration": [2] * 30,
        }
        self.assertEqual([row["rain_minus_et0_mm"] for row in trailing_windows(daily, end)], [-7, -30])
        daily["precipitation_sum"][20] = None
        self.assertEqual(
            [row["status"] for row in trailing_windows(daily, end)], ["available", "unavailable"]
        )

    def test_production_api_disallows_missing_or_short_internal_key(self):
        import os

        from fastapi.testclient import TestClient
        from main import app

        client = TestClient(app)
        for key in ("", "short"):
            with patch.dict(os.environ, {"AGRIVISION_ENV": "production", "INTELLIGENCE_API_KEY": key}):
                self.assertEqual(client.get("/health").status_code, 503)
                self.assertEqual(
                    client.get("/yield-domain", headers={"X-Intelligence-Key": key}).status_code, 403
                )

import os
import unittest
from datetime import UTC, datetime, timedelta, timezone
from unittest.mock import patch

import numpy as np
from fastapi.testclient import TestClient
from forecasting import forecast
from main import app
from providers import ProviderUnavailable, parse_soil, validate_weather, weather
from schemas import GrowthForecastRequest
from science import clear_pixels, indices, reflectance, summarize


class ScienceTests(unittest.TestCase):
    def test_six_index_formulas(self):
        bands = {
            k: np.array([v]) for k, v in dict(blue=0.1, green=0.2, red=0.15, nir=0.5, swir16=0.3).items()
        }
        values = indices(bands)
        expected = dict(
            NDVI=0.35 / 0.65,
            NDWI=-0.3 / 0.7,
            NDMI=0.2 / 0.8,
            NDBI=-0.2 / 0.8,
            EVI=2.5 * 0.35 / (0.5 + 0.9 - 0.75 + 1),
            SAVI=1.5 * 0.35 / 1.15,
        )
        for name, value in expected.items():
            self.assertAlmostEqual(values[name][0], value)

    def test_reflectance_and_nodata(self):
        actual = reflectance([0, 10000, 16000, 60000], 0.0000275, -0.2, 0)
        np.testing.assert_allclose(actual, [np.nan, 0.075, 0.24, np.nan], equal_nan=True)

    def test_sensor_cloud_and_shadow_masks(self):
        np.testing.assert_array_equal(
            clear_pixels([0, 3, 4, 5, 6, 8, 9, 10, 11], "sentinel-2"), [0, 0, 1, 1, 1, 0, 0, 0, 0]
        )
        np.testing.assert_array_equal(
            clear_pixels([0, 1, 2, 4, 8, 16, 32, 128], "landsat"), [1, 0, 0, 0, 0, 0, 0, 1]
        )

    def test_missing_bands_and_grid_mismatch(self):
        with self.assertRaises(ValueError):
            indices({"red": [0.1]})
        with self.assertRaises(ValueError):
            indices(dict(red=[0.1], blue=[0.1], green=[0.1], nir=[0.1, 0.2], swir16=[0.1]))

    def test_zonal_quality_excludes_invalid_and_outside_pixels(self):
        result = summarize(np.array([0.2, np.nan, 0.8]), np.array([True, True, False]))
        self.assertEqual(result["valid_pixels"], 1)
        self.assertEqual(result["valid_coverage"], 0.5)
        self.assertAlmostEqual(result["mean"], 0.2)

    def test_weather_alignment(self):
        validate_weather(
            {
                "daily": {"time": ["2025-01-01"], "rain": [None]},
                "hourly": {"time": ["2025-01-01T00:00"], "rain": [1.2]},
            }
        )
        with self.assertRaises(ProviderUnavailable):
            validate_weather({"daily": {"time": [], "rain": [1.2]}, "hourly": {"time": []}})

    def test_forecast_asks_for_named_indian_dates(self):
        asked = []

        def fake(url, *args, **kwargs):
            asked.append(url)
            raise ProviderUnavailable("stop")

        with (
            patch.dict(os.environ, {"OPEN_METEO_NONCOMMERCIAL": "true"}),
            patch("providers.fetch_json", fake),
            self.assertRaises(ProviderUnavailable),
        ):
            weather(type("Q", (), {"latitude": 10, "longitude": 78, "start_date": None, "end_date": None}))
        today = datetime.now(timezone(timedelta(hours=5, minutes=30))).date()
        self.assertIn(f"start_date={today}&end_date={today + timedelta(days=6)}", asked[0])

    def test_historical_weather_reports_balance_only_with_complete_dates(self):
        daily = {
            "time": ["2025-01-01", "2025-01-02"],
            "precipitation_sum": [3, 2],
            "et0_fao_evapotranspiration": [4, 5],
        }
        with (
            patch.dict(os.environ, {"INTELLIGENCE_API_KEY": "a" * 32}),
            patch("main.weather", return_value={"status": "available", "data": {"daily": daily}}),
        ):
            client = TestClient(app, headers={"X-Intelligence-Key": "a" * 32})
            payload = dict(latitude=10, longitude=78, start_date="2025-01-01", end_date="2025-01-02")
            response = client.post("/weather", json=payload)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["requested_water_balance"]["rain_minus_et0_mm"], -4)
            daily["precipitation_sum"][1] = None
            response = client.post("/weather", json=payload)
            self.assertEqual(response.json()["requested_water_balance"]["status"], "unavailable")
            self.assertNotIn("rain_minus_et0_mm", response.json()["requested_water_balance"])

    def test_soil_units_and_uncertainty(self):
        data = {
            "properties": {
                "layers": [
                    {
                        "name": "phh2o",
                        "unit_measure": {"d_factor": 10, "target_units": "pH"},
                        "depths": [{"label": "0-5cm", "values": {"mean": 67, "Q0.05": 54, "Q0.95": 80}}],
                    }
                ]
            }
        }
        result = parse_soil(data)[0]
        self.assertEqual((result["mean"], result["Q0.05"], result["Q0.95"]), (6.7, 5.4, 8.0))

    def test_forecast_requires_history_and_is_reproducible(self):
        request = GrowthForecastRequest(farm_id="fixture", observations=[])
        self.assertEqual(forecast(request)["status"], "unavailable")
        start = datetime(2024, 1, 1, tzinfo=UTC)
        request = GrowthForecastRequest(
            farm_id="fixture",
            observations=[
                dict(
                    acquired_at=start + timedelta(days=i * 7),
                    ndvi=0.2 + i * 0.02,
                    valid_coverage=0.9,
                    source="one sensor",
                )
                for i in range(14)
            ],
        )
        result = forecast(request)
        self.assertEqual(result, forecast(request))
        self.assertEqual(result["method"], "linear trend")
        self.assertLess(result["validation"]["linear_mae"], result["validation"]["persistence_mae"])
        self.assertEqual([row["days_after_last_observation"] for row in result["forecast"]], [7])
        self.assertEqual(result["validation"]["horizon_days"], 7)
        unsupported = forecast(request.model_copy(update={"forecast_days": 5}))
        self.assertEqual(unsupported["status"], "unavailable")
        self.assertEqual(unsupported["validation"]["evaluation_points"], 0)

    def test_forecast_rejects_multiple_acquisitions_on_one_utc_date(self):
        start = datetime(2024, 1, 1, tzinfo=UTC)
        observations = [
            dict(acquired_at=start + timedelta(days=i * 7), ndvi=0.3, valid_coverage=0.9, source="one sensor")
            for i in range(12)
        ]
        observations[-1]["acquired_at"] = observations[-2]["acquired_at"] + timedelta(hours=2)
        result = forecast(GrowthForecastRequest(farm_id="fixture", observations=observations))
        self.assertEqual(result["status"], "unavailable")
        self.assertIn("one acquisition per UTC date", result["reason"])

    def test_forecast_withholds_when_selected_trend_loses_later_holdout(self):
        start = datetime(2024, 1, 1, tzinfo=UTC)
        observations = [
            dict(
                acquired_at=start + timedelta(days=i * 7),
                ndvi=0.15 + 0.05 * min(i, 8),
                valid_coverage=0.9,
                source="one sensor",
            )
            for i in range(12)
        ]
        result = forecast(GrowthForecastRequest(farm_id="fixture", observations=observations))
        self.assertEqual(result["status"], "unavailable")
        self.assertGreater(result["validation"]["linear_mae"], result["validation"]["persistence_mae"])

    def test_internal_auth_missing_provider_and_yield_validation(self):
        with patch.dict(
            os.environ,
            {
                "INTELLIGENCE_API_KEY": "test-internal-key",
                "DATA_GOV_IN_API_KEY": "",
                "COMMODITY_PROVIDER": "official",
                "YIELD_MODEL_PATH": "missing-test-artifact.json",
            },
        ):
            client = TestClient(app)
            headers = {"X-Intelligence-Key": "test-internal-key"}
            self.assertEqual(client.get("/commodity").status_code, 403)
            self.assertEqual(client.get("/commodity", headers=headers).status_code, 503)
            self.assertEqual(client.post("/predict-yield", headers=headers, json={}).status_code, 422)
            payload = dict(
                crop_type="Rice",
                region="Tamil Nadu",
                season="Kharif",
                year=2025,
                rainfall_mm=500,
                temperature_c=25,
                area_hectares=2,
            )
            self.assertEqual(
                client.post("/predict-yield", headers=headers, json=payload).json()["status"], "unavailable"
            )

    def test_raster_processing_aligns_resolutions_and_clips_polygon(self):
        import tempfile
        from datetime import date
        from pathlib import Path

        import rasterio
        from pyproj import Transformer
        from rasterio.transform import from_origin
        from satellite import process
        from schemas import Polygon, SatelliteProcess

        x, y = Transformer.from_crs(4326, 32644, always_xy=True).transform(78.11, 9.91)
        inverse = Transformer.from_crs(32644, 4326, always_xy=True)
        vertices = [inverse.transform(x + dx, y + dy) for dx, dy in [(0, 0), (200, 0), (0, 200), (0, 0)]]
        geometry = Polygon(coordinates=[vertices])
        query = SatelliteProcess(
            geometry=geometry,
            item_id="fixture",
            start_date=date(2025, 2, 1),
            end_date=date(2025, 2, 3),
            include_spatial=True,
        )
        with tempfile.TemporaryDirectory() as directory:
            assets = {}
            for name, value in dict(blue=1000, green=2000, red=1500, nir=5000, swir16=3000, scl=4).items():
                res = 20 if name in {"swir16", "scl"} else 10
                width = 240 // res
                values = np.full((width, width), value, dtype=np.uint16)
                if name == "scl":
                    values[:, :2] = 8
                path = Path(directory) / (name + ".tif")
                with rasterio.open(
                    path,
                    "w",
                    driver="GTiff",
                    height=width,
                    width=width,
                    count=1,
                    dtype="uint16",
                    crs="EPSG:32644",
                    transform=from_origin(x - 20, y + 220, res, res),
                    nodata=0,
                ) as dataset:
                    dataset.write(values, 1)
                assets[name] = {"href": str(path), "raster:bands": [{"scale": 0.0001, "offset": 0}]}
            item = {
                "id": "fixture",
                "properties": {"datetime": "2025-02-02T09:00:00Z", "eo:cloud_cover": 20},
                "assets": assets,
            }
            with (
                patch("satellite.search", return_value=[item]),
                patch("satellite.safe_asset", side_effect=lambda path: path),
            ):
                observed = process(query)
            self.assertEqual(observed["acquired_at"], "2025-02-02T09:00:00Z")
            self.assertEqual(observed["resolution_m"], 20)
            self.assertGreater(observed["valid_coverage"], 0)
            self.assertLess(observed["valid_coverage"], 1)
            self.assertLess(observed["indices"]["NDVI"]["valid_pixels"], 75)
            self.assertAlmostEqual(observed["indices"]["NDVI"]["mean"], 0.35 / 0.65)
            from base64 import b64decode

            from rasterio.io import MemoryFile

            spatial = observed["spatial"]
            self.assertEqual(spatial["display_crs"], "EPSG:3857")
            self.assertEqual(spatial["crs"], "EPSG:32644")
            self.assertEqual(len(spatial["affine"]), 6)
            left, bottom, right, top = spatial["bounds"]
            self.assertTrue(left <= 78.11 <= right and bottom <= 9.91 <= top)
            required = {"RGB", "NDVI", "NDMI", "NDWI", "NDBI", "EVI", "SAVI", "QUALITY"}
            self.assertTrue(required.issubset(spatial["layers"]))
            self.assertTrue(set(spatial["layers"]).issubset(required | {"NDVI_DEVIATION", "NDVI_ZONES"}))
            for encoded in spatial["layers"].values():
                with MemoryFile(b64decode(encoded)) as memory, memory.open() as layer:
                    self.assertEqual(
                        (layer.width, layer.height, layer.count), (spatial["width"], spatial["height"], 4)
                    )
                    self.assertIn(0, layer.read(4))
                    self.assertIn(255, layer.read(4))
            with rasterio.open(assets["red"]["href"], "r+") as red_band:
                red_band.write(np.zeros((red_band.height, red_band.width), dtype=np.uint16), 1)
            with (
                patch("satellite.search", return_value=[item]),
                patch("satellite.safe_asset", side_effect=lambda path: path),
            ):
                incomplete = process(query)
            self.assertEqual(incomplete["status"], "available")
            self.assertEqual(incomplete["indices"]["NDVI"]["valid_pixels"], 0)
            self.assertGreater(incomplete["indices"]["NDMI"]["valid_pixels"], 0)
            self.assertEqual(incomplete["coverage_detail"]["rgb_valid_coverage"], 0)

    def test_texture_requires_percent_and_closure(self):
        from soil_texture import classify_texture

        rows = [
            {"property": key, "mean": value, "unit": "%", "depth": "0-5cm"}
            for key, value in dict(sand=40, silt=40, clay=20).items()
        ]
        self.assertEqual(classify_texture(rows)["class"], "loam")
        self.assertEqual(classify_texture(rows[:2])["status"], "unavailable")
        rows[0]["mean"] = 8
        self.assertEqual(classify_texture(rows)["status"], "unavailable")

    def test_climate_total_requires_all_daily_values(self):
        from datetime import date

        from climate import summarize_weather

        daily = {
            "time": ["2025-01-01", "2025-01-02"],
            "precipitation_sum": [0, 10],
            "et0_fao_evapotranspiration": [3, 2],
        }
        days = [date(2025, 1, 1), date(2025, 1, 2)]
        self.assertEqual(
            summarize_weather(daily, days), {"rain_mm": 10, "et0_mm": 5, "rain_minus_et0_mm": 5, "days": 2}
        )
        daily["precipitation_sum"][0] = None
        self.assertIsNone(summarize_weather(daily, days))

    def test_weather_candidate_is_evaluated_on_later_observations(self):
        start = datetime(2025, 1, 1, tzinfo=UTC)
        request = GrowthForecastRequest(
            farm_id="fixture",
            observations=[
                dict(
                    acquired_at=start + timedelta(days=i * 7),
                    ndvi=0.2 + i * 0.02,
                    valid_coverage=0.9,
                    source="sentinel-2",
                )
                for i in range(18)
            ],
        )
        with patch("forecasting.trailing_balance", return_value=(np.linspace(-30, 20, 18), "")):
            result = forecast(request)
        self.assertTrue(result["weather_context"]["available"])
        self.assertEqual(result["validation"]["evaluation_points"], 6)
        self.assertIn("weather-conditioned change", result["validation"]["candidate_mae"])


if __name__ == "__main__":
    unittest.main()

"""satellite.py against the separate calculation in satellite_reference.py, on small rasters with known contents."""

import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.transform import from_origin
from satellite import process
from satellite_reference import calculate, usable
from schemas import Polygon, SatelliteProcess
from science import clear_pixels

EAST, NORTH = 500_400.0, 1_200_300.0
FULL = {
    "sentinel-2": dict(blue=10, green=10, red=10, nir=10, swir16=20, qa=20),
    "landsat": dict(blue=30, green=30, red=30, nir=30, swir16=30, qa=30, saturation=30),
}
ASSET = {
    "sentinel-2": dict(blue="blue", green="green", red="red", nir="nir", swir16="swir16", qa="scl"),
    "landsat": dict(
        blue="blue",
        green="green",
        red="red",
        nir="nir08",
        swir16="swir16",
        qa="qa_pixel",
        saturation="qa_radsat",
    ),
}
SCALE = {"sentinel-2": (0.0001, -0.1), "landsat": (0.0000275, -0.2)}
CLEAR = {"sentinel-2": 4, "landsat": 21824}
CLOUD = {"sentinel-2": 9, "landsat": 22280}
CROP = dict(blue=0.04, green=0.08, red=0.05, nir=0.42, swir16=0.21)


class ReferenceTests(unittest.TestCase):
    def compare(self, sensor, field, paint=None, cloud=None, tile=32644):
        """Runs both calculations on one field and returns the application's result."""
        back = Transformer.from_crs(32644, 4326, always_xy=True)
        ring = [back.transform(EAST + x, NORTH + y) for x, y in [*field, field[0]]]
        width = max(x for x, _ in field)
        east, north = Transformer.from_crs(32644, tile, always_xy=True).transform(EAST, NORTH)
        extent = 60 * (int(width // 60) + 5)
        with tempfile.TemporaryDirectory() as folder:
            assets, sources = {}, {}
            for name, step in FULL[sensor].items():
                side = extent // step
                x = (np.arange(side) + 0.5) * step - 120
                y = extent - 120 - (np.arange(side) + 0.5) * step
                x, y = np.meshgrid(x, y)
                if name == "qa":
                    raw = np.full(x.shape, CLEAR[sensor])
                    if cloud:
                        raw[cloud(x, y)] = CLOUD[sensor]
                    scaling = ()
                elif name == "saturation":
                    raw, scaling = np.zeros(x.shape), ()
                else:
                    value = np.full(x.shape, CROP[name])
                    if paint:
                        value = paint(name, value, x, y)
                    scaling = SCALE[sensor]
                    raw = np.rint((value - scaling[1]) / scaling[0])
                path = Path(folder) / f"{name}.tif"
                with rasterio.open(
                    path,
                    "w",
                    driver="GTiff",
                    height=side,
                    width=side,
                    count=1,
                    dtype="uint16",
                    crs=f"EPSG:{tile}",
                    transform=from_origin(east - 120, north + extent - 120, step, step),
                    nodata=None if name == "saturation" else 0,
                ) as target:
                    target.write(raw.astype("uint16"), 1)
                asset = {"href": str(path)}
                if scaling:
                    asset["raster:bands"] = [{"scale": scaling[0], "offset": scaling[1]}]
                assets[ASSET[sensor][name]] = asset
                sources[name] = (str(path), *scaling)
            item = {
                "id": "case",
                "properties": {"datetime": "2025-02-02T05:00:00Z", "eo:cloud_cover": 20},
                "assets": assets,
            }
            query = SatelliteProcess(
                geometry=Polygon(coordinates=[ring]),
                sensor=sensor,
                item_id="case",
                start_date=date(2025, 2, 1),
                end_date=date(2025, 2, 3),
            )
            with (
                patch("satellite.search", return_value=[item]),
                patch("satellite.safe_asset", side_effect=lambda path, token=None: path),
                patch("satellite.fetch_json", return_value={"token": "sig=test"}),
            ):
                ours = process(query)
            reference = calculate(ring, sensor, sources)
        self.assertEqual(ours["coverage_detail"]["field_pixels"], reference["field_pixels"])
        for name, expected in reference["indices"].items():
            for key, value in expected.items():
                if value is None:
                    self.assertIsNone(ours["indices"][name][key], f"{sensor} {name} {key}")
                else:
                    self.assertAlmostEqual(
                        ours["indices"][name][key], value, places=6, msg=f"{sensor} {name} {key}"
                    )
        return ours

    def each(self, field, **how):
        return [self.compare(sensor, field, **how) for sensor in FULL]

    square = [(7, 7), (367, 7), (367, 367), (7, 367)]

    def test_every_quality_value_gets_the_same_verdict(self):
        for sensor, values in {"sentinel-2": range(12), "landsat": range(65536)}.items():
            ours = clear_pixels(np.array(values), sensor)
            self.assertEqual(ours.tolist(), [usable(value, sensor) for value in values])

    def test_uniform_field(self):
        for result in self.each([(7, 7), (367, 27), (341, 353), (15, 322)]):
            self.assertAlmostEqual(result["indices"]["NDVI"]["mean"], 0.37 / 0.47, places=3)
            self.assertAlmostEqual(result["indices"]["NDVI"]["stddev"], 0, places=6)
            self.assertEqual(result["valid_coverage"], 1)

    def test_strongly_varied_field_with_every_band_changing(self):
        def paint(name, value, x, y):
            wave = 0.5 + 0.5 * np.sin(x / 41 + sum(map(ord, name))) * np.cos(y / 67)
            return np.clip(value * (0.2 + 1.7 * wave), 0.001, 0.9)

        for result in self.each([(7, 7), (367, 27), (301, 353), (180, 190), (15, 322)], paint=paint):
            self.assertGreater(result["indices"]["NDVI"]["stddev"], 0.02)

    def test_image_tile_in_the_neighbouring_map_zone(self):
        def paint(name, value, x, y):
            return np.clip(value * (0.4 + 0.004 * x) * (1.3 - 0.002 * y), 0.001, 0.9)

        for result in self.each([(7, 7), (367, 27), (341, 353), (15, 322)], paint=paint, tile=32643):
            self.assertEqual(result["crs"], "EPSG:32644")

    def test_very_small_field_is_flagged(self):
        for result in self.each([(7, 7), (47, 7), (47, 44), (7, 44)]):
            self.assertLess(result["coverage_detail"]["field_pixels"], 9)
            self.assertIn("small_farm_relative_to_resolution", result["quality_flags"])

    def test_fully_clouded_field_has_no_values(self):
        for result in self.each(self.square, cloud=lambda x, y: x > -999):
            self.assertEqual(result["status"], "unavailable")
            self.assertIsNone(result["indices"]["NDVI"]["mean"])

    def test_partly_clouded_field_uses_only_the_clear_part(self):
        def paint(name, value, x, y):
            return np.where(x < 180, value, 0.7)

        for result in self.each(self.square, paint=paint, cloud=lambda x, y: x > 150):
            self.assertTrue(0.3 < result["valid_coverage"] < 0.5)
            self.assertIn("low_valid_coverage", result["quality_flags"])
            self.assertAlmostEqual(result["indices"]["NDVI"]["mean"], 0.37 / 0.47, places=3)

    def test_one_clear_corner_is_counted_exactly(self):
        for result in self.each(self.square, cloud=lambda x, y: (x > 45) | (y > 45)):
            self.assertTrue(0 < result["indices"]["NDVI"]["valid_pixels"] < 9)
            self.assertLess(result["valid_coverage"], 0.1)

    def test_mixed_pixels_across_a_crop_and_water_edge(self):
        water = dict(blue=0.06, green=0.05, red=0.03, nir=0.02, swir16=0.01)

        def paint(name, value, x, y):
            return np.where(x + y / 3 < 200, value, water[name])

        for result in self.each(self.square, paint=paint):
            self.assertLess(result["indices"]["NDVI"]["min"], 0)
            self.assertGreater(result["indices"]["NDVI"]["max"], 0.7)

    def test_one_missing_band_removes_only_its_own_indices(self):
        def paint(name, value, x, y):
            return np.where(x < 100, 1.2, value) if name == "swir16" else value

        for result in self.each(self.square, paint=paint):
            valid = {name: row["valid_pixels"] for name, row in result["indices"].items()}
            self.assertEqual(valid["NDMI"], valid["NDBI"])
            self.assertLess(valid["NDMI"], valid["NDVI"])


if __name__ == "__main__":
    unittest.main()

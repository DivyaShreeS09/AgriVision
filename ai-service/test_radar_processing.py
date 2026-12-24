"""Generated RTC power fixtures test engineering, never field accuracy."""

import hashlib
import io
import json
import os
import tempfile
import unittest
from base64 import b64decode
from pathlib import Path
from unittest.mock import patch

import numpy as np
import rasterio
from PIL import Image
from providers import ProviderUnavailable
from radar import process_radar
from rasterio.transform import from_origin
from rasterio.warp import transform_bounds
from schemas import RadarProcess


class RadarProcessingTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.env = patch.dict(os.environ, {"AGRIVISION_RADAR_STAGING": str(self.root)})
        self.env.start()
        west, south, east, north = transform_bounds("EPSG:4326", "EPSG:32644", 78, 10, 78.002, 10.002)
        self.affine = from_origin(west - 40, north + 40, 20, 20)
        self.size = 18
        self.record = {
            "item_id": "fixture-rtc",
            "collection": "sentinel-1-rtc",
            "quantity": "gamma0",
            "units": "linear_power",
            "reuse_approved": True,
            "license": "Generated synthetic test fixture, not field evidence",
            "authorization_reference": "Test-generated input arrays",
            "source_url": "https://example.test/rtc",
            "controlled_fixture": True,
            "acquired_at": "2025-02-05T00:00:00Z",
            "assets": {},
        }
        for band, value in [("vv", 0.1), ("vh", 0.01)]:
            self.write_band(band, value)
        self.save()
        self.request = RadarProcess(
            item_id="fixture-rtc",
            geometry={
                "type": "Polygon",
                "coordinates": [[[78, 10], [78.002, 10], [78.002, 10.002], [78, 10.002], [78, 10]]],
            },
        )

    def tearDown(self):
        self.env.stop()
        self.temp.cleanup()

    def save(self):
        (self.root / "fixture-rtc.json").write_text(json.dumps(self.record), encoding="utf8")

    def write_band(self, band, value, affine=None):
        path = self.root / (band + ".tif")
        array = np.full((self.size, self.size), value, dtype="float32")
        array[5, 5] = -9999
        with rasterio.open(
            path,
            "w",
            driver="GTiff",
            count=1,
            height=self.size,
            width=self.size,
            dtype="float32",
            crs="EPSG:32644",
            transform=affine or self.affine,
            nodata=-9999,
        ) as dataset:
            dataset.write(array, 1)
        self.record["assets"][band] = {
            "file": path.name,
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        }

    def test_gamma_power_conversion_ratio_mask_projection_and_provenance(self):
        result = process_radar(self.request)
        for name, value in [("VV_DB", -10), ("VH_DB", -20), ("VV_VH_DB", 10)]:
            self.assertAlmostEqual(result["metrics"][name]["mean"], value, places=4)
        self.assertTrue(result["controlled_fixture"])
        self.assertEqual(result["quantity"], "gamma0")
        self.assertLess(result["valid_coverage"], 1)
        self.assertGreater(result["valid_coverage"], 0)
        self.assertEqual(result["spatial"]["display_crs"], "EPSG:3857")
        self.assertEqual(result["source_checksums"]["vv"], self.record["assets"]["vv"]["sha256"])
        image = Image.open(io.BytesIO(b64decode(result["spatial"]["layers"]["VV_DB"])))
        alpha = np.asarray(image)[..., 3]
        self.assertIn(0, alpha)
        self.assertIn(255, alpha)
        self.assertLessEqual(max(image.size), 192)
        self.assertEqual(result, {**result})

    def test_missing_and_unapproved_sources_are_blocked(self):
        for item, approved in [("missing", True), ("fixture-rtc", False)]:
            self.record["reuse_approved"] = approved
            self.save()
            with self.assertRaises(ProviderUnavailable):
                process_radar(self.request.model_copy(update={"item_id": item}))

    def test_checksum_grid_and_unit_mismatches_fail_closed(self):
        self.record["assets"]["vv"]["sha256"] = "0" * 64
        self.save()
        with self.assertRaisesRegex(ProviderUnavailable, "checksum"):
            process_radar(self.request)
        self.write_band("vv", 0.1)
        self.write_band("vh", 0.01, from_origin(0, 0, 20, 20))
        self.save()
        with self.assertRaisesRegex(ProviderUnavailable, "aligned"):
            process_radar(self.request)
        self.write_band("vh", 0.01)
        self.record["units"] = "decibels"
        self.save()
        with self.assertRaisesRegex(ProviderUnavailable, "linear-power"):
            process_radar(self.request)

    def test_partial_raster_and_empty_positive_mask_are_not_full_coverage(self):
        outside = RadarProcess(
            item_id="fixture-rtc",
            geometry={
                "type": "Polygon",
                "coordinates": [[[78, 10], [78.1, 10], [78.1, 10.1], [78, 10.1], [78, 10]]],
            },
        )
        with self.assertRaisesRegex(ProviderUnavailable, "entire registered field"):
            process_radar(outside)
        self.write_band("vv", 0)
        self.save()
        with self.assertRaisesRegex(ProviderUnavailable, "positive"):
            process_radar(self.request)

    def test_paths_and_raw_grd_are_not_accepted(self):
        self.record["assets"]["vv"]["file"] = "../vv.tif"
        self.save()
        with self.assertRaises(ProviderUnavailable):
            process_radar(self.request)
        self.record["collection"] = "sentinel-1-grd"
        self.save()
        with self.assertRaises(ProviderUnavailable):
            process_radar(self.request)

    def test_internal_endpoint_requires_key(self):
        from fastapi.testclient import TestClient
        from main import app

        with patch.dict(os.environ, {"INTELLIGENCE_API_KEY": "r" * 32, "AGRIVISION_ENV": "production"}):
            with TestClient(app) as client:
                self.assertEqual(
                    client.post("/radar/process", json=self.request.model_dump(mode="json")).status_code, 403
                )
                response = client.post(
                    "/radar/process",
                    json=self.request.model_dump(mode="json"),
                    headers={"X-Intelligence-Key": "r" * 32},
                )
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()["metrics"]["VV_DB"]["unit"], "dB")


if __name__ == "__main__":
    unittest.main()

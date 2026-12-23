import unittest
from base64 import b64decode

import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_origin
from spatial_products import spatial_products


class WithinFieldTests(unittest.TestCase):
    def product(self, ndvi):
        footprint = np.ones(ndvi.shape, dtype=bool)
        bands = {
            name: np.full(ndvi.shape, 0.2, dtype=np.float32)
            for name in ("red", "green", "blue", "nir", "swir16")
        }
        return spatial_products(
            bands,
            {"NDVI": ndvi},
            footprint,
            footprint,
            "EPSG:32644",
            from_origin(500000, 1100000, 20, 20),
            {},
        )

    def test_relative_groups_preserve_missing_pixels_counts_and_raster_area(self):
        result = self.product(
            np.array([[0.1, 0.2, 0.3], [0.4, 0.5, 0.6], [0.7, 0.8, np.nan]], dtype=np.float32)
        )
        stats = result["within_field"]
        self.assertEqual(stats["valid_pixels"], 8)
        self.assertEqual(sum(group["pixels"] for group in stats["groups"]), 8)
        self.assertAlmostEqual(sum(group["valid_raster_area_ha"] for group in stats["groups"]), 0.32)
        self.assertIn("not validated", stats["interpretation"])
        for name in ["NDVI_ZONES", "NDVI_DEVIATION"]:
            with MemoryFile(b64decode(result["layers"][name])) as image, image.open() as dataset:
                alpha = dataset.read(4)
                self.assertTrue(np.any(alpha == 0))
                self.assertTrue(np.any(alpha == 255))

    def test_constant_or_missing_field_does_not_invent_management_partitions(self):
        constant = self.product(np.full((3, 3), 0.4, dtype=np.float32))
        self.assertNotIn("NDVI_ZONES", constant["layers"])
        self.assertEqual(constant["within_field"]["status"], "insufficient_variability")
        missing = self.product(np.full((3, 3), np.nan, dtype=np.float32))
        self.assertNotIn("within_field", missing)
        self.assertNotIn("NDVI_ZONES", missing["layers"])


if __name__ == "__main__":
    unittest.main()

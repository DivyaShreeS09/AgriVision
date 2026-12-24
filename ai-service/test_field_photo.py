import base64
import unittest

from field_photo import MAX_BYTES, inspect_photo

PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nGNgAAKeKPP/DOIzlP6bi/P8BwAeGATGiFr/QgAAAABJRU5ErkJggg=="
)


class FieldPhotoTests(unittest.TestCase):
    def test_real_jpeg_encoding_is_accepted_and_incomplete_jpeg_is_rejected(self):
        import warnings

        import numpy as np
        from rasterio.errors import NotGeoreferencedWarning
        from rasterio.io import MemoryFile

        with warnings.catch_warnings():
            warnings.simplefilter("ignore", NotGeoreferencedWarning)
            with MemoryFile() as memory:
                with memory.open(driver="JPEG", width=2, height=2, count=3, dtype="uint8") as image:
                    image.write(np.zeros((3, 2, 2), dtype="uint8"))
                data = memory.read()
        self.assertEqual(inspect_photo(data, "image/jpeg")["media_type"], "image/jpeg")
        with self.assertRaises(ValueError):
            inspect_photo(data[:-2], "image/jpeg")

    def test_http_endpoint_requires_internal_authentication_and_rejects_invalid_bytes(self):
        import os
        from unittest.mock import patch

        from fastapi.testclient import TestClient
        from main import app

        key = "isolated-photo-fixture-key-" + ("x" * 32)
        payload = {"image_base64": base64.b64encode(PNG).decode(), "media_type": "image/png"}
        with patch.dict(os.environ, {"AGRIVISION_ENV": "production", "INTELLIGENCE_API_KEY": key}):
            with TestClient(app) as client:
                self.assertEqual(client.post("/field-photo/inspect", json=payload).status_code, 403)
                valid = client.post("/field-photo/inspect", json=payload, headers={"X-Intelligence-Key": key})
                self.assertEqual(valid.status_code, 200)
                self.assertEqual(valid.json()["width"], 2)
                self.assertEqual(
                    client.post(
                        "/field-photo/inspect",
                        json={**payload, "image_base64": "invalid"},
                        headers={"X-Intelligence-Key": key},
                    ).status_code,
                    422,
                )

    def test_decodes_real_fixture_pixels_and_preserves_input_checksum(self):
        import hashlib

        result = inspect_photo(PNG, "image/png")
        self.assertEqual((result["width"], result["height"]), (2, 2))
        self.assertEqual(result["sha256"], hashlib.sha256(PNG).hexdigest())
        self.assertIn("No disease diagnosis", result["limitations"])

    def test_rejects_wrong_mime_non_images_truncated_pixels_and_oversized_upload(self):
        for data, mime in [
            (PNG, "image/jpeg"),
            (b"<svg/>", "image/png"),
            (PNG[:45], "image/png"),
            (b"x" * (MAX_BYTES + 1), "image/png"),
        ]:
            with self.subTest(size=len(data), mime=mime), self.assertRaises(ValueError):
                inspect_photo(data, mime)


if __name__ == "__main__":
    unittest.main()

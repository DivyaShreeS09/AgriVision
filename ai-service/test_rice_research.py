import os
import unittest
from unittest.mock import patch

import numpy as np
from fastapi.testclient import TestClient
from main import app
from rice_research import SIDE, classify, duplicate_groups, fingerprints


class RiceResearchTests(unittest.TestCase):
    def test_identical_and_rotated_captures_stay_together(self):
        rng = np.random.default_rng(486)
        pixels = rng.integers(0, 256, (SIDE, SIDE, 3), dtype=np.uint8)
        groups, exact, near = duplicate_groups(
            [fingerprints(pixels), fingerprints(np.rot90(pixels)), fingerprints(pixels)],
            ["first", "transformed", "first"],
        )
        self.assertEqual(len(set(groups)), 1)
        self.assertEqual((exact, near), (1, 2))

    def test_abstains_on_quality_and_unsupported_scope_before_scoring(self):
        blank = np.full((SIDE, SIDE, 3), 255, dtype=np.uint8)
        self.assertEqual(classify(blank, {}, "maize")["reason"], "unsupported_crop")
        self.assertEqual(classify(blank, {})["reason"], "image_outside_benchmark")
        green = np.full((SIDE, SIDE, 3), [15, 160, 15], dtype=np.uint8)
        self.assertEqual(classify(green, {})["reason"], "image_outside_benchmark")

    def test_signed_endpoint_bounds_samples_and_disables_production(self):
        token = "a" * 32
        with patch.dict(
            os.environ,
            {"INTELLIGENCE_API_KEY": token, "AGRIVISION_ENV": "production", "RICE_RESEARCH_ENABLED": "true"},
        ):
            client = TestClient(app)
            self.assertEqual(client.get("/rice-research?index=0").status_code, 403)
            headers = {"X-Intelligence-Key": token}
            self.assertEqual(client.get("/rice-research?index=-1", headers=headers).status_code, 422)
            self.assertEqual(client.get("/rice-research?index=12", headers=headers).status_code, 422)
            self.assertEqual(
                client.get("/rice-research?index=0", headers=headers).json()["status"], "unavailable"
            )

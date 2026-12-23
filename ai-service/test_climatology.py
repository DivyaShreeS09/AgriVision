import json
import unittest
from pathlib import Path
from unittest.mock import patch

import providers
from schemas import Coordinates

MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]


def payload(temperature=27.0, rain=3.0, units="mm/day"):
    return {
        "header": {"range": "fixture"},
        "parameters": {"T2M": {"units": "C"}, "PRECTOTCORR": {"units": units}},
        "properties": {
            "parameter": {
                "T2M": {m: temperature for m in MONTHS} | {"ANN": 0},
                "PRECTOTCORR": {m: rain for m in MONTHS} | {"ANN": 0},
            }
        },
    }


class ClimatologyTests(unittest.TestCase):
    def run_with(self, body):
        def fetch(url, ttl, validate=None, **_):
            self.assertTrue(url.startswith("https://power.larc.nasa.gov/"))
            validate(body)
            return body, {"cache_hit": False}

        with patch.object(providers, "fetch_json", fetch):
            return providers.climatology(Coordinates(longitude=78.1, latitude=9.9))

    def test_twelve_months_without_the_annual_value(self):
        result = self.run_with(payload())
        self.assertEqual((result["mean_temperature_c"], result["rain_mm_per_day"]), ([27.0] * 12, [3.0] * 12))
        self.assertEqual(result["kind"], "modeled_climatology")

    def test_fill_values_and_changed_units_are_rejected(self):
        for body in (payload(temperature=-999), payload(rain=-999), payload(units="mm/month")):
            with self.assertRaises(providers.ProviderUnavailable):
                self.run_with(body)


class CropRequirementTests(unittest.TestCase):
    def test_ranges_are_ordered(self):
        data = json.loads(
            (Path(__file__).parent.parent / "backend/data/crop-requirements.json").read_text(encoding="utf-8")
        )
        self.assertEqual(len({c["key"] for c in data["crops"]}), len(data["crops"]))
        for crop in data["crops"]:
            for name in ("temperature_c", "rainfall_mm", "ph"):
                self.assertEqual(crop[name], sorted(crop[name]), crop["key"])


if __name__ == "__main__":
    unittest.main()

import csv
import unittest
from hashlib import sha256
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory

from import_authorized_apy import normalize


class AuthorizedApyTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "export.csv"
        self.manifest = {
            "publisher": "Test fixture",
            "source_url": "https://example.test/source",
            "license": "Test fixture",
            "license_url": "https://example.test/license",
            "version": "example",
            "published_on": "2025-09-01",
            "retrieved_at": "2025-09-02T08:00:00Z",
            "boundary_version": "district reviewed fixture",
            "year_format": "YYYY-YY",
            "columns": {
                x: x
                for x in (
                    "state",
                    "district",
                    "crop",
                    "season",
                    "year",
                    "area",
                    "production",
                    "area_unit",
                    "production_unit",
                )
            },
            "stable_districts": {"thanjavur": [2018, 2024]},
            "aliases": {"district": {"tanjore": "thanjavur"}},
        }

    def write(self, lines):
        payload = (",".join(self.manifest["columns"]) + "\n" + "\n".join(lines)).encode()
        self.path.write_bytes(payload)
        self.manifest["sha256"] = sha256(payload).hexdigest()

    def test_scope_units_aliases_and_missing_values(self):
        self.write(
            [
                "Tamil Nadu,Tanjore,Rice,Rabi,2024-25,2,30,thousand hectares,thousand tonnes",
                "Tamil Nadu,Thanjavur,Rice,Rabi,2024-25,2000,300000,hectares,quintal",
                "Tamil Nadu,Thanjavur,Rice,Kharif,2024-25,1,,ha,tonnes",
                "Tamil Nadu,Thanjavur,Coconut,Rabi,2024-25,1,200,ha,nuts",
                "Tamil Nadu,Chengalpattu,Rice,Rabi,2024-25,1,2,ha,tonnes",
                "Tamil Nadu,Tanjore,Rice,Rabi,2017-18,2,30,ha,tonnes",
                "Tamil Nadu,Tanjore,Rice,Rabi,2023-25,2,30,ha,tonnes",
            ]
        )
        raw, report = normalize(self.path, self.manifest)
        [row] = list(csv.DictReader(StringIO(raw.decode("utf-8"))))
        self.assertEqual(
            [row[key] for key in ("state", "district", "crop", "season", "year")],
            ["tamil nadu", "thanjavur", "rice", "rabi", "2024"],
        )
        self.assertEqual(float(row["area_hectares"]), 2000)
        self.assertEqual(float(row["production_tonnes"]), 30000)
        self.assertEqual(report["usable_rows"], 1)
        self.assertEqual(report["unsupported_unit_rows"], 1)
        self.assertEqual(report["missing_or_invalid_amount_rows"], 1)
        self.assertEqual(report["duplicate_rows_removed"], 1)
        self.assertEqual(report["normalized_sha256"], sha256(raw).hexdigest())

    def test_inconsistent_duplicate_and_checksum_fail_closed(self):
        self.write(
            [
                "Tamil Nadu,Tanjore,Rice,Rabi,2024-25,2,30,ha,tonnes",
                "Tamil Nadu,Thanjavur,Rice,Rabi,2024-25,2,31,ha,tonnes",
            ]
        )
        with self.assertRaisesRegex(ValueError, "duplicate"):
            normalize(self.path, self.manifest)
        self.manifest["sha256"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "checksum"):
            normalize(self.path, self.manifest)

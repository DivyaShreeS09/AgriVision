import unittest
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory

from import_authorized_market import normalize_market


class AuthorizedMarketTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "source.csv"
        fields = ("state", "district", "market_id", "commodity_id", "observed_date", "quantity", "unit")
        self.manifest = {
            "publisher": "Test fixture",
            "source_url": "https://example.test/export",
            "license": "Test fixture",
            "license_url": "https://example.test/license",
            "version": "1",
            "published_on": "2026-01-01",
            "retrieved_at": "2026-12-05T19:00:00Z",
            "quantity_kind": "arrivals",
            "identifier_version": "fixture-v1",
            "row_grain": "daily_market_commodity_total",
            "columns": {field: field for field in fields},
        }

    def normalize(self, *lines):
        source = (",".join(self.manifest["columns"]) + "\n" + "\n".join(lines)).encode()
        self.path.write_bytes(source)
        self.manifest.setdefault("sha256", sha256(source).hexdigest())
        return normalize_market(self.path, self.manifest)

    def test_local_date_unit_conversion_and_missing_versus_zero(self):
        payload, report = self.normalize(
            "Tamil Nadu,Madurai,001,Rice,2026-12-06,1,quintal",
            "Tamil Nadu,madurai,001,Rice,2026-12-06,100,kg",
            "Tamil Nadu,Madurai,001,Rice,2026-12-05,,kg",
            "Tamil Nadu,Madurai,001,Rice,2026-12-04,0,tonnes",
            "Kerala,Palakkad,001,Rice,2026-12-06,99,kg",
        )
        self.assertIn(b",001,Rice,2026-12-06,100.0,arrivals", payload)
        self.assertIn(b",001,Rice,2026-12-04,0.0,arrivals", payload)
        self.assertNotIn(b"2026-12-05", payload)
        self.assertEqual(report["normalized_sha256"], sha256(payload).hexdigest())
        self.assertEqual(
            [
                report[key]
                for key in (
                    "usable_rows",
                    "missing_quantity_rows",
                    "duplicates_removed",
                    "outside_tamil_nadu_rows",
                )
            ],
            [2, 1, 1, 1],
        )

    def test_rejects_conflicts_unknown_units_and_future_reports(self):
        row = "Tamil Nadu,Madurai,M1,Rice,2026-12-06,1,kg"
        for reason, inputs in (
            ("conflicting", [row, row.replace(",1,kg", ",2,kg")]),
            ("unit", [row.replace(",kg", ",bags")]),
            ("future", [row.replace("12-06", "12-07")]),
            ("future", [row.replace("12-06", "02-31")]),
        ):
            with self.subTest(inputs=inputs), self.assertRaisesRegex(ValueError, reason):
                self.manifest.pop("sha256", None)
                self.normalize(*inputs)

    def test_keeps_trading_separate_and_requires_checksum_and_daily_total_grain(self):
        self.manifest["quantity_kind"] = "traded"
        row = "Tamil Nadu,Madurai,M1,Rice,2026-12-06,1,kg"
        payload, _ = self.normalize(row)
        self.assertTrue(payload.endswith(b",1,traded\n"))
        with self.assertRaisesRegex(ValueError, "checksum"):
            self.normalize(row.replace(",1,", ",2,"))
        self.manifest["row_grain"] = "trade"
        with self.assertRaisesRegex(ValueError, "grain"):
            self.normalize(row)

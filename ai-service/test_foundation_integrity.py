import csv
import json
import subprocess
import unittest
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory

from audit_des_semantics import audit
from prepare_district_boundaries import prepare


class FoundationIntegrityTests(unittest.TestCase):
    def test_official_bundle_preparation_checks_topology_permission_and_cross_language_digest(self):
        with TemporaryDirectory() as folder:
            base = Path(folder)
            features = []
            for index in range(38):
                x, y = 78.0, 10.0 + index * 0.01
                features.append(
                    {
                        "type": "Feature",
                        "properties": {
                            "district": "Fixture " + chr(65 + index // 26) + chr(65 + index % 26),
                            "lgd_code": str(index),
                        },
                        "geometry": {
                            "type": "Polygon",
                            "coordinates": [
                                [[x, y], [x + 0.001, y], [x + 0.001, y + 0.001], [x, y + 0.001], [x, y]]
                            ],
                        },
                    }
                )
            raw = json.dumps({"type": "FeatureCollection", "features": features}).encode()
            source, meta, bundle = base / "source.json", base / "meta.json", base / "bundle.json"
            source.write_bytes(raw)
            permission = {
                "raw_sha256": sha256(raw).hexdigest(),
                "reuse_authorized": True,
                "source_url": "https://tngis.tn.gov.in/isolated-fixture",
                "license": "Fixture only; not official data",
                "license_url": "https://example.test/fixture",
                "version": "fixture-only",
                "effective_date": "2025-01-01",
                "retrieved_at": "2026-12-16T00:00:00Z",
                "crs": "EPSG:4326",
            }
            meta.write_text(json.dumps(permission), encoding="utf8")
            self.assertEqual(prepare(source, meta, bundle)["status"], "prepared_not_activated")
            root = Path(__file__).resolve().parent.parent
            result = subprocess.run(
                [
                    "node",
                    "-e",
                    "require('./backend/services/districtBoundaries').validateBundle(JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')));console.log('valid')",
                    str(bundle),
                ],
                cwd=root,
                capture_output=True,
                text=True,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            permission["reuse_authorized"] = False
            meta.write_text(json.dumps(permission), encoding="utf8")
            with self.assertRaisesRegex(ValueError, "authorization"):
                prepare(source, meta, base / "forbidden.json")
            self.assertFalse((base / "forbidden.json").exists())

    def test_des_totals_are_diagnostic_and_yield_rates_are_never_summed(self):
        with TemporaryDirectory() as folder:
            base = Path(folder)
            rows = []
            for table in ["IV-A", "V-A", "V-B"]:
                for district, value in [("1", "3"), ("2", "4"), ("0", "8" if table == "V-B" else "7")]:
                    rows.append(
                        {
                            "report_sha256": "fixture",
                            "table": table,
                            "pdf_page": "1",
                            "column_number": "3",
                            "district_number": district,
                            "reading": value,
                            "reading_status": "reported",
                            "district_label": "test " + district,
                            "report_year": "2024-25",
                        }
                    )
            with (base / "cells.csv").open("w", encoding="utf8", newline="") as stream:
                writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
                writer.writeheader()
                writer.writerows(rows)
            (base / "pages.jsonl").write_text(
                json.dumps({"report_sha256": "fixture", "pdf_page": 1, "text": "(in ha.)"}) + "\n",
                encoding="utf8",
            )
            result = audit(base / "cells.csv", base / "pages.jsonl", base / "audit")
            self.assertEqual(result["state_checks"]["sum_matches_printed_state_review_roster"], 1)
            self.assertEqual(result["state_checks"]["sum_differs_from_printed_state"], 1)
            self.assertEqual(result["state_checks"]["not_additive_yield_rate"], 1)
            self.assertEqual(result["approved_training_records"], 0)


if __name__ == "__main__":
    unittest.main()

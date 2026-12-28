import hashlib
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

from normalize_des_tables import parse_page
from reconcile_des_cells import review_semantics, semantic_columns, yield_intervals_overlap
from recover_des_exceptions import recover
from train_authorized_yield import evaluate_candidate
from yield_model import domain, predict


def page(text):
    return {"report_year": "2024-25", "report_sha256": "test", "table": "IV-A", "pdf_page": 149, "text": text}


class DesReviewPipelineTests(unittest.TestCase):
    def test_exact_rejection_accounting_preserves_overlapping_causes(self):
        import csv

        with TemporaryDirectory() as directory:
            root = Path(directory)
            rows = []
            panel = []
            for district, season, yield_value, total in [
                ("a", "Annual total", "3000", "sum_matches_printed_state_review_roster"),
                ("b", "Kharif", "1000", "not_available"),
            ]:
                panel.append(
                    dict(
                        report_sha256="fixture",
                        district=district,
                        crop="Rice",
                        season=season,
                        year="2024",
                        area_hectares="100",
                        production_tonnes="300",
                    )
                )
                for metric, unit, value in [
                    ("area_hectares", "ha", "100"),
                    ("production_tonnes", "tonnes", "300"),
                    ("reported_yield_kg_ha", "kg/ha", yield_value),
                ]:
                    rows.append(
                        dict(
                            report_sha256="fixture",
                            report_year="2024-25",
                            district=district,
                            crop="Rice",
                            season=season,
                            metric=metric,
                            unit=unit,
                            value=value,
                            source={"state_sum_status": total},
                        )
                    )
            (root / "normalized-measurements.jsonl").write_text(
                "".join(json.dumps(r) + "\n" for r in rows), encoding="utf8"
            )
            with (root / "candidate-apy.csv").open("w", encoding="utf8", newline="") as stream:
                writer = csv.DictWriter(stream, fieldnames=list(panel[0]))
                writer.writeheader()
                writer.writerows(panel)
            report = review_semantics(root, root / "review")
            self.assertEqual(sum(report["exclusive_review_priority"].values()), 2)
            self.assertEqual(report["exclusive_review_priority"]["arithmetic_discrepancy"], 1)
            self.assertEqual(report["overlapping_reason_domains"]["printed_totals_unresolved"], 1)
            self.assertEqual(report["overlapping_reason_domains"]["authorization_unverified"], 2)
            self.assertIsNone(report["confirmed_incompatible_boundaries"])
            self.assertEqual(report["approved_training_records"], 0)

    def test_printed_precision_bounds_do_not_use_arbitrary_yield_tolerance(self):
        self.assertTrue(yield_intervals_overlap("721", "2353", "3264"))
        self.assertFalse(yield_intervals_overlap("721", "2353", "4000"))
        self.assertFalse(yield_intervals_overlap("0", "100", "100"))
        self.assertTrue(yield_intervals_overlap("100.0", "300.0", "3000"))

    def test_semantic_column_mapping_requires_explicit_crop_season_and_compatible_units(self):
        mapping, reason = semantic_columns(
            {"table": "IV-A", "text": "AREA UNDER FOOD CROPS (in ha.) WHEAT Kharif Rabi Total"},
            list(range(15, 24)),
        )
        self.assertIsNone(reason)
        self.assertEqual(mapping[17], ("Wheat", "Kharif", "area_hectares", "ha"))
        self.assertEqual(mapping[23][1], "Annual total")
        self.assertEqual(
            semantic_columns(
                {"table": "IV-A", "text": "(in ha.) WHEAT RAGI Kharif Rabi"}, list(range(15, 24))
            )[0],
            {},
        )
        self.assertEqual(
            semantic_columns({"table": "V-B", "text": "(in Tonnes) COTTON in bales"}, [3, 4, 5])[0], {}
        )

    def test_semantic_candidate_cannot_train_even_with_matching_reuse_permission(self):
        panel = b"state,district,crop,season,year,area_hectares,production_tonnes,training_approved\nTamil Nadu,madurai,Rice,Kharif,2024,10,20,False\n"
        digest = hashlib.sha256(panel).hexdigest()
        with self.assertRaisesRegex(ValueError, "not approved for training"):
            evaluate_candidate(
                panel,
                {"normalized_sha256": digest},
                {
                    "panel_sha256": digest,
                    "training_authorized": True,
                    "authorization_reference": "Fixture license permission, not scientific review",
                },
            )

    def test_ruled_source_annotations_are_preserved_without_numeric_imputation(self):
        def word(text, left, top, right=None):
            return {
                "text": text,
                "x0": left,
                "x1": right if right is not None else left + 4,
                "top": top,
                "bottom": top + 5,
            }

        words = [word("1", 2, 10), word("2", 14, 10), word("3", 26, 10)]
        for index in range(1, 31):
            words.extend(
                [
                    word(str(index), 2, 20 + index * 12),
                    word("Madurai", 12, 20 + index * 12, 20),
                    word("-1" if index == 1 else "##" if index == 2 else "7", 26, 20 + index * 12),
                ]
            )
        mock = SimpleNamespace(
            extract_words=lambda: words, edges=[{"x0": x, "x1": x, "height": 500} for x in (0, 10, 22, 34)]
        )
        cells, error = recover(
            mock, {"report_year": "2024-25", "report_sha256": "fixture", "table": "IV-A", "pdf_page": 1}
        )
        self.assertIsNone(error)
        self.assertEqual(cells[0]["reading_status"], "source_annotation_-1")
        self.assertIsNone(cells[0]["reading"])
        self.assertEqual(cells[1]["reading_status"], "source_annotation_##")
        self.assertEqual(cells[2]["reading"], "7")

    def test_header_artifact_is_not_part_of_the_district_name(self):
        rows = [f"{number} District {chr(64 + number)} 1 2" for number in range(1, 31)]
        rows[-1] = "30 Kanniyakumari Sl. No. District 1 2"
        cells, issues = parse_page(page("\n".join(["1 2 3 4", *rows])))
        self.assertFalse(issues)
        self.assertEqual(cells[-1]["district_label"], "kanniyakumari")

    def test_split_layout_retains_state_missing_and_zero_without_shifting(self):
        roster = [f"{number} District {chr(64 + number)}" for number in range(1, 31)]
        values = ["0 -", "31", *["2 3"] * 28, "4 5"]
        cells, issues = parse_page(page("\n".join(["1 2", *roster, "State", "9 11", *values])))
        self.assertEqual(len(cells), 60)
        self.assertEqual((cells[0]["column_number"], cells[0]["reading"]), (9, "0"))
        self.assertEqual(cells[1]["reading_status"], "explicit_missing")
        self.assertEqual(issues[0]["district_number"], 2)
        self.assertEqual(cells[-1]["district_number"], 0)
        self.assertTrue(
            all(cell["review_status"] == "units_crop_season_and_boundary_unverified" for cell in cells)
        )

    def test_candidate_requires_permission_bound_to_this_csv(self):
        panel = b"not training data"
        sha = hashlib.sha256(panel).hexdigest()
        with self.assertRaisesRegex(ValueError, "exact panel"):
            evaluate_candidate(panel, {"normalized_sha256": sha}, {"panel_sha256": "another"})
        with self.assertRaisesRegex(ValueError, "Explicit training authorization"):
            evaluate_candidate(panel, {"normalized_sha256": sha}, {"panel_sha256": sha})

    def test_runtime_refuses_candidate_even_if_configured(self):
        key = "tamil nadu|madurai|rice|kharif"
        model = {
            "schema": 1,
            "source": "https://example.org/source",
            "license": "example",
            "last_year": 2024,
            "district_yield_kg_ha": {key: 3000},
            "production_release": False,
            "dataset_sha256": "fixture",
            "temporal_validation": {},
        }
        request = SimpleNamespace(
            region="Tamil Nadu/Madurai", crop_type="Rice", season="Kharif", year=2025, area_hectares=2
        )
        with TemporaryDirectory() as directory:
            path = Path(directory) / "candidate.json"
            # A freshly trained file carries no release mark, so a missing mark must refuse as well.
            for mark in (False, None, "yes"):
                with self.subTest(mark=mark), patch("yield_model.artifact_path", return_value=path):
                    path.write_text(json.dumps({**model, "production_release": mark}), encoding="utf-8")
                    self.assertEqual(domain()["status"], "unavailable")
                    self.assertEqual(predict(request)["status"], "unavailable")
            del model["production_release"]
            path.write_text(json.dumps(model), encoding="utf-8")
            with patch("yield_model.artifact_path", return_value=path):
                self.assertEqual(domain()["status"], "unavailable")
                self.assertEqual(predict(request)["status"], "unavailable")

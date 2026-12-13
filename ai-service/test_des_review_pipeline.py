import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from normalize_des_tables import parse_page
from train_authorized_yield import evaluate_candidate
from yield_model import domain, predict
from recover_des_exceptions import recover


def page(text):
    return {"report_year": "2024-25", "report_sha256": "test", "table": "IV-A", "pdf_page": 149, "text": text}


class DesReviewPipelineTests(unittest.TestCase):
    def test_ruled_source_annotations_are_preserved_without_numeric_imputation(self):
        def word(text, left, top, right=None):
            return {"text":text,"x0":left,"x1":right if right is not None else left+4,
                    "top":top,"bottom":top+5}
        words=[word("1",2,10),word("2",14,10),word("3",26,10)]
        for index in range(1,31):
            words.extend([word(str(index),2,20+index*12),word("Madurai",12,20+index*12,20),
                          word("-1" if index==1 else "##" if index==2 else "7",26,20+index*12)])
        mock=SimpleNamespace(extract_words=lambda:words,edges=[
            {"x0":x,"x1":x,"height":500} for x in (0,10,22,34)])
        cells,error=recover(mock,{"report_year":"2024-25","report_sha256":"fixture","table":"IV-A","pdf_page":1})
        self.assertIsNone(error)
        self.assertEqual(cells[0]["reading_status"],"source_annotation_-1")
        self.assertIsNone(cells[0]["reading"])
        self.assertEqual(cells[1]["reading_status"],"source_annotation_##")
        self.assertEqual(cells[2]["reading"],"7")

    def test_header_artifact_is_not_part_of_the_district_name(self):
        rows = [f"{number} District {chr(64+number)} 1 2" for number in range(1,31)]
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
        self.assertTrue(all(cell["review_status"] == "units_crop_season_and_boundary_unverified" for cell in cells))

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
            "schema": 1, "source": "https://example.org/source", "license": "example",
            "last_year": 2024, "district_yield_kg_ha": {key: 3000},
            "production_release": False, "dataset_sha256": "fixture", "temporal_validation": {},
        }
        request = SimpleNamespace(region="Tamil Nadu/Madurai", crop_type="Rice",
                                  season="Kharif", year=2025, area_hectares=2)
        with TemporaryDirectory() as directory:
            path = Path(directory) / "candidate.json"
            path.write_text(json.dumps(model), encoding="utf-8")
            with patch("yield_model.artifact_path", return_value=path):
                self.assertEqual(domain()["status"], "unavailable")
                self.assertEqual(predict(request)["status"], "unavailable")

import json
import tempfile
import unittest
from pathlib import Path

import numpy as np
from evaluate_rice_candidates import ABSTAIN, decisions, metrics, verified_split
from rice_research import digest


class RiceCandidateEvaluationTests(unittest.TestCase):
    def test_abstentions_remain_in_accuracy_and_recall_denominators(self):
        result = metrics(np.array([0, 1, 2]), np.array([0, ABSTAIN, 2]))
        self.assertAlmostEqual(result["accuracy"], 2 / 3)
        self.assertAlmostEqual(result["balanced_accuracy"], 2 / 3)
        self.assertEqual(result["issued_accuracy"], 1)
        self.assertEqual(result["confusion"][1], [0, 0, 0, 1])

    def test_score_and_distance_gates_both_apply(self):
        output = decisions(
            np.array([[0.7, 0.2, 0.1], [0.8, 0.1, 0.1], [0.5, 0.4, 0.1]]), np.array([1, 4, 1]), 0.6, 2
        )
        np.testing.assert_array_equal(output, [0, ABSTAIN, ABSTAIN])

    def test_no_duplicate_group_across_partitions(self):
        records = [(name, 0, name.encode(), None) for name in ("train", "calibration", "test")]
        partitions = {
            name: [{"entry": name, "sha256": digest(raw), "group": i}]
            for i, (name, _, raw, _) in enumerate(records)
        }
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "splits.json"
            path.write_text(json.dumps(partitions))
            self.assertEqual(verified_split(path, records)[0]["test"], [2])
            partitions["test"][0]["group"] = 0
            path.write_text(json.dumps(partitions))
            with self.assertRaisesRegex(ValueError, "leakage"):
                verified_split(path, records)

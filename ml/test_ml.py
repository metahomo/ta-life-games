"""파이프라인 규칙 시험 — MLflow·학습 없이 몇 초 안에 끝난다. `make test-ml`"""
import os
import tempfile
import unittest
from unittest import mock

import prepare
import settings

CONTRACT = {"metric": "f1", "min": 0.8, "vs_champion": True}


class Gate(unittest.TestCase):
    def test_gate_matches_contract(self):
        self.assertEqual(settings.load_gate()["f1_min"], 0.8)

    def test_lowered_gate_is_reported(self):
        self.assertTrue(settings.check_gate({**settings.load_gate(), "f1_min": 0.5}, CONTRACT))

    def test_missing_key_is_reported(self):
        g = settings.load_gate()
        del g["baseline"]
        self.assertTrue(settings.check_gate(g, CONTRACT))

    def test_default_candidate_exists(self):
        cands, default = settings.load_params()
        self.assertIn(default, cands)


class Data(unittest.TestCase):
    def test_frozen_test_hash(self):
        self.assertEqual(prepare.sha8(os.path.join(prepare.DATA, "test.csv")), settings.load_gate()["test_sha8"])

    def _raw(self, body):
        d = tempfile.mkdtemp()
        os.makedirs(os.path.join(d, "raw"))
        with open(os.path.join(d, "raw", "a.csv"), "w", encoding="utf-8") as f:
            f.write("text,label\n" + body)
        return mock.patch.multiple(prepare, DATA=d, ROOT=d)

    def test_label_conflict_stops(self):
        with self._raw("같은 말,A\n같은  말,CP\n"), self.assertRaises(SystemExit):
            prepare.collect()

    def test_duplicates_are_counted(self):
        with self._raw("같은 말,A\n같은  말,A\n"):
            rows, dups = prepare.collect()
        self.assertEqual((len(rows), dups), (1, 1))

    def test_changed_test_set_stops(self):
        with self._raw("말,A\n"):
            with open(os.path.join(prepare.DATA, "test.csv"), "w", encoding="utf-8") as f:
                f.write("text,label,source\n다른 말,A,x\n")
            with self.assertRaises(SystemExit) as e:
                prepare.main()
        self.assertIn("시험셋", str(e.exception))


if __name__ == "__main__":
    unittest.main()

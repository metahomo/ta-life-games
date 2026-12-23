"""파이프라인 규칙 시험 — MLflow·학습 없이 몇 초 안에 끝난다. `make test-ml`"""
import os
import tempfile
import unittest
from unittest import mock

import prepare
import real_data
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


class Real(unittest.TestCase):
    """문장은 모두 시험용으로 지어낸 것이다."""

    def setUp(self):
        self.d = tempfile.mkdtemp()
        p = mock.patch.object(real_data, "REAL", os.path.join(self.d, "real"))
        p.start()
        self.addCleanup(p.stop)

    def _intake(self, body, enc="utf-8"):
        f = os.path.join(self.d, "in.csv")
        with open(f, "w", encoding=enc) as o:
            o.write("writer,consent,text\n" + body)
        return real_data.intake(f)

    def test_consent_mask_and_duplicates(self):
        c = self._intake("가,Y,시험 문장 010-1234-5678 a.b@c.co.kr\n나,N,동의 안 한 문장\n다,Y,같은 시험 문장\n라,Y,같은  시험 문장\n", "cp949")
        texts = {r["text"] for r in real_data.load("review.csv")}
        self.assertEqual(texts, {"시험 문장 [번호] [메일]", "같은 시험 문장"})
        self.assertEqual((c["받음"], c["동의 없음(버림)"], c["이미 있는 문장(버림)"]), (2, 1, 1))

    def test_second_intake_keeps_labels(self):
        self._intake("가,Y,시험 문장 하나\n")
        rows = real_data.load("review.csv")
        rows[0]["label"] = "A"
        real_data.save("review.csv", rows)
        self._intake("나,Y,시험 문장 둘\n")
        self.assertEqual([r["label"] for r in real_data.load("review.csv")], ["A", ""])

    def test_unlabeled_cannot_freeze(self):
        self._intake("가,Y,시험 문장 하나\n나,Y,시험 문장 둘\n")
        with self.assertRaises(SystemExit):
            real_data.freeze()

    def test_writers_do_not_cross_split(self):
        rows = [{"writer": f"w{i % 6}", "text": str(i)} for i in range(60)]
        test, train = real_data.split(rows)
        self.assertTrue(test and train)
        self.assertFalse({r["writer"] for r in test} & {r["writer"] for r in train})


if __name__ == "__main__":
    unittest.main()

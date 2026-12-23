"""도전 시험 — 기존 시험셋보다 단서가 덜 뚜렷한 문장(data/challenge.csv)으로 운영 모델과 새 후보를 나란히 채점한다.

게이트가 아니라 보고용이다. 문장·라벨은 AI(Claude)가 만든 합성이고 연구자 검토 전이다. 학습에 넣지 않는다.
결과를 보기 전에 얼렸다 — 해시가 바뀌면 멈춘다.   사용: make challenge (make train 뒤)
"""
from __future__ import annotations

import json
import os
import sys

import numpy as np
from sklearn.metrics import f1_score

from model import predict_json
from prepare import DATA, LABELS, ROOT, SEED, read_csv, sha8

SHA8 = "f2729813"


def main() -> None:
    p = os.path.join(DATA, "challenge.csv")
    if sha8(p) != SHA8:
        sys.exit(f"✘ 얼린 도전 시험셋이 바뀌었다: {sha8(p)} ≠ {SHA8}")
    rows = read_csv(p)
    used = {r["text"] for n in ("train.csv", "val.csv") for r in read_csv(os.path.join(DATA, n))}
    if any(r["text"] in used for r in rows):
        sys.exit("✘ 도전 문장이 학습 데이터에 들어 있다")
    X, y = [r["text"] for r in rows], np.array([r["label"] for r in rows])
    pred = {}
    for name, f in (("운영", os.path.join(ROOT, "models", "champion.json")), ("새 후보", os.path.join(DATA, "out", "candidate.json"))):
        m = json.load(open(f, encoding="utf-8"))
        pred[name] = np.array([m["classes"][i] for i in predict_json(m, X).argmax(1)])
    f1 = lambda a, b: float(f1_score(a, b, labels=LABELS, average="macro", zero_division=0))
    for name, q in pred.items():
        print(f"  {name:<6} f1 {f1(y, q):.3f} · 맞힘 {(y == q).sum()}/{len(y)} · " + " · ".join(f"{k} {((y == k) & (q == k)).sum()}/{(y == k).sum()}" for k in LABELS))
    a, b = pred.values()
    rng = np.random.default_rng(SEED)
    d = [f1(y[i], b[i]) - f1(y[i], a[i]) for i in (rng.integers(0, len(y), len(y)) for _ in range(1000))]
    lo, hi = np.percentile(d, [2.5, 97.5])
    print(f"  차이(새 후보 − 운영) {f1(y, b) - f1(y, a):+.3f} [95% {lo:+.3f}~{hi:+.3f}]")


if __name__ == "__main__":
    main()

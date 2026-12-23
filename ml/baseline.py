"""기준선 B0 와 누수 점검 — 읽기만 한다(모델·데이터·MLflow 를 바꾸지 않는다). `make baseline`

B0   : 문장을 보지 않는 DummyClassifier 의 시험 macro-F1. 이보다 못하면 모델이 필요 없다. gate.yaml 의 baseline 이 이 값이다.
누수 : 시험 문장마다 가장 비슷한 학습 문장을 찾는다. 틀이 같은 문장이 양쪽에 있으면 점수가 부풀려진다.
       시험셋은 얼려 두었으므로 다시 나누지 않고, 비슷한 문장을 뺀 점수를 함께 보고한다(보고용, 게이트 아님).
"""
from __future__ import annotations

import csv
import json
import os

from sklearn.dummy import DummyClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import f1_score

from model import predict_json

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEED = 2612
NEAR = 0.6  # 글자 2~3그램 TF-IDF 코사인. 이 값 이상이면 «비슷한 문장»


def load(name: str) -> tuple[list[str], list[str]]:
    with open(os.path.join(ROOT, "data", name), encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    return [r["text"] for r in rows], [r["label"] for r in rows]


def macro(y: list[str], p: list[str]) -> float:
    return float(f1_score(y, p, average="macro", zero_division=0))


def main() -> None:
    Xtr, ytr = load("train.csv")
    Xva, yva = load("val.csv")
    Xre, yre = load("recent.csv")
    Xte, yte = load("test.csv")
    X, y = Xtr + Xva, ytr + yva
    b0 = {s: macro(yte, list(DummyClassifier(strategy=s, random_state=SEED).fit(X, y).predict(Xte))) for s in ("most_frequent", "stratified")}
    print("B0  " + " · ".join(f"{k} {v:.4f}" for k, v in b0.items()) + f" → 기준선 {max(b0.values()):.4f}")

    seen = X + Xre  # champion @v4 는 recent 문장까지 학습했다 → 가장 엄하게 셋을 모두 본다
    v = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 3)).fit(seen + Xte)
    sim = (v.transform(Xte) @ v.transform(seen).T).toarray()
    near = [(float(r.max()), Xte[i], seen[int(r.argmax())]) for i, r in enumerate(sim)]
    keep = [i for i, n in enumerate(near) if n[0] < NEAR]
    print(f"누수 시험 {len(Xte)}문장 중 똑같은 문장 {len(set(Xte) & set(seen))} · 비슷한 문장(≥{NEAR}) {len(Xte) - len(keep)}")
    for s, a, b in sorted(near, reverse=True)[:5]:
        print(f"     {s:.2f}  시험 «{a}» ~ 학습 «{b}»")

    m = json.load(open(os.path.join(ROOT, "models", "champion.json"), encoding="utf-8"))
    p = [m["classes"][i] for i in predict_json(m, Xte).argmax(1)]
    print(f"champion {m.get('model_version')}: 시험 전체 f1 {macro(yte, p):.4f} · 비슷한 문장을 뺀 {len(keep)}문장 f1 {macro([yte[i] for i in keep], [p[i] for i in keep]):.4f}")


if __name__ == "__main__":
    main()

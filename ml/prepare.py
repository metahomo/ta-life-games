"""② 데이터 준비 — 직접 쓴 문장(data/raw) + 장면 선택지(content/scenarios) → 중복 제거 → 분할 → 해시 기록.

산출물은 파일이 아니라 기록이다: data/DATA.json 에 건수·라벨 분포·중복 제거 수·sha256 앞 8자를 남긴다.
시험셋(data/test.csv)은 한 번 만들면 얼린다 — 이미 있으면 다시 나누지 않고, 새 문장은 학습셋에만 들어간다(D2).
"""
from __future__ import annotations

import csv
import glob
import hashlib
import json
import os
import random
import re
import sys
from collections import Counter

import yaml

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
LABELS = ["CP", "NP", "A", "FC", "NC", "AC", "RC"]  # 판정 출력 계약(judge-output.schema.json)의 ego_state
TEST_RATIO = 0.2
SEED = 2612


def norm(t: str) -> str:
    return re.sub(r"\s+", " ", t).strip()


def sha8(path: str) -> str:
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()[:8]


def read_csv(path: str) -> list[dict]:
    with open(path, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def write_csv(path: str, rows: list[dict]) -> None:
    with open(path, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["text", "label", "source"], lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


def collect() -> tuple[list[dict], int]:
    rows: list[dict] = []
    for p in sorted(glob.glob(os.path.join(DATA, "raw", "*.csv"))):
        for r in read_csv(p):
            rows.append({"text": norm(r["text"]), "label": r["label"].strip(), "source": "raw/" + os.path.basename(p)})
    for p in sorted(glob.glob(os.path.join(ROOT, "content", "scenarios", "*.yaml"))):
        scene = yaml.safe_load(open(p, encoding="utf-8"))
        for st in scene.get("stages", []):
            for c in st.get("choices", []):
                rows.append({"text": norm(c["text"]), "label": c["ego"], "source": "scene/" + scene["scene_key"]})
    bad = [r for r in rows if r["label"] not in LABELS or not r["text"]]
    if bad:
        sys.exit(f"라벨·문장 오류 {len(bad)}건: {bad[:3]}")
    # 같은 문장은 하나만(라벨이 서로 다르면 멈춘다 — 라벨 검토가 먼저다)
    seen: dict[str, dict] = {}
    for r in rows:
        k = r["text"]
        if k in seen and seen[k]["label"] != r["label"]:
            sys.exit(f"같은 문장에 다른 라벨: {k!r} {seen[k]['label']} / {r['label']}")
        seen.setdefault(k, r)
    return list(seen.values()), len(rows) - len(seen)


def main() -> None:
    rows, dups = collect()
    test_path, train_path = os.path.join(DATA, "test.csv"), os.path.join(DATA, "train.csv")
    if os.path.exists(test_path):
        test = read_csv(test_path)  # 얼린 시험셋 — 그대로 쓴다
        frozen = True
    else:
        rnd = random.Random(SEED)
        test = []
        for lab in LABELS:  # 라벨별 같은 비율로 뽑는다(층화)
            group = sorted([r for r in rows if r["label"] == lab], key=lambda r: r["text"])
            rnd.shuffle(group)
            test += group[: max(1, round(len(group) * TEST_RATIO))]
        test.sort(key=lambda r: (r["label"], r["text"]))
        write_csv(test_path, test)
        frozen = False
    test_texts = {r["text"] for r in test}
    train = sorted([r for r in rows if r["text"] not in test_texts], key=lambda r: (r["label"], r["text"]))
    write_csv(train_path, train)

    rec = {
        "train": {"n": len(train), "labels": dict(Counter(r["label"] for r in train)), "sha8": sha8(train_path)},
        "test": {"n": len(test), "labels": dict(Counter(r["label"] for r in test)), "sha8": sha8(test_path), "frozen": frozen},
        "duplicates_removed": dups,
        "sources": dict(Counter(r["source"].split("/")[0] for r in rows)),
    }
    rec["data_hash"] = hashlib.sha256((rec["train"]["sha8"] + rec["test"]["sha8"]).encode()).hexdigest()[:8]
    with open(os.path.join(DATA, "DATA.json"), "w", encoding="utf-8") as f:
        json.dump(rec, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"✔ 데이터 {rec['data_hash']}  학습 {len(train)} · 시험 {len(test)}{'(얼림)' if frozen else '(새로 나눔)'} · 중복 제거 {dups}")
    print("  학습 라벨:", rec["train"]["labels"])


if __name__ == "__main__":
    main()

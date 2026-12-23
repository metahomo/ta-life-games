"""② 데이터 준비 — AI 가 만든 합성 문장(data/raw) + 장면 선택지(content/scenarios) → 중복 제거 → 분할 → 해시 기록.

산출물은 파일이 아니라 기록이다: data/DATA.json 에 건수·라벨 분포·중복 제거 수·sha256 앞 8자를 남긴다.
시험셋(data/test.csv)은 한 번 만들면 얼린다 — 이미 있으면 다시 나누지 않는다.

나머지 문장의 배정(설계 MD 도면 D: 학습/검증/고정 시험 분리 · 최신 평가 세트):
  - recent.csv : 가장 최근 원천 파일(data/raw 이름순 마지막)의 문장 중 20% — 최신 데이터 평가(보고용, 게이트 아님)
  - val.csv    : 나머지의 15% — 모델 고르기(make select)는 이것만 본다. 시험셋은 최종 게이트에만 쓴다
  - train.csv  : 나머지
배정은 «SEED + 문장» 의 sha256 으로 정한다 → 데이터가 늘어도 이미 배정된 문장은 자리를 바꾸지 않는다.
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

from settings import load_gate

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
LABELS = ["CP", "NP", "A", "FC", "NC", "AC", "RC"]  # 판정 출력 계약(judge-output.schema.json)의 ego_state
TEST_RATIO = 0.2
VAL_RATIO = 0.15
RECENT_RATIO = 0.2
SEED = 2612


def norm(t: str) -> str:
    return re.sub(r"\s+", " ", t).strip()


def sha8(path: str) -> str:
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()[:8]


def read_csv(path: str) -> list[dict]:
    with open(path, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def bucket(text: str, salt: str) -> float:
    """문장마다 고정된 0~1 값(SEED·용도별) — 무작위가 아니라 재현되는 배정."""
    return int(hashlib.sha256(f"{SEED}:{salt}:{text}".encode()).hexdigest()[:8], 16) / 0xFFFFFFFF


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
    gate = load_gate()  # 게이트 설정이 계약과 다르면 여기서 멈춘다
    rows, dups = collect()
    test_path, train_path = os.path.join(DATA, "test.csv"), os.path.join(DATA, "train.csv")
    if os.path.exists(test_path):
        if sha8(test_path) != gate["test_sha8"]:
            sys.exit(f"✘ 얼린 시험셋이 바뀌었다: {sha8(test_path)} ≠ gate.yaml test_sha8 {gate['test_sha8']} — git checkout data/test.csv 로 되돌린다")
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
    rest = [r for r in rows if r["text"] not in test_texts]
    raws = sorted(glob.glob(os.path.join(DATA, "raw", "*.csv")))
    newest = "raw/" + os.path.basename(raws[-1]) if len(raws) > 1 else None  # 원천이 하나뿐이면 최신 세트 없음
    key = lambda r: (r["label"], r["text"])
    recent = sorted([r for r in rest if r["source"] == newest and bucket(r["text"], "recent") < RECENT_RATIO], key=key)
    rt = {r["text"] for r in recent}
    val = sorted([r for r in rest if r["text"] not in rt and bucket(r["text"], "val") < VAL_RATIO], key=key)
    vt = {r["text"] for r in val}
    train = sorted([r for r in rest if r["text"] not in rt and r["text"] not in vt], key=key)
    parts = {"train": train, "val": val, "test": test, "recent": recent}
    for k, v in parts.items():
        if k != "test":
            write_csv(os.path.join(DATA, f"{k}.csv"), v)

    rec = {k: {"n": len(v), "labels": dict(Counter(r["label"] for r in v)), "sha8": sha8(os.path.join(DATA, f"{k}.csv"))} for k, v in parts.items()}
    rec["test"]["frozen"] = frozen
    rec["recent"]["source"] = newest
    rec["seed"] = SEED
    rec["ratios"] = {"test": TEST_RATIO, "val": VAL_RATIO, "recent": RECENT_RATIO}
    rec["duplicates_removed"] = dups
    rec["sources"] = dict(Counter(r["source"].split("/")[0] for r in rows))
    # 원천 파일별 해시 — 어느 원천에서 나온 데이터인지 되짚는다(data_hash 계산에는 넣지 않는다)
    rec["raw_files"] = {os.path.basename(p): sha8(p) for p in raws}
    rec["data_hash"] = hashlib.sha256("".join(rec[k]["sha8"] for k in parts).encode()).hexdigest()[:8]
    with open(os.path.join(DATA, "DATA.json"), "w", encoding="utf-8") as f:
        json.dump(rec, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"✔ 데이터 {rec['data_hash']}  학습 {len(train)} · 검증 {len(val)} · 시험 {len(test)}{'(얼림)' if frozen else '(새로 나눔)'} · 최신 {len(recent)}({newest}) · 중복 제거 {dups} · seed {SEED}")
    print("  학습 라벨:", rec["train"]["labels"])


if __name__ == "__main__":
    main()

"""시드 문장 만들기 — data/seed/templates.yaml 의 틀 × 낱말. 같은 틀·같은 seed 면 언제나 같은 파일이 나온다. `make seed-data`

결과: data/seed/seed.csv (text,label — make data-release FILE= 로 넣는다) · data/seed/seed.meta.json (문장마다 틀 번호, 건수, 해시)
학습 데이터(data/raw)는 바꾸지 않는다. 이미 있는 문장·라벨 충돌·시험 문장과 같은 문장이 나오면 멈춘다.
"""
from __future__ import annotations

import csv
import json
import os
import random
import sys
from collections import Counter

import yaml

from prepare import DATA, LABELS, collect, norm, read_csv, sha8

SEED_DIR = os.path.join(DATA, "seed")


def generate(spec: dict) -> list[dict]:
    rows = []
    for t in spec["templates"]:
        if t["label"] not in LABELS or "{x}" not in t["text"] or len(set(t["words"])) < spec["pick"]:
            sys.exit(f"✘ 틀 오류: {t}")
        # 틀마다 따로 섞는다 → 틀을 하나 더해도 다른 틀의 문장은 그대로다
        rnd = random.Random(f"{spec['seed']}:{t['id']}")
        for w in rnd.sample(t["words"], spec["pick"]):
            rows.append({"text": norm(t["text"].replace("{x}", w)), "label": t["label"], "template": t["id"]})
    return rows


def main() -> None:
    src = os.path.join(SEED_DIR, "templates.yaml")
    with open(src, encoding="utf-8") as f:
        spec = yaml.safe_load(f)
    rows = generate(spec)
    texts = [r["text"] for r in rows]
    have = {r["text"] for r in collect()[0]} | {r["text"] for r in read_csv(os.path.join(DATA, "test.csv"))}
    bad = [t for t, n in Counter(texts).items() if n > 1] + [t for t in texts if t in have]
    if bad:
        sys.exit(f"✘ 겹치는 문장 {len(bad)}개: {bad[:5]} — 이미 학습에 넣은 시드면 다시 넣지 않는다")
    out = os.path.join(SEED_DIR, "seed.csv")
    with open(out, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["text", "label"], extrasaction="ignore", lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    meta = {"generator": "ml/gen_synth.py", "seed": spec["seed"], "templates": len(spec["templates"]), "n": len(rows),
            "labels": dict(Counter(r["label"] for r in rows)), "templates_sha8": sha8(src), "seed_sha8": sha8(out),
            "license": "CC BY 4.0", "synthetic": True, "rows": rows}
    with open(os.path.join(SEED_DIR, "seed.meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"✔ 시드 문장 {len(rows)}개 (틀 {meta['templates']} × {spec['pick']}, seed {spec['seed']}) · 파일 {meta['seed_sha8']} · {meta['labels']}")
    print("  학습에 넣기: make data-release BY=<승인자> FILE=data/seed/seed.csv")


if __name__ == "__main__":
    main()

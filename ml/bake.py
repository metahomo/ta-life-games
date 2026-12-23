"""이미지에 실을 모델 확정 — 이미지 빌드 안에서 `make image-model` 이 게이트 다음에 부른다.

빌드 안에서 다시 학습한 후보가 «사람이 승인한 champion»(models/champion.json)과 같은 답을 내는지 시험 문장 전체로 대조한다.
같으면 승인된 판 이름을 붙여 models/ta-life-games.json 으로 내보내고, 다르면 exit 1 → 이미지가 만들어지지 않는다.
데이터·후보 설정을 바꿨으면 먼저 camp-host 에서 make pipeline → make approve 로 승인하고 champion.json 을 커밋한다.
"""
from __future__ import annotations

import csv
import json
import os
import sys

import numpy as np

from model import dumps, predict_json

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOL = 1e-3  # 확률 차이 허용치 — CPU·파이썬 판이 달라 생기는 끝자리 차이만 봐준다


def main() -> None:
    read = lambda *p: json.load(open(os.path.join(ROOT, *p), encoding="utf-8"))
    cand, champ = read("data", "out", "candidate.json"), read("models", "champion.json")
    if not read("data", "out", "gate.json")["pass"]:
        sys.exit("✘ 게이트 탈락 — 이미지를 만들지 않는다")
    with open(os.path.join(ROOT, "data", "test.csv"), encoding="utf-8", newline="") as f:
        X = [r["text"] for r in csv.DictReader(f)]
    same = cand["classes"] == champ["classes"] and cand["data_hash"] == champ["data_hash"]
    diff = float(np.abs(predict_json(cand, X) - predict_json(champ, X)).max()) if same else None
    if diff is None or diff > TOL:
        sys.exit(f"✘ 빌드에서 학습한 모델이 승인된 {champ.get('model_version')} 과 다르다"
                 f"(데이터 {cand['data_hash']} / {champ['data_hash']}, 확률 차이 {diff}) — make pipeline → make approve 뒤 champion.json 을 커밋한다")
    # 학습 이력(run_id·커밋)은 승인된 판의 것을 쓴다. 빌드 안의 MLflow 는 빌드와 함께 사라진다
    out = {**cand, **{k: champ[k] for k in ("model_version", "f1", "run_id", "git_sha") if k in champ}}
    with open(os.path.join(ROOT, "models", "ta-life-games.json"), "w", encoding="utf-8") as f:
        f.write(dumps(out))
    print(f"✔ 이미지에 실을 모델 {out['model_version']} — 빌드에서 재현, 확률 차이 최대 {diff:.1e}")


if __name__ == "__main__":
    main()

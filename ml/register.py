"""등록 — 게이트를 통과한 후보를 MLflow 등록 모델 «ta-life-games» 의 새 판으로 올리고 alias «candidate» 를 붙인다.

등록은 운영 승인이 아니다(설계 MD FR-06·도면 D). champion 도, API 가 읽는 models/ta-life-games.json 도 바꾸지 않는다.
운영 반영은 사람이 `make approve V=<판> BY=<이름>` 으로 한다(ml/approve.py) — 그때 승인 기록이 남는다.
게이트 결과(data/out/gate.json)가 pass 가 아니면 아무것도 하지 않고 exit 1.
"""
from __future__ import annotations

import json
import os
import sys

import mlflow
from mlflow import MlflowClient

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "out")
MODEL = os.environ.get("MLFLOW_MODEL", "ta-life-games")


def main() -> None:
    gate = json.load(open(os.path.join(OUT, "gate.json"), encoding="utf-8"))
    if not gate["pass"]:
        sys.exit("✘ 게이트 탈락 후보는 등록하지 않는다 — 운영 모델은 그대로다")
    # 게이트 뒤에 다시 학습했으면 gate.json 은 다른 모델의 합격증이다
    meta = json.load(open(os.path.join(OUT, "candidate.meta.json"), encoding="utf-8"))
    if gate["run_id"] != meta["run_id"]:
        sys.exit("✘ 게이트 결과가 지금 후보의 것이 아니다 — make evaluate 를 다시 돌린다")
    c = MlflowClient()
    mv = mlflow.register_model(f"runs:/{gate['run_id']}/model", MODEL)
    c.set_registered_model_alias(MODEL, "candidate", mv.version)
    for k, v in {"f1": f"{gate['f1']:.4f}", "gate": "pass", "status": "candidate(승인 대기)"}.items():
        c.set_model_version_tag(MODEL, mv.version, k, v)
    with open(os.path.join(OUT, "registered.json"), "w", encoding="utf-8") as f:
        json.dump({"model": MODEL, "version": mv.version, "run_id": gate["run_id"], "f1": gate["f1"]}, f, ensure_ascii=False, indent=2)
    print(f"✔ 등록 {MODEL} v{mv.version} (alias candidate, 승인 대기) · run {gate['run_id'][:8]} · f1 {gate['f1']:.3f}")
    print(f"  운영 반영은 사람이: make approve V={mv.version} BY=<승인자> NOTE='<근거>'")


if __name__ == "__main__":
    main()

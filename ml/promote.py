"""승격 — 게이트를 통과한 후보만 MLflow 등록 모델 «ta-life-games» 의 새 판으로 올리고 alias champion 을 옮긴다.
그리고 API 가 읽는 모델 파일 models/ta-life-games.json 을 그 판으로 바꾼다(릴리스 폴더가 이 파일을 굽는다).

게이트 결과(data/out/gate.json)가 pass 가 아니면 아무것도 하지 않고 exit 1.
되돌리기: 앱은 rollout undo(옛 릴리스 폴더 = 옛 모델 파일), 레지스트리는 `python ml/promote.py --alias-to <판>`.
"""
from __future__ import annotations

import json
import os
import shutil
import sys

import mlflow
from mlflow import MlflowClient

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "out")
MODEL = os.environ.get("MLFLOW_MODEL", "ta-life-games")
DEST = os.path.join(ROOT, "models", "ta-life-games.json")


def main() -> None:
    c = MlflowClient()
    if len(sys.argv) == 3 and sys.argv[1] == "--alias-to":  # 레지스트리 되돌리기
        c.set_registered_model_alias(MODEL, "champion", sys.argv[2])
        print(f"✔ champion → v{sys.argv[2]}")
        return
    gate = json.load(open(os.path.join(OUT, "gate.json"), encoding="utf-8"))
    if not gate["pass"]:
        sys.exit("✘ 게이트 탈락 후보는 승격하지 않는다")
    mv = mlflow.register_model(f"runs:/{gate['run_id']}/model", MODEL)
    c.set_registered_model_alias(MODEL, "champion", mv.version)
    c.set_model_version_tag(MODEL, mv.version, "f1", f"{gate['f1']:.4f}")
    # API 가 /health 의 model_version 으로 보여 줄 판 이름을 파일에 적는다
    m = json.load(open(os.path.join(OUT, "candidate.json"), encoding="utf-8"))
    m["model_version"] = f"{MODEL}@v{mv.version}"
    m["f1"] = round(gate["f1"], 4)
    os.makedirs(os.path.dirname(DEST), exist_ok=True)
    tmp = DEST + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(m, f, ensure_ascii=False, separators=(",", ":"))
    shutil.move(tmp, DEST)
    print(f"✔ 승격 {MODEL} v{mv.version} (champion) · run {gate['run_id'][:8]} · f1 {gate['f1']:.3f} → {os.path.relpath(DEST, ROOT)}")


if __name__ == "__main__":
    main()

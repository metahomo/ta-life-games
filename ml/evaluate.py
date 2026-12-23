"""품질 게이트 — 문서가 아니라 코드. 미달이면 exit 1 → 파이프라인이 멈추고 배포(승격)하지 않는다.

계약(.abc/deploy.yaml) ml.gate: { metric: f1, min: 0.8, vs_champion: true }
지침(규모 기준): /predict p95 ≤ 150ms · 모델 파일 ≤ 50MB(이미지 1GB 안에서 여유)
챔피언 비교: MLflow 등록 모델의 alias «champion» 을 같은 얼린 시험셋으로 다시 채점해 비교한다.
수치의 정본은 gate.yaml 이다. 기준선 B0(문장을 보지 않는 모델)보다 높은지, 학습 시간이 상한 안인지도 본다.
게이트 수치는 결과를 보기 전에 정했다 — 미달일 때 수치를 낮추는 것은 처방이 아니다(데이터·모델을 고친다).
"""
from __future__ import annotations

import csv
import json
import os
import sys
import tempfile

import mlflow
from mlflow import MlflowClient
from sklearn.metrics import f1_score

from model import predict_json
from settings import load_gate

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "out")
MODEL = os.environ.get("MLFLOW_MODEL", "ta-life-games")  # 계약 ml.mlflow.model
GATE = load_gate()  # gate.yaml


def champion() -> tuple[dict | None, str | None]:
    c = MlflowClient()
    try:
        mv = c.get_model_version_by_alias(MODEL, "champion")
    except Exception:
        # 레지스트리에 champion 이 없으면(예: CI 의 일회용 MLflow) 저장소에 커밋된 champion 파일과 비교한다.
        # 그래야 CI 에서도 «지금 운영 모델보다 나은가» 를 본다 — 이것마저 없을 때만 첫 판으로 본다
        f = os.path.join(ROOT, "models", "champion.json")
        if os.path.exists(f):
            m = json.load(open(f, encoding="utf-8"))
            return m, m.get("model_version", "champion.json")
        return None, None
    d = tempfile.mkdtemp()
    p = mlflow.artifacts.download_artifacts(run_id=mv.run_id, artifact_path="export/candidate.json", dst_path=d)
    return json.load(open(p, encoding="utf-8")), mv.version


def main() -> None:
    cand = json.load(open(os.path.join(OUT, "candidate.json"), encoding="utf-8"))
    meta = json.load(open(os.path.join(OUT, "candidate.meta.json"), encoding="utf-8"))
    with open(os.path.join(ROOT, "data", "test.csv"), encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    X, y = [r["text"] for r in rows], [r["label"] for r in rows]

    def f1_of(m: dict) -> float:
        p = predict_json(m, X)
        return float(f1_score(y, [m["classes"][i] for i in p.argmax(1)], average="macro"))

    f1 = f1_of(cand)
    # 내보낸 JSON 계산이 sklearn 과 같은지(대조 문장) — 다르면 API 가 다른 답을 낸다
    import numpy as np
    fx = predict_json(cand, [x["text"] for x in cand["fixtures"]])
    parity = float(np.abs(fx - np.array([x["probs"] for x in cand["fixtures"]])).max())

    champ, champ_ver = champion()
    champ_f1 = f1_of(champ) if champ else None
    checks = {
        "f1_min": (f1 >= GATE["f1_min"], f"f1 {f1:.3f} ≥ {GATE['f1_min']}"),
        "baseline": (f1 > GATE["baseline"], f"기준선 B0 {GATE['baseline']} 초과"),
        "vs_champion": ((champ_f1 is None) or f1 >= champ_f1, f"챔피언 {champ_ver} f1 {champ_f1:.3f} 이상" if champ else "챔피언 없음(첫 판)"),
        "p95_ms": (meta["metrics"]["p95_ms"] <= GATE["p95_ms_max"], f"p95 {meta['metrics']['p95_ms']:.2f}ms ≤ {GATE['p95_ms_max']}"),
        "model_kb": (meta["metrics"]["model_kb"] <= GATE["model_mb_max"] * 1024, f"모델 {meta['metrics']['model_kb']:.0f}KB ≤ {GATE['model_mb_max']}MB"),
        "train_sec": (meta["metrics"]["train_seconds"] <= GATE["train_sec_max"], f"학습 {meta['metrics']['train_seconds']:.1f}s ≤ {GATE['train_sec_max']}s"),
        "export_parity": (parity < 1e-4, f"내보내기 대조 오차 {parity:.1e}"),
    }
    ok = all(v[0] for v in checks.values())
    res = {"pass": ok, "run_id": meta["run_id"], "candidate": meta.get("candidate"), "f1": f1,
           "report_only": {k: meta["metrics"].get(k) for k in ("val_f1", "recent_f1")}, "champion_version": champ_ver, "champion_f1": champ_f1,
           "checks": {k: {"pass": v[0], "detail": v[1]} for k, v in checks.items()}}
    with open(os.path.join(OUT, "gate.json"), "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, indent=2)
    with mlflow.start_run(run_id=meta["run_id"]):
        mlflow.set_tag("gate", "pass" if ok else "fail")
        if champ_f1 is not None:
            mlflow.log_metric("champion_f1", champ_f1)
    for k, (p, d) in checks.items():
        print(f"  {'✔' if p else '✘'} {k}: {d}")
    print("✔ 게이트 통과" if ok else "✘ 게이트 탈락 — 등록·배포하지 않는다(운영 모델 유지)")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()

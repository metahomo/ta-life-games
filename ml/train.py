"""③ 모델 학습 — 학습셋으로만 fit, 얼린 시험셋으로 지표, MLflow run 1건(파라미터·지표·data_hash·git_sha·모델).

산출: data/out/candidate.json (API 가 읽는 형식) · data/out/candidate.meta.json (run_id·지표)
게이트 판정은 evaluate.py 가 한다(학습과 판정을 섞지 않는다).
"""
from __future__ import annotations

import csv
import json
import os
import subprocess
import time

import mlflow
import mlflow.sklearn
from sklearn.metrics import accuracy_score, f1_score

from model import build, dumps, export, latency_p95_ms

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "out")
EXPERIMENT = os.environ.get("MLFLOW_EXPERIMENT", "ta-life-games")  # 계약 ml.mlflow.experiment
# 알고리즘은 ALGO 로 고른다(lr 기본 · nb 비교). 평가 기준(시험셋·게이트)은 그대로 둔다
ALGOS = {
    "lr": {"algo": "lr", "ngram_min": 1, "ngram_max": 3, "min_df": 1, "sublinear_tf": True, "C": 10.0},
    "nb": {"algo": "nb", "ngram_min": 1, "ngram_max": 3, "min_df": 1, "sublinear_tf": True, "alpha": 0.1},
}
PARAMS = ALGOS[os.environ.get("ALGO", "lr")]


def load(name: str) -> tuple[list[str], list[str]]:
    with open(os.path.join(ROOT, "data", name), encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    return [r["text"] for r in rows], [r["label"] for r in rows]


def git_sha() -> str:
    try:
        sha = subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, text=True).strip()
        dirty = subprocess.run(["git", "diff", "--quiet", "HEAD", "--", "ml", "data/raw", "content/scenarios"], cwd=ROOT).returncode != 0
        return sha + ("-dirty" if dirty else "")
    except Exception:
        return "none"


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    data = json.load(open(os.path.join(ROOT, "data", "DATA.json"), encoding="utf-8"))
    Xtr, ytr = load("train.csv")
    Xte, yte = load("test.csv")
    sha = git_sha()

    mlflow.set_experiment(EXPERIMENT)
    t0 = time.time()
    with mlflow.start_run(run_name=f"tfidf-{PARAMS['algo']}-{data['data_hash']}") as run:
        pipe = build(PARAMS).fit(Xtr, ytr)
        train_sec = time.time() - t0
        pred = pipe.predict(Xte)
        metrics = {
            "f1": float(f1_score(yte, pred, average="macro")),  # 계약 ml.gate.metric = f1 (macro)
            "accuracy": float(accuracy_score(yte, pred)),
            "train_seconds": train_sec,
            "n_train": len(Xtr), "n_test": len(Xte),
        }
        for lab in sorted(set(yte)):
            metrics[f"f1_{lab}"] = float(f1_score(yte, pred, labels=[lab], average="macro"))
        meta = {"run_id": run.info.run_id, "data_hash": data["data_hash"], "git_sha": sha, "params": PARAMS}
        m = export(pipe, {"model": EXPERIMENT, **meta})
        metrics["p95_ms"] = latency_p95_ms(m, Xte)
        body = dumps(m)
        metrics["model_kb"] = len(body.encode()) / 1024

        mlflow.log_params(PARAMS)
        mlflow.log_metrics(metrics)
        mlflow.set_tags({"data_hash": data["data_hash"], "git_sha": sha, "train_sha8": data["train"]["sha8"], "test_sha8": data["test"]["sha8"]})
        path = os.path.join(OUT, "candidate.json")
        with open(path, "w", encoding="utf-8") as f:
            f.write(body)
        mlflow.log_artifact(path, artifact_path="export")
        mlflow.sklearn.log_model(pipe, name="model", input_example=Xte[:2])
        with open(os.path.join(OUT, "candidate.meta.json"), "w", encoding="utf-8") as f:
            json.dump({**meta, "metrics": metrics}, f, ensure_ascii=False, indent=2)
    print(f"✔ 학습 run {run.info.run_id[:8]}  f1 {metrics['f1']:.3f} · 정확도 {metrics['accuracy']:.3f} · p95 {metrics['p95_ms']:.2f}ms · {metrics['model_kb']:.0f}KB · {train_sec:.1f}s")


if __name__ == "__main__":
    main()

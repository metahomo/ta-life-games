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
# 후보 알고리즘. 무엇을 학습할지는 ① ALGO 환경변수 ② make select 결과(data/out/select.json, 검증 세트 기준) ③ lr 순.
# 시험셋(얼림)은 고르는 데 쓰지 않는다 — 게이트(evaluate.py)에서 한 번만 본다.
ALGOS = {
    "lr": {"algo": "lr", "analyzer": "char_wb", "ngram_min": 1, "ngram_max": 3, "min_df": 1, "sublinear_tf": True, "C": 10.0},
    "nb": {"algo": "nb", "analyzer": "char_wb", "ngram_min": 1, "ngram_max": 3, "min_df": 1, "sublinear_tf": True, "alpha": 0.1},
    # 단어 단위(띄어쓰기로 나눈 두 글자 이상 낱말·두 낱말 묶음) — 글자 단위와 비교하는 후보
    "word": {"algo": "lr", "analyzer": "word", "ngram_min": 1, "ngram_max": 2, "min_df": 1, "sublinear_tf": True, "C": 10.0},
}


def chosen() -> tuple[str, str]:
    if os.environ.get("ALGO"):
        return os.environ["ALGO"], "ALGO 지정"
    p = os.path.join(OUT, "select.json")
    if os.path.exists(p):
        return json.load(open(p, encoding="utf-8"))["best"], "make select(검증 세트)"
    return "lr", "기본값"


NAME, WHY = chosen()
PARAMS = ALGOS[NAME]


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
    Xva, yva = load("val.csv")
    Xre, yre = load("recent.csv")
    sha = git_sha()

    mlflow.set_experiment(EXPERIMENT)
    t0 = time.time()
    with mlflow.start_run(run_name=f"{NAME}-{data['data_hash']}") as run:
        # ① 고르기 점수: 학습셋만으로 학습한 모델을 검증 세트로 잰다(검증 세트를 학습에 넣은 뒤에는 그 세트로 잴 수 없다)
        val_f1 = float(f1_score(yva, build(PARAMS).fit(Xtr, ytr).predict(Xva), average="macro"))
        # ② 최종 모델: 알고리즘을 고른 뒤 학습셋 + 검증 세트를 합쳐 다시 학습한다. 시험셋·최신 세트는 계속 떼어 둔다
        t0 = time.time()
        pipe = build(PARAMS).fit(Xtr + Xva, ytr + yva)
        train_sec = time.time() - t0
        pred = pipe.predict(Xte)
        metrics = {
            "f1": float(f1_score(yte, pred, average="macro")),  # 계약 ml.gate.metric = f1 (macro)
            "accuracy": float(accuracy_score(yte, pred)),
            "train_seconds": train_sec,
            "n_train": len(Xtr) + len(Xva), "n_test": len(Xte), "n_val": len(Xva), "n_recent": len(Xre),
            "val_f1": val_f1,  # 고르기 기준(학습셋만으로 학습한 모델)
        }
        if Xre:  # 최신 데이터 평가(보고용)
            metrics["recent_f1"] = float(f1_score(yre, pipe.predict(Xre), average="macro"))
        for lab in sorted(set(yte)):
            metrics[f"f1_{lab}"] = float(f1_score(yte, pred, labels=[lab], average="macro"))
        meta = {"run_id": run.info.run_id, "data_hash": data["data_hash"], "git_sha": sha, "params": PARAMS,
                "candidate": NAME, "split_seed": data["seed"]}
        m = export(pipe, {"model": EXPERIMENT, **meta})
        metrics["p95_ms"] = latency_p95_ms(m, Xte)
        body = dumps(m)
        metrics["model_kb"] = len(body.encode()) / 1024

        mlflow.log_params({**PARAMS, "candidate": NAME, "chosen_by": WHY, "split_seed": data["seed"], "fit_on": "train+val"})
        mlflow.log_metrics(metrics)
        mlflow.set_tags({"data_hash": data["data_hash"], "git_sha": sha, "train_sha8": data["train"]["sha8"], "test_sha8": data["test"]["sha8"],
                         "val_sha8": data["val"]["sha8"], "recent_sha8": data["recent"]["sha8"], "stage": "train"})
        path = os.path.join(OUT, "candidate.json")
        with open(path, "w", encoding="utf-8") as f:
            f.write(body)
        mlflow.log_artifact(path, artifact_path="export")
        mlflow.sklearn.log_model(pipe, name="model", input_example=Xte[:2])
        with open(os.path.join(OUT, "candidate.meta.json"), "w", encoding="utf-8") as f:
            json.dump({**meta, "metrics": metrics}, f, ensure_ascii=False, indent=2)
    print(f"✔ 학습 {NAME}({WHY}) run {run.info.run_id[:8]}  val_f1 {metrics['val_f1']:.3f} · 시험 f1 {metrics['f1']:.3f} · 정확도 {metrics['accuracy']:.3f} · p95 {metrics['p95_ms']:.2f}ms · {metrics['model_kb']:.0f}KB · {train_sec:.1f}s")


if __name__ == "__main__":
    main()

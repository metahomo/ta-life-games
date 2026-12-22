"""모델 고르기 — 후보 알고리즘을 학습셋으로 학습하고 «검증 세트» 로만 비교한다(시험셋은 보지 않는다).

결과: data/out/select.json {best, scores} · MLflow 에 후보마다 run(tag stage=select) 하나씩.
train.py 는 ALGO 를 따로 주지 않으면 여기서 고른 best 를 학습한다. 최종 합격 여부는 게이트(evaluate.py, 시험셋)가 정한다.
"""
from __future__ import annotations

import json
import os

import mlflow
from sklearn.metrics import f1_score

from model import build
from train import ALGOS, EXPERIMENT, OUT, ROOT, load


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    data = json.load(open(os.path.join(ROOT, "data", "DATA.json"), encoding="utf-8"))
    Xtr, ytr = load("train.csv")
    Xva, yva = load("val.csv")
    mlflow.set_experiment(EXPERIMENT)
    scores = {}
    for name, params in ALGOS.items():
        with mlflow.start_run(run_name=f"select-{name}-{data['data_hash']}"):
            f1 = float(f1_score(yva, build(params).fit(Xtr, ytr).predict(Xva), average="macro"))
            mlflow.log_params({**params, "candidate": name, "split_seed": data["seed"]})
            mlflow.log_metric("val_f1", f1)
            mlflow.set_tags({"stage": "select", "data_hash": data["data_hash"], "val_sha8": data["val"]["sha8"]})
        scores[name] = round(f1, 4)
    best = max(scores, key=lambda k: (scores[k], k == "lr"))  # 같으면 기존 lr
    json.dump({"best": best, "scores": scores, "data_hash": data["data_hash"], "metric": "val_f1(macro)"},
              open(os.path.join(OUT, "select.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print("✔ 고르기(검증 세트 " + str(data["val"]["n"]) + "문장): " + " · ".join(f"{k} {v:.3f}" for k, v in sorted(scores.items(), key=lambda x: -x[1])) + f" → {best}")


if __name__ == "__main__":
    main()

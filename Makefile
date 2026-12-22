# ta-life-games — CT 사슬(Kubeflow 대체). 계약 ml.pipeline = "make pipeline"
#   make pipeline   prepare → train → evaluate(게이트) → promote(챔피언·models/ 갱신)
#   make mlflow     MLflow 서버(127.0.0.1:5207, pm2 p7-mlflow) 켜기
# 파이썬은 camp 공용 가상환경(mlflow 3.18 · scikit-learn)을 쓴다 — 각자 설치하지 않는다.
PY ?= /Users/Shared/camp/mlflow-venv/bin/python
export MLFLOW_TRACKING_URI ?= http://127.0.0.1:5207
export MLFLOW_DISABLE_AGENT_HINT = 1
MLFLOW_HOME ?= $(HOME)/ta-life-games-mlflow

.PHONY: pipeline prepare train evaluate promote mlflow
pipeline: prepare train evaluate promote

prepare:
	cd ml && $(PY) -I prepare.py
train:
	cd ml && $(PY) train.py
evaluate:
	cd ml && $(PY) evaluate.py
promote:
	cd ml && $(PY) promote.py

mlflow:
	mkdir -p $(MLFLOW_HOME)/artifacts
	pm2 describe p7-mlflow >/dev/null 2>&1 || pm2 start /Users/Shared/camp/mlflow-venv/bin/mlflow --name p7-mlflow --interpreter none -- \
	  server --host 127.0.0.1 --port 5207 --workers 1 \
	  --backend-store-uri sqlite:///$(MLFLOW_HOME)/mlflow.db --artifacts-destination $(MLFLOW_HOME)/artifacts
	pm2 save >/dev/null 2>&1 || true

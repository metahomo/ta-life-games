# ta-life-games — CT 사슬(Kubeflow 대체). 계약 ml.pipeline = "make pipeline"
#   make pipeline   prepare → select(검증 세트로 고르기) → train → evaluate(게이트, 시험셋) → register(candidate, 승인 대기)
#   make approve V=<판> BY=<승인자> NOTE='<근거>'   사람의 운영 승인 → champion·models/ 갱신·승인 기록(manifests/approvals)
#   make rollback-model V=<판> BY=<이름>           champion 을 옛 판으로(기록 남김)
#   make champion-file                            지금 champion 모델 파일만 models/ 로(코드만 바뀐 판)
#   make mlflow     MLflow 서버(127.0.0.1:5207, pm2 p7-mlflow) 켜기
# 파이썬은 camp 공용 가상환경(mlflow 3.18 · scikit-learn)을 쓴다 — 각자 설치하지 않는다.
PY ?= /Users/Shared/camp/mlflow-venv/bin/python
export MLFLOW_TRACKING_URI ?= http://127.0.0.1:5207
export MLFLOW_DISABLE_AGENT_HINT = 1
MLFLOW_HOME ?= $(HOME)/ta-life-games-mlflow

.PHONY: pipeline prepare select train evaluate register approve rollback-model champion-file mlflow
pipeline: prepare select train evaluate register

prepare:
	cd ml && $(PY) -I prepare.py
train:
	cd ml && $(PY) train.py
evaluate:
	cd ml && $(PY) evaluate.py
select:
	cd ml && $(PY) choose.py
register:
	cd ml && $(PY) register.py
approve:
	@[ -n "$(V)" ] && [ -n "$(BY)" ] || { echo "사용법: make approve V=<판> BY=<승인자> NOTE='<근거>'"; exit 2; }
	cd ml && $(PY) approve.py "$(V)" "$(BY)" "$(NOTE)"
rollback-model:
	@[ -n "$(V)" ] && [ -n "$(BY)" ] || { echo "사용법: make rollback-model V=<판> BY=<이름>"; exit 2; }
	cd ml && $(PY) approve.py --rollback "$(V)" "$(BY)" "$(NOTE)"
champion-file:
	cd ml && $(PY) approve.py --fetch-champion

mlflow:
	mkdir -p $(MLFLOW_HOME)/artifacts
	pm2 describe p7-mlflow >/dev/null 2>&1 || pm2 start /Users/Shared/camp/mlflow-venv/bin/mlflow --name p7-mlflow --interpreter none -- \
	  server --host 127.0.0.1 --port 5207 --workers 1 \
	  --backend-store-uri sqlite:///$(MLFLOW_HOME)/mlflow.db --artifacts-destination $(MLFLOW_HOME)/artifacts
	pm2 save >/dev/null 2>&1 || true

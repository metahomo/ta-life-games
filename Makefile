# ta-life-games — CT 사슬(Kubeflow 대체). 계약 ml.pipeline = "make pipeline"
#   make pipeline   prepare → select(검증 세트로 고르기) → train → evaluate(게이트, 시험셋) → register(candidate, 승인 대기)
#   make approve V=<판> BY=<승인자> NOTE='<근거>'   사람의 운영 승인 → champion·models/ 갱신·승인 기록(manifests/approvals)
#   make rollback-model V=<판> BY=<이름>           champion 을 옛 판으로(기록 남김)
#   make champion-file                            지금 champion 모델 파일만 models/ 로(코드만 바뀐 판)
#   make image-model   (이미지 빌드 안에서만) 학습한 모델이 승인된 champion 과 같은지 보고 models/ 로 내보냄
#   make baseline   기준선 B0·누수 점검(읽기만)      make test-ml   게이트·데이터 규칙 시험
#   make seed-data   문장 틀(data/seed/templates.yaml)로 시드 문장 만들기 — 같은 seed 면 늘 같은 결과
#   make data-release BY=<승인자> [FILE=<csv>]   데이터가 바뀌면 학습→게이트→승인→판 올림→push 를 한 번에(배포는 GitLab deploy ▶)
#   make real-intake FILE=<csv> · real-status · real-freeze · real-eval   실제 사람 문장(비공개, data/real) 받기·라벨 현황·시험용 얼리기·채점
#   make challenge  도전 시험(data/challenge.csv)으로 운영 모델과 새 후보 비교 — 보고용, 게이트 아님
#   make verify     운영 확인: 판·모델·데이터 해시·DB(읽기만)
#   make deploy V=<판>    러너가 지은 이미지로 api·web 교체(평소에는 GitLab deploy ▶ 를 쓴다)
#   make rollback   api·web 을 바로 앞 판으로. DB 스키마·MLflow champion·Secret 은 되돌아가지 않는다
#   make mlflow     MLflow 서버(127.0.0.1:5207, pm2 p7-mlflow) 켜기
# 파이썬은 camp 공용 가상환경(mlflow 3.18 · scikit-learn)을 쓴다 — 각자 설치하지 않는다.
PY ?= /Users/Shared/camp/mlflow-venv/bin/python
export MLFLOW_TRACKING_URI ?= http://127.0.0.1:5207
export MLFLOW_DISABLE_AGENT_HINT = 1
MLFLOW_HOME ?= $(HOME)/ta-life-games-mlflow

NS ?= pioneer7
URL ?= https://p7.axcamp.com

.PHONY: challenge real-intake real-status real-freeze real-eval
.PHONY: seed-data data-release image-model baseline test-ml verify deploy rollback
.PHONY: pipeline prepare select train evaluate register approve rollback-model champion-file mlflow
pipeline: prepare select train evaluate register

prepare:
	cd ml && $(PY) prepare.py
train:
	cd ml && $(PY) train.py
evaluate:
	cd ml && $(PY) evaluate.py
select:
	cd ml && $(PY) choose.py
image-model:
	cd ml && $(PY) bake.py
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

baseline:
	cd ml && $(PY) baseline.py
test-ml:
	cd ml && $(PY) -m unittest -q test_ml
seed-data:
	cd ml && $(PY) gen_synth.py
data-release:
	@BY="$(BY)" FILE="$(FILE)" NOTE="$(NOTE)" PUSH="$(or $(PUSH),1)" bash deploy/data-release.sh
challenge:
	@cd ml && $(PY) challenge.py
real-intake:
	@[ -n "$(FILE)" ] || { echo "사용법: make real-intake FILE=<csv 절대경로>"; exit 2; }
	@cd ml && $(PY) real_data.py intake "$(abspath $(FILE))"
real-status real-freeze real-eval:
	@cd ml && $(PY) real_data.py $(@:real-%=%)
verify:
	@python3 deploy/verify.py "$(URL)" $(V)
deploy:
	@[ -n "$(V)" ] || { echo "사용법: make deploy V=<판>  (예: V=v12, 러너가 이미 지은 판만)"; exit 2; }
	kubectl -n $(NS) set image deploy/ta-life-games-api api=pioneer7/ta-life-games-api:$(V)
	kubectl -n $(NS) set image deploy/ta-life-games-web web=pioneer7/ta-life-games-web:$(V)
	kubectl -n $(NS) annotate deploy/ta-life-games-api deploy/ta-life-games-web --overwrite kubernetes.io/change-cause="$(V) make deploy"
	kubectl -n $(NS) rollout status deploy/ta-life-games-api --timeout=180s
	kubectl -n $(NS) rollout status deploy/ta-life-games-web --timeout=120s
	@python3 deploy/verify.py "$(URL)" $(V)
rollback:
	kubectl -n $(NS) rollout undo deploy/ta-life-games-api
	kubectl -n $(NS) rollout undo deploy/ta-life-games-web
	kubectl -n $(NS) rollout status deploy/ta-life-games-api --timeout=180s
	kubectl -n $(NS) rollout status deploy/ta-life-games-web --timeout=120s
	@curl -fsS "$(URL)/api/health"; echo

mlflow:
	mkdir -p $(MLFLOW_HOME)/artifacts
	pm2 describe p7-mlflow >/dev/null 2>&1 || pm2 start /Users/Shared/camp/mlflow-venv/bin/mlflow --name p7-mlflow --interpreter none -- \
	  server --host 127.0.0.1 --port 5207 --workers 1 \
	  --backend-store-uri sqlite:///$(MLFLOW_HOME)/mlflow.db --artifacts-destination $(MLFLOW_HOME)/artifacts
	pm2 save >/dev/null 2>&1 || true

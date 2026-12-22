# Mlops 실습 인프라 — ta-life-games 프로젝트 범위

- 작성: 2026-12-22 · 근거: `design/MLOps 종합 실습 RoadMap.pdf` 4쪽(네 요건), `design/CICDCT_MLOps_종합_실습.md`(설계 도면 A~F), `.abc/deploy.yaml`(배포 계약 v1)
- 범위 한 줄: **DDBM 실습 시뮬레이터(웹·API) + 한 문장의 자아상태 7종(CP·NP·A·FC·NC·AC·RC) 분류 모델**을, camp-host 의 k8s namespace `pioneer7` 에서 코드·데이터·모델이 바뀌어도 끊김 없이 운영한다.
- 값(앱 이름·포트·이미지·namespace)은 계약 `.abc/deploy.yaml` 이 정본이다. 이 문서는 그 값을 새로 짓지 않는다.

## 0. 실습 환경의 제약과 대체 경로

| 지침이 가정한 것 | camp-host 실제 | 이 프로젝트의 대체 |
|---|---|---|
| GitLab push → Runner 가 docker build | GitLab 푸시가 막혀 있음(인증 거부). 학생 계정은 docker 불가, 레지스트리 없음 | `.gitlab-ci.yml` 은 준비해 두고(미실행), 실제 운영은 **릴리스 폴더** 방식: 공용 이미지 `node:22-alpine`·`nginx-unprivileged` 에 판 폴더 `~/ta-life-games-releases/<판>` 을 hostPath 읽기 전용으로 붙인다 |
| 이미지 digest | 레지스트리 없음 | 판 폴더 **내용 해시**(`content_hash`) + 만든 뒤 쓰기 금지 |
| Kubeflow Pipelines | 없음 | `make pipeline`(계약 `ml.pipeline`) 이 같은 사슬을 돈다 |
| MLflow | 공용 venv(MLflow 3.18) | pm2 `p7-mlflow`, 127.0.0.1:5207(계약 `ml.mlflow.host_port`) |

## 1. 코드 — 설계 도면을 따른 컨테이너 서비스

- 앱 두 개(계약 `apps`): web `frontend/`(컨테이너 8080, host 9507, health `/`), api `backend/`(컨테이너 8000, host 9527, health `/health`). 둘 다 `0.0.0.0` 에서 듣는다.
- 이미지 판: `frontend/Dockerfile`·`backend/Dockerfile`(계약 이미지 이름 `pioneer7/ta-life-games-{web,api}`). 릴리스 폴더 판: `deploy/release.sh` → `deploy/k8s/*.yaml`.
- 구현은 speckit 산출물(`specs/001-ddbm-practice-simulator/` spec·plan·tasks)을 따른다.
- 모델 관련 API: `POST /api/predict`(한 문장), `POST /api/predict/batch`(최대 50문장), `/health`(판·모델 판·데이터 해시).
- **코드만 바뀐 판(C)은 다시 학습하지 않는다.** 지금 champion 모델 파일을 그대로 싣는다(R2 증거: MLflow run 수 불변).

## 2. 데이터 — 학습 데이터를 파드의 `/data` 에

- 원천: `data/raw/*.csv`(AI(Claude)가 만든 합성 문장, 실존 인물·개인정보 없음) + `content/scenarios/*.yaml` 의 장면 선택지.
- `ml/prepare.py`: 정규화 → 중복 제거(같은 문장에 다른 라벨이면 중단) → 나누기 → `data/DATA.json`(건수·라벨 분포·sha256 앞 8자·`data_hash`·seed 2612).
  - `test.csv` 고정 시험셋(라벨별 20%, 한 번 만들면 얼림) — **최종 게이트에만** 쓴다.
  - `val.csv` 검증 세트(나머지의 15%) — **모델 고르기**(`make select`)에만 쓴다.
  - `recent.csv` 최신 데이터 평가 세트(가장 최근 원천 파일의 20%) — 보고용.
  - 배정은 «seed + 문장» 해시로 정해 데이터가 늘어도 이미 배정된 문장은 자리를 바꾸지 않는다.
- 파드에 싣기: 릴리스 폴더의 `data/`(DATA.json·train·val·test·recent)를 api 파드 **`/data` 에 읽기 전용 볼륨**으로 붙인다(이미지 판은 `COPY … /data/`). 판 폴더 안에 있어 판과 함께 바뀌고 `rollout undo` 로 함께 되돌아간다.
- `/health` 의 `data_hash`(파드 `/data` 의 스냅샷)와 `model_data_hash`(모델이 학습한 데이터)로 운영 중 대조한다. 둘이 다르면 «새 데이터는 들어왔지만 그 데이터의 모델은 아직 승인 전»이라는 뜻이다.

## 3. 모델 — 학습·게이트·등록·승인·champion·rollout

사슬(`make pipeline`): `prepare → select → train → evaluate(게이트) → register`

| 단계 | 하는 일 | 기록 |
|---|---|---|
| select | 후보(lr·nb·word)를 학습셋으로 학습, **검증 세트 F1** 로 고른다 | MLflow run(tag stage=select) |
| train | 고른 후보 학습(`ml/train.py`), JSON 내보내기(API 가 같은 계산) | params·metrics(f1·val_f1·recent_f1·p95·크기)·tags(data_hash·git_sha·split_seed) |
| evaluate | 게이트: F1(macro) ≥ 0.8(계약 `ml.gate`) · champion 이상(`vs_champion`) · p95 ≤ 150ms · 50MB 이하 · 내보내기 대조 오차 < 1e-4 | `data/out/gate.json`, tag gate=pass/fail. 미달이면 exit 1 — 등록·배포 없음 |
| register | 통과 후보를 등록 모델 `ta-life-games` 의 새 판으로, alias **candidate** | 등록은 운영 승인이 아니다 |
| approve | **사람이** `make approve V=<판> BY=<승인자> NOTE=<근거>` | alias **champion** 이동, `models/ta-life-games.json` 갱신, 승인 기록 `manifests/approvals/` |

- 모델 되돌리기: 레지스트리는 `make rollback-model V=<판> BY=<이름>`, 운영은 옛 릴리스로 `rollout undo`(판 폴더 = 그때의 모델 파일).
- RoadMap 요건 3(«이미지 생성 때 train.py 로 즉시 학습»)의 반영: GitLab 경로에서는 `ct` 작업이 학습·게이트·등록을 하고, 사람이 `approve`(manual)를 누른 뒤에만 `build` 가 승인된 모델을 이미지에 굽는다. 계약 `deploy.mode: manual` 과 설계 MD 의 «승인형 Continuous Delivery» 를 함께 지키기 위해 «학습 즉시 배포» 대신 «학습 즉시 게이트, 승인 후 배포» 로 했다.
- 게이트 수치는 계약 값을 따른다(설계 MD 의 F1 0.88·p95 200ms 는 감성분석 예시의 교육용 기준).

## 4. kubectl — namespace 안에서 파드 단위 무중단

- namespace `pioneer7` 만 쓴다. Deployment `ta-life-games-web`·`ta-life-games-api`, Service 같은 이름, web Service 에 `tunnel=on`.
- 무중단: `RollingUpdate maxSurge 1 / maxUnavailable 0`, readiness(api `/health` — DB·분류기 중 하나라도 없으면 503 → 새 파드가 손님을 받지 않음), `preStop sleep 5`.
- 판 바꾸기: 파드 템플릿의 `release` 라벨과 판 폴더 경로가 바뀌어 rollout 이 일어난다. `kubernetes.io/change-cause` 에 판을 적는다.
- 배포(`deploy/deploy-local.sh`, 사람이 실행): apply → rollout status → 파드 안 `/api/health`(판·모델 판) → `POST /api/predict` 실제 예측. 실패하면 **자동 `rollout undo`** 후 되돌린 판을 다시 확인.
- 자원(계약 `resources`): 요청 메모리 1Gi, 상한 2Gi, CPU 1. DB 접속값은 Secret `abc-db` 에만 있다.
- 끊김 측정: `deploy/probe.sh` (교체 중 비-200 수).

## 5. 변경 유형별 경로 (설계 MD 도면 B)

| 바뀐 것 | 경로 | 증거 |
|---|---|---|
| C 코드만 | 시험 → 릴리스(지금 champion 모델) → 배포 | MLflow run 수 그대로 |
| D 데이터 | `make pipeline` → 게이트 → 등록 → 승인 → 릴리스 → 배포 | data_hash 변화, 게이트 기록, 승인 기록 |
| M 모델·알고리즘 | 위와 같음(후보 추가 후 select) | select 비교, 게이트 기록 |
| 장애 | 자동 또는 수동 `rollout undo` | rollout history, 끊김 측정 |

## 6. 계보·기록

- 릴리스 manifest `manifests/releases/<판>.yaml`(판 폴더의 `MANIFEST.yaml` 과 같음): code_commit · content_hash(digest 대체) · model_version · mlflow_run_id · training_commit · model_data_hash · data_snapshot_hash · split_seed · 알고리즘 · 평가 · 승인.
- 릴리스 기록표: `deploy/RELEASES.md`.

# 릴리스 기록표 (R1~)

한 줄 = 코드 sha + 내용 해시 + (모델 run) + 판. 판 폴더: `~/ta-life-games-releases/<판>/RELEASE.json`.

| 릴리스·변화 | 코드 · 내용 해시 | 모델 · 판 | 게이트 · 배포/롤백 | 증거 |
|---|---|---|---|---|
| R1 기준선 (2026-12-22) | 317d1f2 · b57fd87d | 판정 LLM gemma3:4b (재학습 모델 없음) · v1 | 시험 29건·타입검사·빌드 통과 → 배포(수동) | 파드 /health `ok`(DB·모델), 도메인 200 |
| R1 무중단 확인 | — | v1 | rollout restart 중 0.2초 간격 요청 80건, 비-200 **0** | 이 문서 |
| R1 되돌리기 확인 | 04437da · b57fd87d | v2 → undo → v1 | `rollout undo` 성공, /health version v2→v1 | `rollout history`: 1 v1 · 3 v2 · 4 v1 |
| R1 모델 기준선 M1 (D1) | 1f00264 · 데이터 125eed6f | MLflow `ta-life-games` v1 → v2 (같은 데이터, 커밋 뒤 재실행) · 릴리스 v3 | 게이트 통과: f1 0.907 ≥ 0.8, 챔피언 v1 0.907 이상, p95 1.25ms, 500KB, 내보내기 대조 오차 5e-7 → 승격 → 배포 | MLflow run 7188b0fc·9fb0570e, `/health` model_version `ta-life-games@v2` |
| (운영) 릴리스 v3 | 1f00264 · d50e2eca | 모델 @v2 · v3 | 배포 | 도메인 version v3, 파드 안 /api/predict p95 48ms |
| **R2 CODE** — POST /api/predict/batch | 31efd76 · D1(125eed6f) | 모델 @v2 그대로(재학습 없음) · v4 | 시험 36건 통과 → 배포 | MLflow run 수 2 → 2(재학습 없음 증거), 교체 중 비-200 0/15 |
| **R3 DATA** — D2 문장 84개 | 844300b · D2(2c900680) | run ac408461 → @v3 · v5 | 게이트 통과 f1 0.928 ≥ 챔피언 @v2 0.907 → 배포 | 교체 중 비-200 0/17. run 의 git_sha 태그는 `31efd76-dirty`(데이터 커밋 전에 학습) |
| **R4 MODEL** — LR → MultinomialNB | cd13f69 · D2 | run bb1a126b → @v4 · v6 | 게이트 통과 f1 0.936 ≥ 챔피언 @v3 0.928 → 배포 | 교체 중 비-200 0/10. 차이는 시험 81문장 중 1문장 — 확신도 중앙값 0.69 → 0.87(과신 가능성, 지켜볼 것) |
| **R5 장애 대응** — api 설정 오류(모델 파일 경로) | — | 새 파드 0/1 Ready 못 함 → `rollout undo` → v6·@v4 복귀 | readiness 가 막음(옛 파드가 계속 응답) | rollout status 시간 초과로 감지, 로그 `ENOENT …missing.json`, 비-200 0/225(도메인 60 + 로컬 중계 165), history 10 → 11 |
| 현재 | cd13f69 · baca2583 | 모델 ta-life-games@v4(NB) · v6 | 운영 | 도메인 version v6 · classifier ok |

## 배포 경로 (2026-12-22 기준)

- GitLab(192.168.0.5) push 가 막혀 러너 빌드(`.gitlab-ci.yml`)를 못 쓴다 → **릴리스 폴더 판**으로 배포한다.
  - `deploy/release.sh` → `~/ta-life-games-releases/<VERSION>/` (리눅스 arm64·musl 의존성, 읽기 전용, 같은 판 재생성 금지)
  - `deploy/deploy-local.sh [판]` → `deploy/k8s/*.yaml` (공용 이미지 node:22-alpine·nginx-unprivileged + hostPath)
  - 이름·포트·health·Secret 은 계약과 같고 **이미지 이름만 계약과 다르다**(`pioneer7/ta-life-games-*` 는 러너가 생기면 `k8s/*.yaml`·CI 로).
- 도메인 전환: `deploy/route-k8s.sh` (camp `abc-route k8s` 가 pm2 7.1 의 `--min-uptime` 미지원으로 실패해서 대체), 되돌림 `abc-route host`.
## 측정 도구

- `deploy/probe.sh start|stop <이름>` — 0.2초 간격 도메인 /api/health, 상태코드·판 기록, 비-200 수 요약. 도메인 경유는 요청이 느려(1~3초) 표본이 적다 → R5 는 로컬 중계(127.0.0.1:9507)로도 쟀다.

## CT 사슬 (`make pipeline`, Kubeflow 대체)

prepare(중복 제거·층화 분할·시험셋 동결·해시) → train(MLflow run) → evaluate(게이트, 미달 exit 1) → promote(champion·`models/`)
- 데이터: `data/raw/*.csv`(직접 쓴 문장) + 장면 선택지. 기록 `data/DATA.json`. 시험셋 `data/test.csv` 는 얼림.
- MLflow: pm2 `p7-mlflow` 127.0.0.1:5207 (보기: `ssh -N -L 5207:127.0.0.1:5207 pioneer7@<camp-host>` → http://localhost:5207)
- C·D·M 변화: 코드만(C) → `release.sh`·`deploy-local.sh` 만(재학습 없음, run 수 그대로) / 데이터(D)·모델(M) → `make pipeline` 먼저.
- 참고: run 9fb0570e 의 git_sha 태그는 커밋을 고치기(__pycache__ 제외) 전 sha 다 — 코드 내용은 1f00264 와 같다.

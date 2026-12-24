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
| (운영) 릴리스 v6 | cd13f69 · baca2583 | 모델 @v4(NB) · v6 | 운영 | 도메인 version v6 · classifier ok |
| **후보 탈락 ①** — 검증 세트 도입 후 select → lr | 969a1c6 · D2′(24808a19: train 329 · val 66 · test 81 · recent 10) | run 06bcd7ff, 미등록 | ✘ vs_champion: 시험 f1 0.840 < champion @v4 0.936 (f1_min 0.8 은 통과) | 운영 모델 유지. 원인: 검증·최신 세트를 떼어 학습 문장이 405 → 329 로 줄었다(champion 은 그 문장들로 학습한 모델) |
| **후보 탈락 ②** — 단어 단위(word) | 969a1c6 · D2′ | run e5f23a92, 미등록 | ✘ f1_min 0.572 < 0.8 · ✘ vs_champion | 검증 세트 select 에서도 꼴찌(val 0.493 vs lr 0.781 · nb 0.768) |
| **후보 탈락 ③** — select 후 학습셋+검증 세트로 다시 학습(lr) | (이 커밋) · D2′ | run 2e16d798, 미등록 | ✘ vs_champion: 시험 f1 0.903 < champion @v4 0.936 (f1_min 통과) | 0.840 → 0.903 으로 회복. 학습 문장 395(champion 405). 알고리즘은 검증 세트가 고른 lr — 시험셋을 보고 nb 로 바꾸지 않는다 |
| **자동 되돌리기 훈련** — `DRILL=smoke-fail` | 969a1c6 · v7 | v7 → 예측 확인 실패 → 자동 undo → v6 | deploy-local.sh 가 감지·복구·재확인 | 비-200 0/28 |
| **v7** — /data 스냅샷 · /health data_hash · 운영 주체 실습(마이그레이션 005) · manifest | 969a1c6 · 3b19ad75 | 모델 @v4 그대로 · v7 | 시험 37건 → 배포 → 파드 안 health·predict 확인 | 비-200 0/16. `/health`: data_hash 24808a19 · model_data_hash 2c900680(새 분할의 모델은 아직 없음) |
| **v11 첫 시도** — 확인 시점 결함 | b1ad585 · a8454326 | v7 → v11 → 자동 undo → v7 | 종료 대기 중인 옛 파드가 v7 로 답해 «판이 v11 이 아님» → 자동 되돌리기. deploy-local.sh 가 새 판을 최대 30초 기다리도록 수정 | 비-200 0/28 |
| **v11** — 로그인 잠금을 DB 시계로 비교 · MIGRATE_ON_START(CI smoke 전용) | b1ad585 · a8454326 | 모델 @v4 그대로 · v11 | 시험 37건 → 릴리스 폴더로 배포(GitLab 이미지 아님) → 파드 안·도메인 확인 | 비-200 0/21 |
| **v11 (CI 이미지)** — 같은 커밋을 GitLab 이미지로 다시 배포 | b1ad585 | 모델 @v4 그대로 · v11 | 2026-12-23 09:33 GitLab deploy → 파드 교체 확인. GitLab 경로로 운영에 닿은 첫 배포 | 재지 않음 |
| **v12** — NC 이름 «천진한 어린이» 통일 · GitLab CI 전체 경로 | ff2cdc2 · 파이프라인 #475 | 모델 @v4 그대로 · v12 | 시험 37건 → test·ct·approve·build → 2026-12-23 09:47 deploy → 도메인 `/api/health` v12·DB·모델 ok 확인 | 배포 중에는 재지 않음(배포 뒤 200 5/5) |
| **v13** — gate.yaml·params.yaml 분리, B0·학습시간·시험셋 해시 검사 | 2523f14 · 파이프라인 #485 | 모델 @v4 그대로 · v13 | 시험 37건 + 파이프라인 시험 8건 → test·ct·approve·build → 2026-12-23 10:14 deploy → `make verify` 6항목 ✔ | 배포 중에는 재지 않음 |
| **v14 DATA+MODEL** — 확정 라벨(NC=천진한 어린이)·새 문장 65개 → @v5, 이미지 빌드 안에서 make pipeline | 6ee50f0 · 데이터 8c63a8eb · 파이프라인 #495 | run 3f2cc743 → @v5(LR, 승인 pioneer7) · v14 | 게이트 통과 f1 0.878 ≥ @v4 0.719(새 라벨 기준) → build 안 재현 통과 → 2026-12-23 11:07 deploy → `make verify` 6항목 ✔ | 배포 중에는 재지 않음. 도메인 예측 «우와 저것 좀 봐! 신기하다!» → NC 0.89 |
| **v16 DATA+MODEL** — 시드 84문장(틀 28 × 3, seed 42), `make data-release` 첫 실제 사용, 자동 되돌리기(v15 는 따로 배포하지 않고 여기에 포함) | 8029f72 · 데이터 1a13787b · 파이프라인 #500 | run ea3de5cb → @v6(NB, 승인 pioneer7) · v16 | 게이트 통과 f1 0.892 ≥ @v5 0.878 → 4단계 모두 초록(연구자 확인) → 2026-12-23 12:21 무렵 deploy → `make verify` 6항목 ✔ | 배포 무렵 밖에서 50번 요청, 200 아님 0(교체 전 과정을 덮었는지는 불확실). deploy 로그의 «교체 중 끊김» 값은 아직 받지 못함 |
| **v17 CODE** — api·web 파드 2개, PDB, 마이그레이션 잠금, nginx 연결 재시도 | b7625ff · 데이터 1a13787b(그대로) · 파이프라인 #501 | 모델 그대로 @v6 · v17 | 파이프라인 Passed(2분 50초) → 2026-12-23 deploy → `make verify` 6항목 ✔ · 파드 2/2, 2/2 Ready, 재시작 0 | 배포 뒤 밖에서 30번 요청, 200 아님 0. 교체 중 끊김 값은 아직 받지 못함(deploy 로그) |
| **후보 탈락 ④·⑤** — 새 합성 문장 210개(유형별 30, 라벨 AI 초안·연구자 검토 전) | 미커밋 · 데이터 93ae99f1 | run 38caa994(lr 1~3글자 C10) · run 53a0eb6d(lr 1~2글자 C30, 교차검증 1위), 미등록 | ✘ vs_champion: 시험 f1 0.878 · 0.875 < @v6 0.892 (나머지 6항목 통과). 시험셋은 두 번 봤다 | 도전 시험 98문장(`make challenge`, 합성·라벨 검토 전): @v6 0.652 · ④ 0.680 · ⑤ 0.647, 차이는 모두 오차 안. 교차검증 f1: 옛 문장만 0.763 → 새 문장 포함 0.782(편차 약 0.04). 문장은 `data/draft/` 에 보관, 데이터·설정은 되돌림 |
| **v18 DATA+MODEL** — 연구자가 라벨을 확정한 합성 문장 399개(d4 210 + d5 189) | bbc2c6f · 데이터 ad63fed9 | run b4b6370f → @v7(LR, 설정 그대로, 승인 pioneer7) · v18 · 파이프라인 #513 | 게이트 통과: 시험 f1 0.940 ≥ @v6 0.892. 같은 날 시험셋을 본 것은 ④·⑤ 포함 세 번째 | 도전 시험 98문장: @v6 0.652 → 0.685(차이 95% −0.051~+0.118, 오차 안). 최신 평가 39문장 f1 0.748. #513 은 처음에 21초 만에 실패, 같은 커밋으로 다시 돌려 통과(실패 로그를 받지 못해 원인 미확인, 서버 재부팅 뒤였다). 2026-12-23 배포 → `make verify` 6항목 ✔ · 파드 2/2, 2/2 · 배포 뒤 밖에서 30번 요청, 200 아님 0(교체 중 끊김은 deploy 로그, 미수령) |
| **v20 CODE** — 연구자·운영 주체의 관리 권한과 관리자 게이트 해제를 같게(마이그레이션 006·007). v19 는 따로 배포하지 않고 여기에 포함 | 2012855 · 데이터 ad63fed9(그대로) · 파이프라인 #532 | 모델 그대로 @v7 · v20 | deploy·smoke 초록(연구자 확인) → 2026-12-24 14:27 무렵 배포 → `make verify` 6항목 ✔ · 파드 2/2, 2/2 Ready, 재시작 0 · 로그에 006·007 applied | 배포 뒤 밖에서 30번 요청, 200 아님 0. 교체 중 끊김 값은 아직 받지 못함(deploy 로그). 두 역할로 로그인한 화면은 아직 확인하지 않음. v18 로 되돌려도 더해진 권한은 DB 에 남는다 |
| **도메인 중단** — 중계 `p7-k8s-relay` 가 pm2 에서 멈추고 지워짐 | — | v18 · 파드는 정상 | 2026-12-24 12:27 중단 → 14:13 `abc-route k8s` 로 복구(재배포 없음) | 복구 뒤 밖에서 20번 요청, 200 아님 0. 같은 때 `p7-mlflow` 도 멈췄고 `~/ta-life-games-mlflow` 폴더가 없다. 누가 멈췄는지는 기록에 없음 |
| **MLflow 재설치** — 기록 폴더가 없어져 새로 세움 | — | @v4~@v7 을 git 이력의 `models/champion.json` 에서 복원(run 태그 `restored`·`original_run_id`), champion = @v7 | 2026-12-24 사본에서 pipeline → v8 등록 → 승인 → @v6·@v7 되돌리기 통과 | 되돌린 @v6·@v7 파일이 원본과 같음. 위 표의 옛 run 번호는 새 MLflow 에서 열리지 않는다(`original_run_id` 태그로 찾기). 옛 상세 기록과 @v1~@v3 은 복구 못 함 |
| 현재 | 2012855 | 모델 ta-life-games@v7(LR) · v20 · 파드 api 2, web 2 | 운영 | 승인 `manifests/approvals/ta-life-games-v7.json` |

## 게이트 변경 기록

- 2026-12-23: 게이트 값을 `ml/evaluate.py` 에서 `gate.yaml` 로 옮겼다. f1_min 0.8 · champion 비교 · p95 · 크기는 **그대로**. 기준선 B0 0.2345 초과와 학습 시간 ≤ 120초를 **더했다**(R5 뒤에 추가, 지난 판정 결과는 바뀌지 않음). 시험셋 해시 a13d948b 가 바뀌면 `make prepare` 가 멈춘다.
- 2026-12-23: NC 를 «천진한 어린이» 로 다시 정의하고 연구자가 라벨을 확정해 **시험 문장 81개 중 15개의 라벨을 고쳤다.** test_sha8 a13d948b → 4ddaeebb, 기준선 B0 0.2345 → 0.1937(같은 방법으로 다시 잼). 합격선 0.8 은 그대로다. 문장은 바꾸지 않았다.

## 배포 경로 (2026-12-23 기준)

- **기본: GitLab CI** — `VERSION` 을 올려 push → test 자동 → build 자동(api 는 빌드 안에서 make pipeline) → deploy ▶ → smoke 자동, 실패하면 직전 판으로 자동 되돌리기(v15, `deploy/ci.sh` · `k8s/*.yaml`, 이미지 `pioneer7/ta-life-games-*`).
  - v14 부터 `ct`·`approve` 단계가 없다. 모델 승인은 camp-host 에서 `make approve` 로 하고 `models/champion.json` 을 커밋한다.
  - `VERSION` 을 올리지 않은 push 는 build 가 실패한다(같은 판 이름의 이미지가 이미 있다). `-o ci.skip` 으로 push 하면 점검판 CI 가 «기록 없음» 이 된다.
- **예비: 릴리스 폴더 판** — GitLab 을 못 쓸 때(2026-12-22 까지 쓴 방식).
  - `deploy/release.sh` → `~/ta-life-games-releases/<VERSION>/` (리눅스 arm64·musl 의존성, 읽기 전용, 같은 판 재생성 금지)
  - `deploy/deploy-local.sh [판]` → `deploy/k8s/*.yaml` (공용 이미지 node:22-alpine·nginx-unprivileged + hostPath)
  - 이름·포트·health·Secret 은 계약과 같고 **이미지 이름만 계약과 다르다**(`pioneer7/ta-life-games-*` 는 `k8s/*.yaml`·CI 가 쓴다).
- 도메인 전환: `deploy/route-k8s.sh` (camp `abc-route k8s` 가 pm2 7.1 의 `--min-uptime` 미지원으로 실패해서 대체), 되돌림 `abc-route host`.
## 승인 절차(2026-12-22 도입)

- `make pipeline` 은 등록(alias candidate)까지만 한다. champion·`models/` 는 `make approve V=<판> BY=<승인자> NOTE=<근거>` 로만 바뀌고 `manifests/approvals/` 에 기록이 남는다.
- @v1~@v4 는 도입 전 자동 승격이라 사람 승인 기록이 없다 — manifest 에 그대로 적었다.

## 측정 도구

- `deploy/probe.sh start|stop <이름>` — 0.2초 간격 도메인 /api/health, 상태코드·판 기록, 비-200 수 요약. 도메인 경유는 요청이 느려(1~3초) 표본이 적다 → R5 는 로컬 중계(127.0.0.1:9507)로도 쟀다.

## CT 사슬 (`make pipeline`, Kubeflow 대체)

prepare(중복 제거·층화 분할·시험셋 동결·해시) → train(MLflow run) → evaluate(게이트, 미달 exit 1) → promote(champion·`models/`)
- 데이터: `data/raw/*.csv`(AI(Claude)가 만든 합성 문장) + 장면 선택지. 기록 `data/DATA.json`. 시험셋 `data/test.csv` 는 얼림.
- MLflow: pm2 `p7-mlflow` 127.0.0.1:5207 (보기: `ssh -N -L 5207:127.0.0.1:5207 pioneer7@<camp-host>` → http://localhost:5207)
- C·D·M 변화: 코드만(C) → `release.sh`·`deploy-local.sh` 만(재학습 없음, run 수 그대로) / 데이터(D)·모델(M) → `make pipeline` 먼저.
- 참고: run 9fb0570e 의 git_sha 태그는 커밋을 고치기(__pycache__ 제외) 전 sha 다 — 코드 내용은 1f00264 와 같다.

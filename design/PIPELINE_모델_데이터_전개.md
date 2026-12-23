# 모델·데이터·make pipeline 전개 — ta-life-games

- 작성: 2026-12-23 · 운영 v12 기준 · 틀: 「모델_데이터_Make_pipeline_전개_템플릿」 0~9절
- «측정» = 스크립트가 계산한 값(명령을 함께 적음) · «기록» = `deploy/RELEASES.md` 에 남은 값 · «미확인» = 아직 근거가 없는 칸
- 릴리스 한 줄 = 코드 sha + 데이터 해시 + MLflow run + 이미지 태그

## 0. 팀 정보

| 칸 | 값 |
|---|---|
| pioneer / namespace | pioneer7 |
| 도메인 | p7.axcamp.com |
| 프런트 · 백엔드 포트 | 9507 · 9527 (컨테이너 8080 · 8000) |
| 통로 관문 | 39007 |
| MLflow | 127.0.0.1:5207 · 실험과 등록 모델 이름 `ta-life-games` |

## 1. 서비스에서 모델의 역할

| 칸 | 값 |
|---|---|
| 입력 → 출력 | 한국어 한 문장 → 자아상태 7종(CP·NP·A·FC·NC·AC·RC) 중 하나 + 확률 |
| 흐름 속 위치 | `POST /api/predict`, `/api/predict/batch`. **게임 화면의 판정에는 쓰이지 않는다**(게임은 gemma3:4b 가 판정) |
| 틀리거나 죽었을 때 | 분류기가 없으면 `/health` 의 classifier 가 `missing`. 게임은 분류기와 무관하게 돈다 |
| 재학습되는 모델 | 딱 하나 — 글자 n-gram TF-IDF + 나이브 베이즈(`ta-life-games@v4`) |
| 학습하지 않는 것 | gemma3:4b(판정·상대역 대사), 위기 키워드 규칙. LLM 판정이 실패하면 선택지로 되돌린다 |

| 변화 | 한 문장 |
|---|---|
| CODE | `/api/predict/batch` 추가 (R2) |
| DATA | 문장 84개 추가 (R3) |
| MODEL | 로지스틱 회귀 → 나이브 베이즈 (R4) |

## 2. 모델 선정

- 주 지표: **macro-F1** (7종을 같은 비중으로 평균)
- 기준선 B0: **0.2345** — 문장을 보지 않는 DummyClassifier(stratified, seed 2612). 가장 많은 라벨만 답하면 0.0421. 측정: `make baseline`

| 후보 | 알고리즘 | 고른 이유 | 검증 F1(측정) | 크기 · 학습 시간(측정) |
|---|---|---|---:|---|
| M1 `lr` | 글자 1~3그램 + 로지스틱 회귀 | 적은 데이터에 안정적 | **0.781** | 582KB · 0.1초 |
| M2 `nb` | 글자 1~3그램 + 나이브 베이즈 | 빠르고 단순, 지금 운영 | 0.768 | 585KB · 0.1초 미만 |
| M3 `word` | 낱말 1~2그램 + 로지스틱 회귀 | 글자 단위와 비교 | 0.493 | 재지 않음 |

측정: `make select`·`make train`(2026-12-23, 임시 MLflow). 후보 정의는 `params.yaml`.

| 크기 상한 | 값 | 상태 |
|---|---|---|
| 학습 ≤ 2분 | 0.1초 | ✔ 측정, 게이트가 검사 |
| p95 ≤ 150ms | 1.7ms(모델만) · 48ms(파드 안 API, v3) | ✔ 측정 · 기록 |
| 메모리 ≤ 1Gi | 계약이 요청 1Gi · 상한 2Gi 로 정함 | 계약을 따른다 |
| 이미지 ≤ 1GB | — | 미확인: 이 계정은 docker 를 쓰지 못한다. `build-api` 로그 끝의 크기를 옮겨 적는다 |

**게이트 `gate.yaml`:** F1 ≥ 0.8 · B0 초과 · champion 이상 · p95 ≤ 150ms · 모델 ≤ 50MB · 학습 ≤ 120초 · API 계산과 일치.
앞의 0.8 과 champion 비교, p95, 크기는 R1 전에 정한 값 그대로다. **B0 와 학습 시간 검사는 R5 뒤인 2026-12-23 에 더했다.** 합격선을 낮추지 않았고, 지난 판정의 결과도 바뀌지 않는다.

## 3. 데이터 수집

| 출처 | 방법 | 건수 | 라이선스 | 개인정보 |
|---|---|---:|---|---|
| `data/raw/ego_utterances.csv` | Claude Code 가 문장과 라벨을 함께 생성(합성) | 349 | 미확인 — 정해야 한다 | 실존 인물 정보 없음(기록) |
| `data/raw/ego_utterances_d2.csv` | 위와 같음 | 84 | 미확인 — 정해야 한다 | 위와 같음 |
| `content/scenarios/*.yaml` | 게임 장면의 선택지 | 53 (중복 8 제거 뒤) | 이 프로젝트 | 없음 |

- 합성 기록: 생성 도구 Claude Code(`claude-opus-5-5`), 2026-12-22. **생성 스크립트·시드·문장 틀이 없어 똑같이 다시 만들 수 없다.** 대신 파일을 커밋하고 파일별 해시를 `data/DATA.json` 의 `raw_files` 에 남긴다(ea724a47 · a057405b).
- 수집은 사람이 CI 밖에서 하고, CI 는 커밋된 파일만 쓴다.

## 4. 학습용 데이터 만들기 (`ml/prepare.py`)

| 단계 | 지금 하는 일 |
|---|---|
| 정규화 | 공백 정리. 글자 조각내기는 학습과 API 가 같은 식이고 게이트가 대조한다 |
| 중복 제거 | 8건 제거. 같은 문장에 다른 라벨이면 멈춘다 |
| 라벨 검토 | **아직 — 연구자 검토 전.** `data/review/` 의 «확정 라벨» 이 채워져야 한다 |
| 분할 | 학습 329 · 검증 66 · 시험 81 · 최신 10. 문장 해시로 배정해 데이터가 늘어도 자리가 바뀌지 않는다 |
| 시험셋 동결 | TEST_HASH **a13d948b**. 바뀌면 `make prepare` 가 멈춘다 |
| 기록 | `data/DATA.json`(틀의 MANIFEST.json) · data_hash **24808a19** · seed 2612 |

**틀과 다른 점 — 그룹 단위 분할이 아니다.** 합성할 때 문장 틀 번호를 남기지 않아 묶을 기준이 없고, 시험셋은 이미 얼렸다. 대신 비슷한 문장을 잰다. 측정(`make baseline`): 시험 81문장 중 학습과 똑같은 문장 0, 비슷한 문장(글자 유사도 0.6 이상) 1. 그 문장을 빼도 champion F1 은 0.936 → 0.935 다. 글자 유사도로는 뜻만 비슷한 문장을 찾지 못한다.

## 5. make pipeline

| 틀의 단계 | 우리 명령 | 산출 | 실패하면 | 어디서 |
|---|---|---|---|---|
| 데이터 | `make prepare` | DATA.json, train·val·test·recent.csv | 라벨 충돌·시험셋 변경·계약과 다른 게이트에서 멈춤 | CI `ct` |
| (고르기) | `make select` | select.json | 멈춤 | CI `ct` |
| 학습 | `make train` | candidate.json, MLflow run | 120초 초과면 exit 1 | CI `ct` |
| 게이트 | `make evaluate` | gate.json (틀의 metrics.json) | exit 1 → 등록하지 않음 | CI `ct` |
| 등록 | `make register` | 등록 판(candidate) | 다른 후보의 게이트 결과면 거부 | CI `ct` · camp-host |
| 승인 | `make approve V= BY=` | champion·승인 기록 | 게이트 통과 기록이 없으면 거부 | 사람 ▶ |
| 배포 | GitLab `deploy` ▶ (예비 `make deploy V=`) | 새 파드 | 준비 안 되면 옛 파드 유지 | 사람 ▶ |
| 확인 | `make verify` | 판·모델·데이터·DB 대조 | exit 1 | 손 |
| 되돌리기 | `make rollback` | 앞 판 | — | 손 |

틀과 다르게 둔 것:

- **학습을 이미지 빌드 안에서 하지 않는다.** API 가 Node 라 학습(Python)은 CI `ct` 작업이 하고, 승인된 모델 파일만 이미지에 굽는다.
- **후보가 게이트에서 탈락해도 이미지는 만들어진다.** 그때는 지금 champion 을 싣는다. 코드만 바뀐 판도 내보내야 하기 때문이다. 탈락한 모델이 이미지에 들어가지는 않는다.
- **이미지 태그는 `v12` 와 커밋 sha 두 개다.** 같은 판 이름으로 다른 커밋을 지으면 CI 가 멈춘다.
- **단계마다 늘 다시 돈다.** 파일 시각으로 건너뛰지 않으므로 `.DELETE_ON_ERROR` 가 막으려는 문제(탈락한 결과가 통과로 보임)가 생기지 않는다.

## 6. Kubernetes 전개

| 틀의 필수 항목 | 우리 값 (`k8s/api.yaml`·`web.yaml`) |
|---|---|
| image | `pioneer7/ta-life-games-{api,web}:<판>` |
| imagePullPolicy | IfNotPresent |
| readinessProbe | api `/health`:8000 · web `/`:8080 |
| resources | 요청 1Gi·250m, 상한 2Gi·1 (계약 값) |
| tunnel: "on" | 웹 Service |
| 교체 방식 | maxSurge 1 · maxUnavailable 0 · preStop 5초 |

교체 중 확인: `deploy/probe.sh start <이름>` → 배포 → `deploy/probe.sh stop <이름>`, 비-200 이 0 이어야 한다.
`make rollback` 은 DB 스키마·MLflow champion·Secret 을 되돌리지 않는다. 모델을 함께 되돌렸으면 `make rollback-model V= BY=` 로 맞춘다.

## 7. 릴리스 기록 R1~R5 (기록)

| R | 변화 | 코드 sha | 데이터 해시 | MLflow run | 판 | 게이트 | 결과 |
|---|---|---|---|---|---|---|---|
| R1 | 기준선 C1·D1·M1 | 1f00264 | 125eed6f | 9fb0570e → @v2 | v3 | 통과 0.907 | 배포 |
| R2 | 코드: batch API | 31efd76 | 125eed6f | 그대로(run 수 2 → 2) | v4 | 시험 36건 | 배포 |
| R3 | 데이터: 84문장 | 844300b | 2c900680 | ac408461 → @v3 | v5 | 통과 0.928 | 배포 |
| R4 | 모델: LR → NB | cd13f69 | 2c900680 | bb1a126b → @v4 | v6 | 통과 0.936 | 배포 |
| R4 탈락 ① | 검증 세트 도입, lr | 969a1c6 | 24808a19 | 06bcd7ff | — | ✘ 0.840 | 미배포 |
| R4 탈락 ② | 낱말 단위 | 969a1c6 | 24808a19 | e5f23a92 | — | ✘ 0.572 | 미배포 |
| R4 탈락 ③ | lr, 학습+검증으로 재학습 | f877ced-dirty | 24808a19 | 2e16d798 | — | ✘ 0.903 | 미배포 |
| R5 | 장애(모델 경로 오류) → undo | — | — | — | v6 복귀 | — | 복귀, 비-200 0/225 |

v3~v6 은 릴리스 폴더로 배포한 판이라 GitLab 이미지가 없다. 이후 v12 부터의 기록은 `deploy/RELEASES.md` 에 있다.

## 8. 완료 증거

| 항목 | 증거 | 상태 |
|---|---|---|
| ① 코드 | API 시험 37건 · 파이프라인 시험 8건(`make test-ml`) · `/health` 200 | ✔ |
| ② 데이터 | 파일별 sha256 8자·라벨 분포(`data/DATA.json`) · TEST_HASH a13d948b | ✔ |
| ③ 학습 | MLflow run bb1a126b · data_hash 태그 · 전처리와 모델이 한 파일 | ✔ |
| ④ 이미지 | v12 api `a2ea0f815ed0` · web `13acb6691a6d`, 파이프라인 #475 의 deploy 까지 성공 | △ #475 `smoke` 초록 여부는 화면에서 확인 |
| ⑤ 운영 | rollout·undo 성공(R5) · 교체 중 실패 0(R2~R5, v7, v11) · `make verify` 모두 ✔ | ✔ v12 교체 중에는 재지 않음 |

**아직 빈 칸:** 라벨 검토(4절) · 합성 문장 라이선스(3절) · 이미지 크기(2절) · #475 smoke(8절). 틀의 기준으로는 이 칸들이 채워져야 전개가 끝난 것이다.

읽을 때 주의: 0.936 은 AI 가 붙인 라벨과 같은 정도이고, NC 문장의 라벨은 새 정의(천진한 어린이)와 맞지 않는다. 자세한 내용은 `MODEL_판정모델과_학습데이터.md` 3절.

## 9. 막히면

| 증상 | 할 일 |
|---|---|
| `얼린 시험셋이 바뀌었다` | `git checkout data/test.csv` |
| `게이트 설정 오류` | `gate.yaml` 을 되돌린다. 값을 바꾸려면 DDBM 계약부터 바꾼다 |
| `vs_champion ✘` | 정상적인 탈락이다. 합격선을 낮추지 말고 데이터·모델을 고친다 |
| CI build 에서 `이미 다른 커밋으로` | `VERSION` 을 올려 다시 push |
| `make verify` 의 version ✘ | GitLab 에서 `deploy` ▶ 를 눌렀는지 본다 |
| `missing separator` | Makefile 레시피 줄은 탭으로 시작한다 |

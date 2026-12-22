# 릴리스 기록표 (R1~)

한 줄 = 코드 sha + 내용 해시 + (모델 run) + 판. 판 폴더: `~/ta-life-games-releases/<판>/RELEASE.json`.

| 릴리스·변화 | 코드 · 내용 해시 | 모델 · 판 | 게이트 · 배포/롤백 | 증거 |
|---|---|---|---|---|
| R1 기준선 (2026-12-22) | 317d1f2 · b57fd87d | 판정 LLM gemma3:4b (재학습 모델 없음) · v1 | 시험 29건·타입검사·빌드 통과 → 배포(수동) | 파드 /health `ok`(DB·모델), 도메인 200 |
| R1 무중단 확인 | — | v1 | rollout restart 중 0.2초 간격 요청 80건, 비-200 **0** | 이 문서 |
| R1 되돌리기 확인 | 04437da · b57fd87d | v2 → undo → v1 | `rollout undo` 성공, /health version v2→v1 | `rollout history`: 1 v1 · 3 v2 · 4 v1 |
| 현재 | 04437da · b57fd87d | v2 | 배포 | 도메인 /api/health version v2 |

## 배포 경로 (2026-12-22 기준)

- GitLab(192.168.0.5) push 가 막혀 러너 빌드(`.gitlab-ci.yml`)를 못 쓴다 → **릴리스 폴더 판**으로 배포한다.
  - `deploy/release.sh` → `~/ta-life-games-releases/<VERSION>/` (리눅스 arm64·musl 의존성, 읽기 전용, 같은 판 재생성 금지)
  - `deploy/deploy-local.sh [판]` → `deploy/k8s/*.yaml` (공용 이미지 node:22-alpine·nginx-unprivileged + hostPath)
  - 이름·포트·health·Secret 은 계약과 같고 **이미지 이름만 계약과 다르다**(`pioneer7/ta-life-games-*` 는 러너가 생기면 `k8s/*.yaml`·CI 로).
- 도메인 전환: `deploy/route-k8s.sh` (camp `abc-route k8s` 가 pm2 7.1 의 `--min-uptime` 미지원으로 실패해서 대체), 되돌림 `abc-route host`.
- 남은 R1 항목(다음 단계): 재학습 모델(data/·train·게이트 f1≥0.8·MLflow 5207·`make pipeline`).

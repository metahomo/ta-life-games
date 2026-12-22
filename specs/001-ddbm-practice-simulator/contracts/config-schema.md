# Config Schema — 환경 변수(.env)와 정책 설정

## 1. 환경 변수 (`.env`, 저장소에는 `.env.example` 만 둔다)

| 키 | 타입 | 기본값 | 허용 범위·검증 | 쓰는 곳 |
|---|---|---|---|---|
| `DATABASE_URL` | URL | 없음(필수) | `postgres://…/ABC43pioneer7`. 호스트는 127.0.0.1 또는 localhost | apps/api storage |
| `TEST_DATABASE_URL` | URL | 없음(시험 때 필수) | 시험은 별도 스키마에서만 돌림(research R7) | tests |
| `API_HOST` / `API_PORT` | string / int | `127.0.0.1` / `9527` | 호스트는 127.0.0.1 만 허용 | apps/api |
| `WEB_PORT` | int | `9507` | — | vite |
| `MODEL_BASE_URL` | URL | `http://127.0.0.1:11434` | 루프백이 아닌 호스트면 기동 거부(FR-110) | apps/api llm |
| `CONTENT_DIR` | path | `./content` | 존재하는 디렉터리 | content 로더 |
| `SESSION_SECRET` | string | 없음(필수) | 32바이트 이상 | 역할 세션 서명 |
| `ADMIN_PIN_SEED_FILE` | path | 없음 | 최초 1회 PIN 해시를 넣을 때만 쓴다. 넣은 뒤 파일은 지운다 | db/seed |

도메인 `p7.axcamp.com` 은 환경 변수가 아니라 `apps/web/vite.config.ts` 의 `allowedHosts` 한 곳에만 둔다.

## 2. 정책 설정 (`policy_setting`, 값 NULL 로 시작 — FR-113)

| 키 | 단위 | NULL 일 때 동작(research R12) | 쓰는 FR |
|---|---|---|---|
| `judge_confidence_min` | 0~1 | 판정을 기록하지 않음 | FR-042 |
| `agreement_min` | 0~1 | 승인 불가 | FR-063 |
| `sample_size_min` | 건 | 재측정 시작 불가 | FR-062 |
| `group_min_size` | 명 | 집단 수치 가림 | FR-101 |
| `withdraw_deadline_days` | 일 | 기한 표시 "확인 필요", 철회는 모두 받음 | FR-034·073 |
| `retention_days` | 일 | 자동 삭제 안 함 | SD_03 §16 |
| `spec_memory_min_mb` · `spec_speed_min` | MB · 토큰/초 | 자유 입력 불허(선택지 모드) | FR-091 |
| `llm_timeout_ms` | ms | 15000 사용, 대시보드에 미설정으로 셈 | FR-012·023·042 |
| `contact_confirm_days` | 일 | 확인 기한 검사 안 함, 미비로만 기록 | FR-024·094 |

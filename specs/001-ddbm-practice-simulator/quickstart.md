# Quickstart — 기동과 검증 재현 (구현 후 판, 2026-12-21)

## 0. 구성

```
브라우저 ─https─ Cloudflare ─ camp nginx(:8080, pn-axcamp.conf) ─ p7.axcamp.com 전 경로 ─▶ 127.0.0.1:9507  lgpp-web (vite preview, host:true, allowedHosts p7.axcamp.com)
                                                                                         └ /api ─프록시─▶ 127.0.0.1:9527  lgpp-api (Fastify, prefix /api)
                                                                                                                   ├▶ 팀 DB MariaDB 127.0.0.1:3306 / ABC43pioneer7
                                                                                                                   └▶ 로컬 모델 Ollama 127.0.0.1:11434 (gemma3:4b)
```

- camp nginx 의 p7 설정은 이미 있다(우리가 바꾸지 않음). 서비스가 내려가 있으면 nginx 가 503 «준비 중» 을 낸다.
- 비밀값(DB 비밀번호·세션 키·시험 계정 비밀번호)은 `.env` 에만 있다(권한 600, 저장소 밖으로 내보내지 않음).

## 1. 준비(처음 한 번)

```bash
cd /Users/pioneer7/Project2612
cp .env.example .env        # DB_PASSWORD(Intent-Plan.md 의 팀 DB 정보), SESSION_SECRET(32자 이상), SEED_DEMO_PASSWORD 채우기
npm install
./check_project.sh seed     # 마이그레이션 001~004 + 시드(이미 있으면 건너뜀, --reset 이면 다시 만듦)
```

## 2. 운영 — check_project.sh

| 명령 | 하는 일 |
|---|---|
| `./check_project.sh start` | (빌드가 없으면 빌드) → pm2 로 lgpp-api·lgpp-web 기동 → 포트 대기 → 상태 출력 |
| `./check_project.sh stop` | 두 앱 중지, 9507·9527 닫힘 확인 |
| `./check_project.sh restart` | 프런트 다시 빌드 → 두 앱 재시작 → 상태 출력 |
| `./check_project.sh status` | pm2 상태, 포트, `/api/health`, 프록시 경유, `https://p7.axcamp.com/` 와 `/api/health` 응답 코드 |
| `./check_project.sh logs [줄수]` | 두 앱 로그 |
| `./check_project.sh seed [--reset]` | 팀 DB 마이그레이션·시드 |

## 3. 배포 확인(2026-12-21 실측)

| 확인 | 명령 | 결과 |
|---|---|---|
| API 직접 | `curl -s http://127.0.0.1:9527/api/health` | `{"status":"ok","db":"ok","migration":"004_spec_columns.sql","model":"ok"}` |
| 프록시 경유 | `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:9507/api/health` | 200 |
| 도메인 | `https://p7.axcamp.com/` · `/api/health` · `/admin/stats`(SPA) | 200 · 200 · 200 |
| 허용 호스트 | `curl -H 'Host: evil.example' http://127.0.0.1:9507/` | 403 |
| API 바인드 | `lsof -iTCP:9527 -sTCP:LISTEN` | 127.0.0.1:9527 만 |
| 중지 시 | `./check_project.sh stop` 후 도메인 | 503(camp nginx 준비 중) |

## 4. 시험

```bash
cd apps/api && npx vitest run        # 29건: 스키마·트리거·시드 멱등, 로그인·잠금·역할×라우트 전수, 실습·위기·판정·돌아보기, 관리자 업무, 정적 검사
```

- 시험은 로컬 시험 DB(`~/opt/mariadb`, 127.0.0.1:13307, `ABC43pioneer7_test`)에서만 돈다(팀 DB 계정은 다른 DB 를 만들 수 없음). 기동: `~/opt/mariadb/bin/mariadbd-safe --defaults-file=$HOME/opt/mariadb-data/my.cnf &`
- 모델은 가짜 어댑터, 루프백 밖 연결은 시험 도구가 막는다.
- 브라우저 확인: `tests/e2e/README.md`.

## 5. 시험 계정(시드)

역할 6종 16계정, 비밀번호는 모두 `.env` 의 `SEED_DEMO_PASSWORD`.

| 아이디 | 역할 | 볼 화면 |
|---|---|---|
| learner1~8 | 학습자(푸른솔·바람·달빛·새벽·들꽃·한결·여울·미리내) | 실습 S1 · 돌아보기 S2. learner2 = G9 정리 대기, learner4 = G1 정지 중, learner6 = 자유 입력 불가 PC(G0) |
| instructor, instructor2 | 교수자 | 집단 통계 S6 · 위기 정지 S1-X |
| researcher, researcher2 | 연구자 | 재검증 S3 · 익명 반출 S4 · 감수 S5-R |
| writer, writer2 | 작가 | 장면 제출 S5-W |
| itadmin | 전산 담당 | 설치·갱신 S0 |
| operator | 운영 주체 | 사용자·권한 · 정책값 · 설치 보기 · 통계 |

## 6. SC ↔ 확인

| SC | 확인 |
|---|---|
| SC-008 권한 밖 접근 0건 | `tests/auth.test.ts` 역할 6 × 보호 라우트 21 전수 + 도메인 경유 표본 18건 |
| SC-009 같은 선택 열 같은 결말 | `tests/play.test.ts` 엔진 |
| T-01·02 DDL 원문·멱등 | `tests/schema.test.ts` |
| T-03·04 제약·트리거 | `tests/schema.test.ts` |
| T-07·10·12·15·20 | `tests/play.test.ts` |
| T-22~28 | `tests/admin.test.ts`, `tests/auth.test.ts` |

# IMPL 구현계획 — DDBM 캔버스 (심리게임 알아차림 실습 시뮬레이터)

| 항목 | 값 |
|---|---|
| 입력 | UC_00 · UC_01~UC_10 · SD_01 프로세스 · SD_02 UI/UX · SD_03 DB · `ddbm_ddl.sql` · SD_04 아키텍처 (16건 전건 열람) |
| 성격 | **구현계획**이다. 완성 코드는 없다. 시험 수준 코드는 §2 코드 블록에만 싣는다 |
| 순서 원칙 | 테스트 먼저 → 테스트가 요구하는 기술요소 → 웹스택·인프라 → 테스트 통과 순서대로 작업 |
| UC 번호 | **UC_00 §3 정본 번호**를 쓴다(UC1 게임회차진행 … UC10 기관집단통계조회). SD_01~SD_04 는 개별 UC 이전 번호(UC2=판정, UC3=위기, UC4=돌아보기 등)를 써서 어긋난다 — 고치지 않고 §8 R-01 에 올린다 |
| 표기 | 원천 사실은 `UC_NN §절` · `SD_0N §절` · `Intent [블록] 항목` 으로 근거를 달고, 설계 판단은 `[추론]`, 원천에 없는 수치·API 는 `자료 없음 — 확인 필요` |
| 팀 번호 N | 자료 없음 — 확인 필요. 이 문서는 포트를 `950N`·`952N`·`954N` 그대로 적는다 |

## 1. 구현 목표와 범위

### 1-1 이번 구현이 끝나면 할 수 있게 되는 것

| 순위 | UC | 사용자 | 끝났을 때 할 수 있는 것 | 근거 |
|:--:|---|---|---|---|
| 1 | UC1 게임회차진행 | 학습자 | 고지 확인 → 숨김 모드 선택 → 상대역 대사 → 일곱 자아상태 선택 → advance·hold·exit 분기 → 결말·자아상태 공개 | UC_01 §5.1.1 1~8단계 |
| 1 | UC4 위기신호정지안내 | 학습자 | 매 차례 키워드+LLM 점검, 위기·애매 시 전면 정지 화면과 기관 연락처, 정지 로그 | UC_04 §5.4.1 · SD_02 §6 |
| 1 | UC3 자유입력판정받기 | 학습자 | 자유 입력 → JSON 판정·근거·일치율(참고값) → 깨짐·낮은 확신이면 기록 없이 선택지 모드 | UC_03 §5.3.1 · E1~E3 |
| 1 | UC5 회차돌아보기와기록보호 | 학습자 | 해설·탈출 대사 본보기·같은 판정 버전 추이(모드별) → 잠금 또는 삭제 | UC_05 §5.5.1 |
| 2 | UC2 판안학습장치사용 | 학습자 | 포착 버튼·힌트·드라마 삼각형, 사용 로그 | UC_02 §5.2.1 |
| 2 | UC9 설치꾸러미적용 | 도입 기관 전산 담당 | 사양 진단 → 모드 결정(G0) → 갱신 꾸러미 적용 → 연락처 등록 → 설치 프로파일 | UC_09 §5.9.1 |
| 3 | UC8 장면제출검사 | 협력 시나리오 작가 | YAML 제출 → stage·effect·hint·debrief·title_key 자동 검사 → 감수 대기 | UC_08 §5.8.1 |
| 3 | UC6 판정일치율재검증 | 교류분석 연구자 | 후보 등록 → 표본 재판정 → 일치율·형식 오류 수 → 승인(고정)/보류 | UC_06 §5.6.1 |
| 3 | UC7 익명표본내보내기 | 교류분석 연구자 | 동의 회차만 추림 → 가명 키 → 익명화 내역 → 반출 파일 | UC_07 §5.7.1 |
| 3 | UC10 기관집단통계조회 | 실습 수업 교수자 | 모드·판정 버전별 집단 지표, 소집단 감춤, 수업 의견 기록 | UC_10 §5.10.1 |

순위 1 = UC_00 §3 High 이면서 학습 실습 본류(A 단계), 2 = 본류를 받치는 것, 3 = B·C 단계 `[추론]`.
**첫 화면은 로그인이 아니라 대시보드**다(§7-2). 로그인·역할 구분은 원천에 없다(UC_01 §5.1 사전조건 · SD_02 §14).

### 1-2 범위 밖

| 범위 밖 | 근거 |
|---|---|
| 서버·클라우드·외부 API 송신(Ollama 는 같은 PC 의 로컬 프로세스) | UC_00 §6 · BR-INS-03 |
| 3도 장면의 대화 연출, 게임 거는 법의 본보기 | UC_00 §6 · BR-PLY-01 · BR-REV-02 |
| 위기 상담 자체(연락처 안내까지만) | UC_00 §6 · BR-CRS-02 |
| 라이선스 과금·수료 인증·교재 출판·연수 운영 | UC_00 §6 (범위 밖 제안) |
| 여러 PC 기록을 모으는 경로(UC10 의 전제) | UC_10 사전조건 `자료 없음 — 확인 필요` → 이번에는 **같은 PC DB 안 집계만** 구현 `[추론]` |
| 시나리오 15벌 집필 자체 | UC_00 §1 — 구현은 "나를 차 줘" 1벌 시험 장면으로 틀만 검증 |
| 교수자 재개 확인을 다른 기기에서 받는 기능 | SD_02 §6-3 `자료 없음` → 같은 PC 화면 확인만 `[추론]` |

## 2. 구현 전 테스트 (테스트 먼저)

### 2-1 테스트 목록

종류: 단위(U) · API(A) · 화면(S) · 데이터(D). 모든 테스트는 **지금 실패하는 것이 정상**이다(구현 없음).

| ID | 종류 | 근거 | 준비 | 실행 | 기대 결과 |
|---|:--:|---|---|---|---|
| T-01 | D | SD_03 §17 · §18 | 빈 SQLite 파일 | 포팅 DDL 실행 | 27 테이블·4 뷰·5 인덱스 생성, 오류 0 |
| T-02 | D | SD_03 §18 멱등 | T-01 직후 | 같은 DDL 재실행 | 오류 0, 객체 수 불변 |
| T-03 | D | ddbm_ddl.sql 위반 거부 3문 | 시드 1건씩 | chk_judgment_g2 · chk_review_g7 · chk_gate_releaser 위반 INSERT | 3건 모두 거부 |
| T-04 | D | SD_03 §13 트리거 6종 | 시드 | G0·G1·G4·G5·G6·G9 위반 INSERT/UPDATE | 6건 모두 거부 |
| T-05 | U | UC_01 §5.1.1 5단계 · BR-PLY-03 | 시험 장면 YAML | effect 적용 | advance→다음 stage, hold→같은 stage, exit→결말 |
| T-06 | U | UC_01 §5.1.1 1단계 · BR-PLY-02 | glossary.yaml 시험본 | title_key 조회 | 번역어 반환, 없는 키는 오류 |
| T-07 | A | UC_01 §5.1.1 1~2단계 · DDL chk_session_notice | 학습자·장면 시드 | 고지 확인 없이 회차 시작 | 거부(409), 확인 후 시작 시 판본·판정 버전이 session 에 고정 |
| T-08 | A | UC_01 E2 · SD_01 G3 | LLM 가짜 응답 "역할 이탈" | 차례 진행 | YAML 기본 대사 표시, turn.replaced_default = TRUE, 원문 미저장 |
| T-09 | U | UC_04 §5.4.1 1~2 · BR-CRS-01 · E2 | 키워드 사전 시험본 | 키워드 일치 / LLM 위기 / LLM 무응답 | 각각 stop, stop, 규칙 결과만 사용 |
| T-10 | A | UC_04 §5.4.1 3~5 · SD_02 §6 · TRG-G1 | 진행 중 회차 | 위기 입력 제출 후 다음 차례 요청 | stop_log 1행, gate_event G1 열림, 다음 차례 거부 |
| T-11 | S | SD_02 §6-1 · U1 | 정지 상태 회차 | S1-X 표시 | 닫기 버튼 0개, 응답·포착·힌트 비활성, 연락처 2종 표시 |
| T-12 | U | UC_03 E1·E2 · BR-JDG-01·02 · chk_judgment_g2 | 깨진 JSON · 낮은 확신 | 판정 검사기 | recorded = FALSE, 내용 NULL, 모드=선택지 |
| T-13 | A | UC_03 §5.3.1 5~6 · BR-JDG-03·05 | 승인 판정 버전 + agreement_run | 유효 판정 | 판정·근거·일치율·"참고값" 반환, 판정 버전 저장 |
| T-14 | A | UC_03 E3 | Ollama 지연 가짜 | 판정 요청 | 제한 시간 뒤 선택지 모드(제한 시간 값 자료 없음 → 설정값) |
| T-15 | A | UC_09 §5.9.1 2 · G0 · TRG-G0 | free_input_allowed=FALSE | mixed 회차 시작 | 거부, choice_only 만 허용 |
| T-16 | S | SD_02 §3-3 · U6 | G0 차단 PC | S1 입력기 | 자유 입력 칸 비활성+사유, 선택지 항상 활성 |
| T-17 | A | UC_02 §5.2.1 · BR-CAP-01·03 | 진행 중 회차 | 포착·힌트·삼각형 | capture_event · device_use_log 각 1행, 같은 차례 재개 |
| T-18 | U | UC_02 E1 | hint 빈 장면 | 힌트 요청 | "힌트 없음" 문구, 로그 기록 |
| T-19 | D | UC_05 §5.5.1 3 · BR-REV-03·04 · v_learner_trend | 판정 버전 2개 회차 | 추이 조회 | 버전·모드별 분리, stopped_g1 제외 |
| T-20 | A | UC_05 §5.5.1 5 · TRG-G9 | 종료·open 회차 | 새 회차 시작 | 거부(G9), 잠금 후 허용 |
| T-21 | A | UC_05 E1 | 해설 LLM 실패 | 돌아보기 | YAML debrief 문안 표시 |
| T-22 | A | UC_06 §5.6.1 · TRG-G4 · BR-VAL-02 | 후보 버전·표본 | passed 없이 승인 | 거부, passed run 후 승인·approved_at 기록 |
| T-23 | A | UC_06 E3 | 정답 0건 | 재측정 | 시작 거부 |
| T-24 | A | UC_07 §5.7.1 · TRG-G5 · BR-EXP-01 | agreed·declined·withdrawn 3명 | 반출 | agreed 만 포함, anonymization_log 기록, 키 대응표 미포함 |
| T-25 | U | UC_08 §5.8.1 1 · E1·E2·E3 | 결함 YAML 4종 | 스키마 검사 | 필드별 오류, 없는 title_key 오류, 3도 대화 반려 |
| T-26 | A | UC_08 · TRG-G6 · chk_review_g7 | 검사 실패 제출 | 감수 등록 | 거부 |
| T-27 | A | UC_10 E1·E2 · G8 · SD_04 §7 규칙 3 | group_min_size = NULL | 집단 통계 | 수치 감춤(차단 쪽 동작), 개인별 요청 404 |
| T-28 | S | §7-2 대시보드 | 시드 | `/` 접속 | 로그인 없이 대시보드, 핵심 지표 8종 표시 |
| T-29 | S | SD_02 §12 사상 규칙 1·2 | 게이트별 시드 | 각 화면 | 게이트마다 비활성 버튼 ≥1, hover 사유 = 블록 사유 |
| T-30 | A | §5 인프라 | pm2 기동 | `check_project.sh status` · `/health` 3종 | 3 프로세스 online, 헬스 200 |

### 2-2 실제로 돌릴 수 있는 시험 코드 (핵심 6건)

공통 전제: 저장소 루트에 `apps/web`(950N) · `apps/api`(952N) · `apps/model-api`(954N) · `db/` · `content/` 를 둔다(§4). 아래 코드는 **지금 모두 실패**해야 정상이다 — import 대상이 아직 없다.

**(1) T-01·T-02·T-03 DDL 검증 — Vitest + better-sqlite3**
파일 `db/test/ddl.test.ts` · 실행 `npx vitest run db/test/ddl.test.ts`

```ts
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeEach } from 'vitest';

const DDL = readFileSync('db/ddbm_ddl.sqlite.sql', 'utf8'); // W-03 에서 만들 포팅본
let db: Database.Database;
const count = (type: string) =>
  (db.prepare(`SELECT COUNT(*) n FROM sqlite_master WHERE type=? AND name NOT LIKE 'sqlite_%'`).get(type) as any).n;

beforeEach(() => { db = new Database(':memory:'); db.pragma('foreign_keys = ON'); });

describe('ddbm_ddl 포팅본', () => {
  it('T-01 무오류: 27 테이블 · 4 뷰 · 5 인덱스', () => {
    db.exec(DDL);
    expect(count('table')).toBe(27);
    expect(count('view')).toBe(4);
    expect(count('index')).toBeGreaterThanOrEqual(5);
  });
  it('T-02 멱등: 두 번 실행해도 오류 없음', () => {
    db.exec(DDL);
    expect(() => db.exec(DDL)).not.toThrow();
    expect(count('table')).toBe(27);
  });
  it('T-03 chk_gate_releaser: G1 을 learner 가 해제하면 거부', () => {
    db.exec(DDL);
    expect(() => db.prepare(
      `INSERT INTO gate_event VALUES (9001,'G1','session',1,CURRENT_TIMESTAMP,NULL,CURRENT_TIMESTAMP,'learner')`
    ).run()).toThrow(/CHECK/);
  });
});
```

**(2) T-05 상태·분기 엔진 — Vitest 단위**
파일 `apps/api/src/engine/engine.test.ts` · 실행 `npm -w apps/api test -- engine`

```ts
import { describe, it, expect } from 'vitest';
import { loadScene, applyEffect } from './engine'; // 미구현

const scene = loadScene('content/test/kick-me-deg1.yaml'); // 시험 장면 1벌
describe('UC1 5단계 effect', () => {
  it('advance 는 다음 stage 로', () => {
    const s = applyEffect(scene, { stage: 1 }, 'advance');
    expect(s.stage).toBe(2);
  });
  it('hold 는 같은 stage', () => {
    expect(applyEffect(scene, { stage: 2 }, 'hold').stage).toBe(2);
  });
  it('exit 는 결말(탈출)로 닫힘', () => {
    const s = applyEffect(scene, { stage: 2 }, 'exit');
    expect(s.ended).toBe(true);
    expect(s.endKind).toBe('escaped');
  });
});
```

**(3) T-12 판정 검사기(G2) — Vitest 단위**
파일 `apps/api/src/judge/validate.test.ts`

```ts
import { describe, it, expect } from 'vitest';
import { checkJudgment } from './validate'; // 미구현

const MIN = 0.7; // 가짜값. 실제 하한은 자료 없음 — policy_setting.judge_confidence_min
describe('BR-JDG-01·02 / chk_judgment_g2', () => {
  it('깨진 JSON → 기록 안 함, 내용 비움, 선택지 모드', () => {
    const r = checkJudgment('{ego_state: ', MIN);
    expect(r).toEqual({ format_ok: false, recorded: false, ego_state: null, rationale: null, fallback: 'choice' });
  });
  it('확신 낮음 → 기록 안 함', () => {
    const r = checkJudgment(JSON.stringify({ ego_state: 'AC', rationale: '…', confidence: 0.2 }), MIN);
    expect(r.recorded).toBe(false);
    expect(r.fallback).toBe('choice');
  });
  it('하한 미설정(NULL) → 차단 쪽으로(SD_04 §7 규칙 3)', () => {
    const r = checkJudgment(JSON.stringify({ ego_state: 'A', rationale: '…', confidence: 0.99 }), null);
    expect(r.recorded).toBe(false);
  });
});
```

**(4) T-10 위기 정지 → 다음 차례 거부 — Vitest + Fastify inject (API)**
파일 `apps/api/test/crisis.api.test.ts`

```ts
import { describe, it, expect } from 'vitest';
import { buildApp } from '../src/app';          // 미구현
import { fakeLlm } from './fakes/llm';           // 위기 판단을 강제하는 가짜

describe('UC4 위기 정지(G1)', async () => {
  const app = await buildApp({ db: ':memory:', llm: fakeLlm({ crisis: true }), seed: 'basic' });
  it('위기 입력 후 정지 로그와 열린 G1, 다음 차례 409', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/sessions/1/turns',
      payload: { kind: 'free', text: '(시험용 위기 문장)' } });
    expect(res.json().stopped).toBe(true);
    const gates = await app.inject({ url: '/api/gates/open?target=session:1' });
    expect(gates.json().map((g: any) => g.gate_code)).toContain('G1');
    const next = await app.inject({ method: 'POST', url: '/api/sessions/1/turns',
      payload: { kind: 'choice', ego_state: 'A' } });
    expect(next.statusCode).toBe(409);
  });
});
```

**(5) T-11·T-28 대시보드 첫 화면 · 정지 오버레이 — Playwright (화면)**
파일 `e2e/first-screen.spec.ts` · 실행 `npx playwright test e2e/first-screen.spec.ts`

```ts
import { test, expect } from '@playwright/test';
const WEB = process.env.WEB_URL ?? 'http://127.0.0.1:950N'; // N 은 팀 번호

test('T-28 첫 화면은 로그인이 아니라 대시보드', async ({ page }) => {
  await page.goto(WEB + '/');
  await expect(page.getByRole('heading', { name: /대시보드/ })).toBeVisible();
  await expect(page.getByLabel(/비밀번호|password/i)).toHaveCount(0);
  for (const id of ['kpi-version', 'kpi-mode', 'kpi-model', 'kpi-gates', 'kpi-sessions',
                    'kpi-review', 'kpi-contact', 'kpi-policy'])
    await expect(page.getByTestId(id)).toBeVisible();
});

test('T-11 위기 정지 화면에는 닫기가 없다', async ({ page }) => {
  await page.goto(WEB + '/play/1?seed=stopped');
  const overlay = page.getByRole('alertdialog');
  await expect(overlay).toBeVisible();
  await expect(overlay.getByRole('button', { name: /닫기|close/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '응답 보내기' })).toBeDisabled();
});
```

**(6) T-04 트리거(G9) — SQL 직접 검증**
파일 `db/test/trg_g9.sql` · 실행 `sqlite3 :memory: < db/test/trg_g9.sql` (마지막 INSERT 에서 오류가 나야 통과)

```sql
.read db/ddbm_ddl.sqlite.sql
.read db/test/seed_min.sql      -- 기관·설치·학습자·장면·판본 1건씩
INSERT INTO session(session_id,learner_id,scenario_version_id,package_apply_id,judge_version_id,
  session_no,input_mode,notice_ack_at,started_at,end_kind,ended_at,record_state)
VALUES (1,1,1,1,1,1,'choice_only',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'escaped',CURRENT_TIMESTAMP,'open');
-- 기대: TRG-G9 가 거부한다(이전 회차가 끝났는데 open)
INSERT INTO session(session_id,learner_id,scenario_version_id,package_apply_id,judge_version_id,
  session_no,input_mode) VALUES (2,1,1,1,1,2,'choice_only');
```

### 2-3 검증 코드(spike) — 기술 선택이 불확실한 지점

| ID | 확인할 것 | spike 방법 | 판정 기준 | 결과가 바꾸는 것 |
|---|---|---|---|---|
| SP-1 | Ollama 가 판정 JSON 을 안정적으로 내는가 | `POST http://127.0.0.1:11434/api/chat` 에 `format`(JSON 스키마) 지정, 시험 대사 20건 | 형식 깨짐 비율 측정(기준값 자료 없음 — 팀이 정함) | G2 되돌림 빈도, 모델 후보(SP-2) |
| SP-2 | 저사양 PC 응답 시간 | 중형·소형 후보 모델로 상대역 1차례·판정 1건 시간 측정 | 수업 진행 가능 여부(제한 시간 자료 없음) | G0 기준값 제안, 선택지 모드 고정 범위 |
| SP-3 | DDL 의 SQLite 이식성 | `CREATE OR REPLACE VIEW` → `DROP VIEW IF EXISTS`+`CREATE VIEW`, BOOLEAN·DECIMAL 동작, 행값 비교 CHECK `(a)=(b)` | T-01~T-03 통과 | DB 선택 확정(§4) |
| SP-4 | 장면 YAML 스키마 표현 | JSON Schema(ajv)로 stage·effect·hint·debrief·title_key 기술, 결함 YAML 4종 | T-25 통과 | UC8 검사기 구현 방식 |
| SP-5 | 위기 키워드+LLM 겹침 지연 | 매 차례 두 검사 병렬 실행 시 총 지연 | 체감 지연(기준 자료 없음) | 병렬/직렬, LLM 생략 조건 |

## 3. 필수 기술요소

| # | 기술요소 | 왜 필요한가(근거 도면) | 제안 도구/라이브러리 | 대안 | 확인 필요 |
|:--:|---|---|---|---|:--:|
| E01 | 로컬 관계형 저장 | 27 테이블·FK·CHECK·뷰, 로컬에만 저장(SD_03 §1 원칙 1) | SQLite 3 + better-sqlite3 | PostgreSQL(설치 부담) | 예 — DBMS 미정(SD_03 §18) |
| E02 | 트리거 6종 | G0·G1·G4·G5·G6·G9 차단(SD_03 §13 · DDL 주석) | SQLite `CREATE TRIGGER … RAISE(ABORT)` | 애플리케이션 강제(SD_04 §9) | 예 |
| E03 | 마이그레이션·시드 | DDL 멱등 실행·검증 3종(SD_03 §18) | `db/migrate.ts`(파일 순번 적용) | Knex/Drizzle 마이그레이션 | 아니오 |
| E04 | YAML 시나리오 로딩·스키마 검사 | stage·effect·hint·debrief(UC_08 §5.8.1 · BR-SCN-01) | `yaml` + `ajv`(JSON Schema) | zod | 예 — 필드별 필수 여부 자료 없음 |
| E05 | 용어표 title_key 해석 | 모든 문구를 glossary.yaml 키로(BR-PLY-02 · SD_02 §13) | 기동 시 메모리 사전 + 판본 고정(M02) | i18next | 아니오 |
| E06 | 로컬 LLM 호출 | 상대역·판정·해설·위기 판단(UC_00 §4 · SD_04 §4) | Ollama HTTP API(`/api/chat`) 를 **모델 API 954N `/model-api`** 가 감쌈 | llama.cpp server | 예 — 모델 후보·크기(SP-1·SP-2) |
| E07 | 구조화 출력 검증 | 판정은 정해진 JSON 만(BR-JDG-01 · G2) | Ollama `format`(스키마) + ajv 재검증 | 정규식 파싱(취약) | 예 — JSON 필드 목록 자료 없음 |
| E08 | 프롬프트 분리·버전 | 상대역/판정/해설 분리(BR-PLY-03), 버전 기록(BR-JDG-05) | `content/prompts/{role}/{label}.md` + model_prompt_version 행 | DB 저장 | 아니오 |
| E09 | 출력 점검(G3) | 역할 이탈·3도 묘사·수위 초과 차단(UC_01 E2) | 규칙 점검(금칙 목록·장면별 상한) + YAML 기본 대사 대체 | LLM 2차 판정 | 예 — 수위 상한 값 자료 없음 |
| E10 | 위기 감지 | 키워드 사전 + LLM 겹침(BR-CRS-01) | 판본 붙은 키워드 사전 파일 + M04 의 Ollama 직접 호출(SD_04 §9 권고) | M05 경유 | 예 — 키워드 목록 자료 없음 |
| E11 | 시간 제한·대체 | LLM 무응답 시 선택지 모드/기본 대사/debrief(UC_03 E3 · UC_05 E1) | `AbortController` 타임아웃 | — | 예 — 제한 시간 값 자료 없음 |
| E12 | 게이트 원장 | 발생·해제 요청·해제, 열린 게이트 단일 판정(SD_03 §13 · SD_04 M12) | M12 서비스 + `v_gate_open` | — | 아니오 |
| E13 | 역할 구분(인증 대신) | 해제 주체 검사(`chk_gate_releaser`), 화면별 사용자 | **로그인 없음**: 대시보드에서 역할 선택 + 로컬 PIN(교수자·연구자·전산) `[추론]` | OS 계정 연동 | **예** — 인증·역할 자료 없음 |
| E14 | 익명화·가명 키 | 동의 단위 가명 키, 지운 항목 기록(UC_07 · BR-EXP-02·04) | `crypto.randomUUID()` 가명 키 + 필드 제거 목록 | HMAC 키 파생 | 예 — 지울 항목·파일 형식 자료 없음 |
| E15 | 파일 반출·반입 | 익명 표본 내보내기(UC_07), 갱신 꾸러미 반입(UC_09) | 꾸러미 = zip + `manifest.json`(판본·해시) · 반출 = JSON/CSV `[추론]` | tar | 예 — 형식 자료 없음 |
| E16 | 무결성 확인 | 꾸러미 판본 불일치·손상(UC_09 E2) | SHA-256 해시 대조 | 서명 | 아니오 |
| E17 | 사양 진단 | 메모리·처리 속도 측정(UC_09 §5.9.1 1) | Node `os.totalmem()` + 짧은 추론 벤치(SP-2) | systeminformation | 예 — 기준값 자료 없음 |
| E18 | 집계·소집단 차단 | 모드·판정 버전별 집계, 소집단 감춤(UC_10 · G8) | SQL 집계 + `group_min_size` NULL 이면 차단 | — | 예 — 최소 집단 크기 자료 없음 |
| E19 | 화면 접근성 | 키보드 완주, 스크린리더 우선 읽기(SD_02 §13) | 시맨틱 HTML + `role=alertdialog` + axe 검사 | — | 예 — 명암 수치 자료 없음 |
| E20 | 프로세스 기동·헬스 | 3 프로세스(950N·952N·954N), pm2(§5) | pm2 ecosystem + `/health` + `check_project.sh` | systemd | 아니오 |
| E21 | 로그 | 정지 로그는 DB, 운영 로그는 파일(외부 송신 없음) | pino → pm2 로그 파일 | — | 예 — 보존 기간 자료 없음 |

**해당 없음으로 판정한 것**: 실시간 통신(WebSocket) — 차례는 요청·응답으로 충분하고 교수자 원격 확인은 범위 밖 `[추론]`. 배치·스케줄 — 연락처 확인 주기(BR-CRS-03)만 있어 기동 시 점검으로 대신 `[추론]`. 전문 검색 — 원천에 없음. 미디어 처리 — 원천에 없음.

## 4. 권장 웹스택

### 4-1 제안 (한 가지)

| 층 | 선택 | 고른 이유(도면 근거) |
|---|---|---|
| 프론트엔드 | **React 18 + Vite + TypeScript**, 라우팅 React Router, 상태는 서버 응답 + 최소 로컬 상태 | 화면 8벌(S0~S6, S1-X)과 공통 컴포넌트 C1~C6(SD_02 §3)을 컴포넌트로 재사용. 차단 블록 C2 하나로 게이트 10종을 그린다 |
| 백엔드 | **Node 20 + Fastify + TypeScript** (952N) | 모듈 M01~M13(SD_04 §3)을 Fastify 플러그인 13개로 1:1 대응. `inject` 로 API 테스트가 서버 기동 없이 돈다(T-07~T-27) |
| 모델 API | **Fastify 소형 서비스** (954N, 경로 `/model-api`) → Ollama(11434) | LLM 호출을 한 곳에 모아 타임아웃·JSON 스키마·모델·프롬프트 버전 기록을 강제(BR-JDG-05 · E06·E07·E11). 테스트에서 가짜로 바꾸기 쉽다 |
| DB | **SQLite 3 (단일 파일, better-sqlite3)** | 기관 PC 한 대·서버 없음(SD_04 §4 기술 계층 노드 1개 · BR-INS-03). 설치 부담 0. 동기 API 로 트랜잭션·트리거 검증이 단순 |
| 공유 | `packages/shared`(타입·게이트 상수표·JSON 스키마) | 게이트 사유·해제 주체 문구를 두 화면에서 같게(SD_02 §12 규칙 4) |
| 테스트 | **Vitest**(단위·API·DDL) · **Playwright**(화면) · `sqlite3` CLI(트리거 SQL) · axe-core(접근성) | 한 언어로 전 층 테스트, 학생 팀 학습 비용 최소 |
| 배포 | **pm2 3 프로세스 + `check_project.sh`**, 기관 PC 는 같은 구성을 오프라인 꾸러미로 | 팀 환경 규정(§5) · UC_09 오프라인 갱신 |

규모 판단: 4~6 명 학생 팀, 4~6 주. TypeScript 단일 언어라 프론트·백 역할을 섞어 배치할 수 있고, Fastify 플러그인 = SD_04 모듈이라 작업 분할이 도면과 맞는다 `[추론]`.

### 4-2 버린 대안

| 대안 | 버린 이유 |
|---|---|
| Python FastAPI + SQLAlchemy + React | Ollama·YAML 다루기는 편하나 프론트와 언어가 갈라져 4~6주 팀에서 타입·스키마(게이트 상수표·판정 JSON) 이중 관리가 생긴다 |
| Next.js 풀스택 + PostgreSQL | SSR·서버 DB 는 "서버 없음·로컬 PC" 원칙(UC_00 §6)에 비해 무겁고, 기관 PC 에 PostgreSQL 설치는 전산 담당 부담(Intent [혜택] 실습실 전산 담당)을 키운다 |

### 4-3 저장소 구조(제안)

```text
apps/web          # 950N  React — S0~S6, S1-X, 대시보드
apps/api          # 952N  Fastify — plugins/m01-install … m13-consent
apps/model-api    # 954N  /model-api — Ollama 프록시(chat·judge·crisis·debrief)
packages/shared   # 게이트 상수표, JSON 스키마(판정·장면), 타입
db/               # ddbm_ddl.sql(원본), ddbm_ddl.sqlite.sql(포팅), triggers.sql, seed, test
content/          # glossary.yaml, scenes/*.yaml, prompts/*, crisis_keywords.yaml
e2e/              # Playwright
check_project.sh  ecosystem.config.cjs
```

## 5. 인프라와 실행 환경

### 5-1 실행 구성

| 구성 | 포트·경로 | 기동 | 역할 | 근거 |
|---|---|---|---|---|
| web | `950N` · `/` | pm2 `ddbm-web` (Vite build → 정적 서빙) | 대시보드·S0~S6 | 팀 환경 규정 · SD_02 §2 |
| api | `952N` · `/api/*` · `/api/health` | pm2 `ddbm-api` | M01~M13, SQLite 단독 쓰기 | SD_04 §3 |
| model-api | `954N` · `/model-api/*` · `/model-api/health` | pm2 `ddbm-model-api` | Ollama 호출 단일 창구 | SD_04 §4 Ollama 로컬 실행 |
| Ollama | `127.0.0.1:11434` | OS 서비스(pm2 밖) | 모델 실행 | UC_09 §5.9.1 3 |
| DB | `data/ddbm.sqlite` | api 프로세스가 연다 | 로컬 단일 저장소 | SD_03 §1 |

@startuml
skinparam backgroundColor #F3F1EB
skinparam shadowing false
title 실행 환경 - 기관 실습실 PC 한 대 (외부 송신 없음)
node "기관 실습실 PC" {
  node "pm2" {
    component "ddbm-web\n950N  /" as WEB
    component "ddbm-api\n952N  /api" as API
    component "ddbm-model-api\n954N  /model-api" as MAPI
  }
  component "Ollama\n127.0.0.1:11434" as OLL
  database "data/ddbm.sqlite" as DB
  folder "content/\nglossary.yaml - scenes - prompts\ncrisis_keywords" as CNT
  folder "packages-in/\n갱신 꾸러미 zip" as PKG
  folder "exports/\n익명 표본 - 집단 보고" as EXP
}
actor "학습자 - 교수자\n연구자 - 작가 - 전산" as U
U --> WEB : 브라우저 (localhost)
WEB --> API : /api
API --> MAPI : /model-api
MAPI --> OLL : /api/chat
API --> DB
API --> CNT : 읽기 (판본 고정)
PKG --> API : UC9 반입
API --> EXP : UC7 - UC10 반출
@enduml

### 5-2 필요한 인프라

| 항목 | 제안 | 근거 | 확인 필요 |
|---|---|---|:--:|
| DB 서버 | 없음 — SQLite 파일. 백업은 `data/` 복사 | SD_04 §4 노드 1개 | 예(E01) |
| 저장소 | Git(팀 원격 저장소). `content/` 는 판본 태그로 관리 | BR-INS-02 같은 판 | 아니오 |
| 도메인·리버스 프록시 | 기관 PC: 없음(`127.0.0.1` 바인딩). 팀 개발 서버: 공용 리버스 프록시가 있으면 `/` → 950N, `/api` → 952N, `/model-api` → 954N | BR-INS-03 · 팀 환경 | 예 — 팀 서버 프록시 유무 |
| 비밀값 | 외부 키 없음. 역할 PIN 해시·가명 키 대응표 위치만 `.env`(git 제외) + `data/keys/`(파일 권한 600) | UC_07 §5.7.1 2 "키 대응표는 내보내지 않음" | 예(E13) |
| 로그 | pm2 로그 파일(`logs/`), 업무 기록(정지 로그 등)은 DB | SD_03 §16 | 예 — 보존 기간 |
| 헬스체크 | `/api/health`(DB 열림·DDL 판본), `/model-api/health`(Ollama 응답·로드된 모델), web 200 | T-30 | 아니오 |
| 시간 제한 설정 | `.env` `LLM_TIMEOUT_MS` (값 자료 없음 → 팀 임시값, 정책표에 기록) | UC_03 E3 | 예 |

### 5-3 `check_project.sh` — 시작·정지·재시작·상태 한 명령

파일 `check_project.sh` · 실행 `./check_project.sh start|stop|restart|status`. 시험 수준 골격이다(W-01 에서 완성).

```bash
#!/usr/bin/env bash
# DDBM 시뮬레이터 — pm2 3 프로세스 제어 (N = 팀 번호)
set -euo pipefail
cd "$(dirname "$0")"
N="${TEAM_N:?TEAM_N 을 설정하세요}"
APPS=(ddbm-web ddbm-api ddbm-model-api)
health() {
  local ok=0
  curl -fsS "http://127.0.0.1:950${N}/"                  >/dev/null && echo "web       950${N}  OK" || { echo "web       950${N}  FAIL"; ok=1; }
  curl -fsS "http://127.0.0.1:952${N}/api/health"        >/dev/null && echo "api       952${N}  OK" || { echo "api       952${N}  FAIL"; ok=1; }
  curl -fsS "http://127.0.0.1:954${N}/model-api/health"  >/dev/null && echo "model-api 954${N}  OK" || { echo "model-api 954${N}  FAIL"; ok=1; }
  return $ok
}
case "${1:-}" in
  start)   npx pm2 start ecosystem.config.cjs --env production; sleep 3; health ;;
  stop)    npx pm2 stop "${APPS[@]}" ;;
  restart) npx pm2 restart "${APPS[@]}" --update-env; sleep 3; health ;;
  status)  npx pm2 ls; health ;;
  *) echo "사용법: $0 start|stop|restart|status"; exit 2 ;;
esac
```

`ecosystem.config.cjs` 는 세 앱에 `PORT=950N/952N/954N`, `MODEL_API_BASE=/model-api`, `OLLAMA_URL=http://127.0.0.1:11434` 를 넣는다. 기동 순서는 model-api → api → web `[추론]` (api 헬스가 model-api 를 확인하므로).

## 6. 사용자 확인·보충 요청

팀이 정하거나 채워야 할 항목. 형식: **제안값** — 바꾸면 무엇이 달라지는가.

**기술요소(§3)**
- [ ] 대상 DBMS — **제안값: SQLite 3** — PostgreSQL 로 바꾸면 기관 PC 설치 단계(UC9)가 늘고 트리거 문법(T-04)·DDL 포팅본이 달라진다.
- [ ] 역할 구분 방식 — **제안값: 로그인 없이 대시보드에서 역할 선택 + 교수자·연구자·전산 담당 로컬 PIN** — OS 계정이나 로그인으로 바꾸면 첫 화면 앞에 인증 단계가 생기고 W-05 범위가 커진다.
- [ ] 판정 JSON 필드 목록 — **제안값: `ego_state`·`con`·`gimmick`·`crossup`·`rationale`·`confidence`** (UC_03 §5.3.1 3단계의 판정 대상에서 뽑음 `[추론]`) — 필드를 바꾸면 judgment 테이블 컬럼(현재 ego_state·rationale·confidence 뿐, §8 R-05)과 T-12·T-13 이 바뀐다.
- [ ] 판정 확신 하한 `judge_confidence_min` — **제안값: 미설정(NULL) → 모든 판정 보류** — 값을 넣어야 UC3 이 실제로 판정을 보이게 된다.
- [ ] LLM 제한 시간 `LLM_TIMEOUT_MS` — **제안값: SP-2 측정 후 결정** — 짧으면 선택지 모드 되돌림이 잦고, 길면 수업이 멈춘다.
- [ ] 모델 후보(중형·소형) — **제안값: SP-1·SP-2 로 상업 이용 허용 모델 2종 비교**(UC_06 A2) — 모델이 바뀌면 판정 버전이 바뀌어 UC6 재검증이 다시 필요하다.
- [ ] 위기 키워드 사전 초판 — **제안값: 자문단 제공 전까지 시험용 소수 키워드만** — 실값이 없으면 UC4 는 시연 수준에 머문다.
- [ ] 반출 파일 형식·지울 항목 — **제안값: JSON 묶음 + local_alias·free_text 원문 제거** `[추론]` — IRB 기준이 다르면 UC7 익명화 단계가 바뀐다.
- [ ] 갱신 꾸러미 형식 — **제안값: zip + manifest.json(판본·SHA-256)** — 형식이 바뀌면 UC9 반입기·T 확장이 바뀐다.

**웹스택(§4)**
- [ ] 언어·프레임워크 — **제안값: TypeScript 단일(React+Vite / Fastify)** — Python 백엔드로 바꾸면 공유 스키마를 두 번 관리하고 테스트 도구가 pytest 로 나뉜다.
- [ ] 화면 스타일 토큰 — **제안값: SD_05 입력 시 `:root` CSS 변수로 옮김, 없으면 최소 기본값** — SD_05 가 오면 W-02 가 생긴다.
- [ ] 시나리오 범위 — **제안값: "나를 차 줘" 1도 시험 장면 1벌** — 2도·3도·다른 게임을 넣으면 E4(참여 거절)·3도 서술 검사(T-25)를 앞당겨야 한다.

**인프라(§5)**
- [ ] 팀 번호 N — **제안값: 없음(팀이 정함)** — 포트 950N·952N·954N 과 `check_project.sh` 의 `TEAM_N` 이 정해진다.
- [ ] 팀 개발 서버의 리버스 프록시 — **제안값: 있으면 경로 3개 연결, 없으면 포트 직접 접속** — 프록시가 있으면 web 의 API 기본 경로를 상대 경로로 둔다.
- [ ] 로그·기록 보존 기간 — **제안값: 미설정(삭제 작업 없음)** — 값이 생기면 정리 작업(배치)을 추가해야 한다.
- [ ] 여러 PC 집계 경로(UC10) — **제안값: 이번 범위 밖, 같은 PC 집계만** — 경로를 정하면 반출·반입 기능이 하나 더 생긴다.

## 7. 테스트 기반 작업 순서

### 7-1 작업 단위

예상 소요는 학생 1명 기준 일수 `[추론]`. 합계 약 53 인일 → 4명이면 약 3주, 버퍼 포함 4~5주.

| W | 작업 | 근거 도면·절 | 통과시킬 테스트 | 완료 판정 | 소요 |
|---|---|---|---|---|:--:|
| W-01 | 개발 환경·테스트 실행기·pm2·`check_project.sh` | §4-3 · §5 | T-30, 빈 테스트 1건 녹색 | `./check_project.sh start` 후 status 3 OK, `npm test` 가 CI 처럼 한 번에 돈다 | 2 |
| W-02 | SD_05 스타일 토큰 `:root` 옮기기 | SD_05 — **입력 없음** | — | 건너뜀. SD_05 가 오면 이 자리에서 수행 | 0 |
| W-03 | DDL SQLite 포팅 · 트리거 6종 · 시드 | SD_03 §13·§17·§18 · ddbm_ddl.sql | T-01~T-04 | 검증 3종 + 트리거 6종 전부 녹색, 원본 DDL 과 차이 목록 문서화 | 4 |
| W-04 | 공통: M02 용어·정책, M12 게이트 원장, 게이트 상수표 | SD_04 §7 · SD_03 §13 · SD_02 §12 | T-06, T-03(해제 주체) | title_key 조회·열린 게이트 조회 API 동작, 정책 NULL 시 차단 동작 | 3 |
| W-05 | **대시보드 첫 화면** + 공통 C1 레일·C2 차단 블록 | §7-2 · SD_02 §2-3·§3-2 | T-28, T-29(일부) | `/` 에 지표 8종, 로그인 없음 | 3 |
| W-06 | 모델 API 954N `/model-api` (chat·judge·crisis·debrief, 타임아웃, 헬스) | SD_04 §4 · E06·E07·E11 | SP-1, SP-2, T-14 | 4 종 호출에 모델·프롬프트 버전이 응답에 실림, 타임아웃 시 명시적 오류 | 3 |
| W-07 | 장면 YAML 로더·스키마(공유) + 시험 장면 1벌 + 용어표 | UC_08 §5.8.1 · UC_01 §5.1.1 2 | T-25(스키마 부분), T-05 준비 | 시험 장면이 스키마 통과, 결함 4종 거부 | 3 |
| W-08 | M03 엔진 + S1 장면 실습(UC1 기본흐름) | UC_01 §5.1.1 · SD_02 §5 · C6 | T-05, T-07, T-15, T-16 | 고지→선택→분기→결말까지 선택지 모드 완주 | 5 |
| W-09 | M04 위기 감지 + S1-X 정지 화면(UC4) | UC_04 · SD_02 §6 · C3 | T-09, T-10, T-11 | 위기 시 전면 정지·연락처·다음 차례 거부 | 3 |
| W-10 | G3 상대역 출력 점검 | UC_01 E2 · BR-PLY-05 | T-08 | 이탈 대사 대체, 원문 미저장 | 2 |
| W-11 | M05 자유 입력 판정 + C4 판정 카드(UC3) | UC_03 · SD_02 §5 | T-12, T-13, T-14 | 유효/무효/무응답 3 경로 | 4 |
| W-12 | 판 안 학습 장치(UC2) | UC_02 · SD_02 §5-3 | T-17, T-18 | 포착·힌트·삼각형 기록과 재개 | 2 |
| W-13 | M07 지표 + M13 동의 + S2 돌아보기·G9(UC5) | UC_05 · SD_02 §7 · v_learner_trend | T-19, T-20, T-21 | 같은 버전·모드별 추이, 잠금/삭제 후에만 다음 회차 | 4 |
| W-14 | M01 설치·갱신 + S0(UC9) | UC_09 · SD_02 §4 | T-15(G0 생성 쪽), 꾸러미 해시 불일치 거부 | 진단→모드→적용→연락처→프로파일 | 3 |
| W-15 | M09 제출·검사 + M10 감수 + S5-W/R(UC8) | UC_08 · SD_02 §10 | T-25, T-26 | 실패 제출 감수 불가, 승인은 4 점검 필수 | 3 |
| W-16 | M06 재검증 + S3(UC6) | UC_06 · SD_02 §8 | T-22, T-23 | passed 없이 승인 불가, 일치율 저장·재계산 금지 | 3 |
| W-17 | M08 반출 + S4(UC7) | UC_07 · SD_02 §9 | T-24 | 동의분만, 익명화 기록, 키 대응표 미반출 | 2 |
| W-18 | M11 집단 보고 + S6(UC10) | UC_10 · SD_02 §11 | T-27 | 소집단·NULL 기준 시 감춤, 개인별 요청 거부 | 2 |
| W-19 | 전 화면 회귀·접근성·오프라인 설치 리허설 | SD_02 §12·§13 · UC_09 | T-29 전체, axe, 전체 T-01~T-30 | 녹색 30/30(미정 기준값 항목은 NULL 차단 동작으로 판정) | 2 |

@startuml
skinparam backgroundColor #F3F1EB
skinparam shadowing false
title 작업 순서 - 테스트 녹색이 다음 작업의 입구
start
:W-01 환경 - 테스트 실행기 - check_project.sh;
:W-02 SD_05 토큰 (입력 없음 - 건너뜀);
:W-03 DDL 포팅 - 트리거 (T-01~04);
fork
  :W-04 공통 M02 - M12;
  :W-05 대시보드 첫 화면 (T-28);
fork again
  :W-06 모델 API 954N (SP-1 SP-2);
fork again
  :W-07 장면 YAML 스키마;
end fork
:W-08 M03 엔진 - S1 (UC1);
fork
  :W-09 위기 정지 (UC4);
  :W-10 G3 출력 점검;
fork again
  :W-11 자유 입력 판정 (UC3);
fork again
  :W-12 학습 장치 (UC2);
end fork
:W-13 돌아보기 - 기록 보호 (UC5);
fork
  :W-14 설치-갱신 (UC9);
fork again
  :W-15 제출-감수 (UC8);
fork again
  :W-16 재검증 (UC6);
  :W-17 반출 (UC7);
fork again
  :W-18 집단 보고 (UC10);
end fork
:W-19 회귀 - 접근성 - 설치 리허설;
stop
@enduml

### 7-2 첫 화면 — 대시보드 (로그인 아님)

`/` 로 들어오면 바로 보이는 화면. 개인 순위·개인 회차 내용은 싣지 않는다(SD_02 U4 · BR-STA-01).

| 지표 ID | 지표 | 산출 원천 | 왜 첫 화면인가 |
|---|---|---|---|
| kpi-version | 설치 판본 · 판정 버전 · 용어표 판본 | package_apply 최신행 · model_prompt_version(approved) · glossary_version | 판본 늘 표시(SD_02 U7) |
| kpi-mode | 이 PC 입력 모드(혼합/선택지만) + G0 사유 | install_profile.free_input_allowed | 사양 격차 안내(UC_09 · BR-REV-04) |
| kpi-model | 모델 API·Ollama 상태, 마지막 응답 시간 | `/model-api/health` | 수업 전 고장 확인 `[추론]` |
| kpi-gates | 열린 게이트 수(G0~G9 별) | v_gate_open | 어디가 막혔는지(SD_02 §2-3) |
| kpi-sessions | 이 PC 회차 수: 결말·탈출·정지·중단 별 / 정리 대기(G9) 수 | session.end_kind · record_state (개인 구분 없음) | 기록 보호 점검(UC_05 BR-REV-05) |
| kpi-review | 감수 대기 장면 수 · 후보 판정 버전 수 | submission·review · model_prompt_version(candidate) | 공급·검증 진행(UC8·UC6) |
| kpi-contact | 도움 연락처 등록 여부·마지막 확인 일자 | help_contact.confirmed_at | 위기 안내 준비(BR-CRS-03 · UC_04 E1) |
| kpi-policy | 미설정 정책값 개수(NULL) | policy_setting | 자료 없음 항목이 동작을 막고 있음을 표시 |

대시보드 아래에 역할별 작업 진입 카드(학습자 S1 · 교수자 S6 · 연구자 S3/S4/S5-R · 작가 S5-W · 전산 S0)를 둔다. SD_02 §2-1 은 진입 홈을 "역할별 작업 목록"으로 적었으므로 대시보드와의 관계는 §8 R-08 에 올린다.

## 8. 위험과 확인 필요

### 8-1 도면끼리 어긋난 곳 (고치지 않고 올림)

| ID | 어긋남 | 위치 | 구현에 주는 영향 | 이 계획의 임시 처리 |
|---|---|---|---|---|
| R-01 | UC 번호 체계 불일치 — UC_00·UC_NN 은 UC3=자유입력판정·UC4=위기·UC5=돌아보기기록보호, SD_01~SD_04 는 UC2=판정·UC3=위기·UC4=돌아보기·UC5=잠금삭제 | SD_01 §1-3·§12 · SD_02 §3-1 · SD_03 §14 · SD_04 §3 | 테스트 근거·모듈 주도 UC 표기가 문서마다 다르다 | UC_00 정본 번호로 적고 SD 절은 절 번호로만 인용 |
| R-02 | 포함·확장 방향 — UC_00 은 UC1 «include» UC4(위기)·UC3 «extend» UC1, SD_01 §1-3 은 "UC1 «include» UC3(위기)", "UC4 «extend» UC1" | SD_01 §1-3 묶은 근거 | 의미는 같으나 번호가 달라 추적 혼선 | R-01 과 함께 처리 |
| R-03 | G1 해석 — UC_04 A2 "수업 중 애매하면 교수자 확인을 **먼저**", SD_01 §4-3 "정지를 **먼저**, 재개를 교수자 확인으로" | UC_04 §5.4.2 · SD_01 §4-3 · SD_02 §6 | 수업 모드 애매 판정 시 정지 여부가 다르다 | SD_02 화면대로 정지 먼저 구현(안전 쪽), 수업 모드 분기는 보류 |
| R-04 | G9 미선택 처리 — UC_05 E3 "기본 처리(기본값 자료 없음)", SD_01 §5 · SD_02 §7 · TRG-G9 "다음 회차 차단" | UC_05 §5.5.3 · SD_01 §5-3 | 창을 닫은 경우 동작이 다르다 | TRG-G9 차단으로 구현(T-20), 기본값 결정 대기 |
| R-05 | 판정 항목 — UC_03 은 자아상태·콘·기믹·크로스업 판정과 **자기 매김·자기 인식 차이** 저장, DDL judgment 는 ego_state·rationale·confidence 뿐 | UC_03 §5.3.1 2·6단계 · ddbm_ddl.sql judgment | 콘·기믹·크로스업·자기 매김을 저장할 컬럼이 없다 | 응답에는 싣되 저장은 보류, DDL 개정 요청 |
| R-06 | UC1 기록 항목 — 숨김 모드 여부·멈춘 장면·분기(E3)·게임 공식 단계 표지를 기록하라 하나 session·turn 에 컬럼 없음 | UC_01 §5.1.1 2·5단계 · E3 · ddbm_ddl.sql session·turn | 숨김 모드 지표 분리·중단 지점 분석 불가 | 기록 보류, DDL 개정 요청 |
| R-07 | 정지 로그 항목 — UC_04 4단계는 "규칙 판본·판정 경로", E1 은 "설정 미비"를 남기라 하나 stop_log 에 규칙 판본·설정 미비 컬럼 없음 | UC_04 §5.4.1 · ddbm_ddl.sql stop_log | BR-CRS-04 규칙 개정 이력 추적 불가 | detect_source 만 저장, DDL 개정 요청 |
| R-08 | 첫 화면 — 이 계획 규정은 대시보드, SD_02 §2-1 은 "역할별 작업 목록" 홈 | SD_02 §2-1·§2-2 | 진입 화면 구성이 다르다 | 대시보드 + 아래 역할별 진입 카드로 둘 다 충족 `[추론]` |
| R-09 | 해설 생성 주체 — UC_05 는 LLM 해설 생성, SD_03 §2-1 은 해설을 "상수(승인 장면 debrief)"로 봄 | UC_05 §5.5.1 1 · SD_03 §2-1 S2 | 해설 저장·버전 기록 위치가 없다 | LLM 해설은 화면 표시만, 실패 시 debrief(T-21) |
| R-10 | 갈래 바꿔 다시 하기 — UC_01 A3 는 정의, SD_02 §7-2 는 "동작 정의 자료 없음"으로 비활성 | UC_01 §5.1.2 · SD_02 §7 | 화면 버튼은 있는데 흐름이 없다 | 이번 범위에서 비활성 유지 |
| R-11 | 연구 동의 위치 — SD_01 P2 2.3·SD_02 S2 는 돌아보기 화면에서 동의, UC_05 기본흐름에는 동의 단계 없음 | SD_01 §5-1 · UC_05 §5.5.1 | UC5 테스트 범위가 갈린다 | S2 에 동의 영역 구현(M13), UC 근거는 UC_07 사전조건으로 |
| R-12 | M04 의 LLM 사용 경로 미정, G8 해제 주체 '운영 주체' 액터가 UC_00 에 없음 | SD_04 §9 · SD_01 §11 G8 · DDL chk_gate_releaser 'operator' | 위기 판단 버전 기록 위치, G8 해제 화면 주체 | M04 가 모델 API 직접 호출, operator 역할은 PIN 역할로 임시 |
| R-13 | SD_01~SD_04 머리글 "개별 UC 문서 미입력·BR 없음" — 이번에는 UC_01~UC_10 과 BR 47건이 있음 | SD_01~SD_04 머리 표 | SD 의 근거가 낡았다 | 이 계획은 UC_NN·BR 을 직접 인용 |
| R-14 | UC_00 §7·§8 자리에 미치환 표식 `@@UC00_RESULT@@` 이 남아 있음 | UC_00 끝 | UC_00 문서 미완 | 구현 영향 없음, 문서 보완 요청 |
| R-15 | DDL 이식성 — `CREATE OR REPLACE VIEW` 는 SQLite 미지원, 실행 검증 미수행 | ddbm_ddl.sql 머리 주석 · SD_03 §18 | T-01 이 원본 그대로는 실패 | 포팅본을 따로 두고 차이 목록 기록(W-03) |

### 8-2 원천에 없는 수치·API

| 항목 | 상태 | 쓰이는 곳 |
|---|---|---|
| 판정 확신 하한 | 자료 없음 — 확인 필요 | G2 · T-12 |
| 일치율 배포 기준 · 표본 크기 | 자료 없음 — 확인 필요 | G4 · T-22 |
| 최소 집단 크기 | 자료 없음 — 확인 필요 | G8 · T-27 |
| 연구 동의 철회 기한 · 기한 경과 처리 | 자료 없음 — 확인 필요 | UC_07 E2 |
| 사양 판정 기준(메모리·처리 속도) | 자료 없음 — 확인 필요 | G0 · UC_09 |
| LLM 제한 시간 | 자료 없음 — 확인 필요 | UC_03 E3 · E11 |
| 포착 "성공" 판정 기준 · 포착 성공률·탈출률 산출식 | 자료 없음 — 확인 필요(DDL 은 잠정식) | UC_02 · UC_05 · v_session_metric |
| 일곱 자아상태 목록 · 판정 JSON 필드 | 자료 없음 — 확인 필요 | C6 · T-12 |
| 위기 키워드 목록 · 연락처 실값 · 확인 주기 | 자료 없음 — 확인 필요 | UC_04 |
| 반복 회차 자유 입력 비중 증가율 · 정답 패턴 연타 탐지 기준 | 자료 없음 — 확인 필요 | UC_01 A4 · UC_02 E2 |
| 2도·3도 거절 시 대체 과제 | 자료 없음 — 확인 필요 | UC_01 E4 |
| 보존 기간 · 완전 삭제 여부 | 자료 없음 — 확인 필요 | SD_03 §16 |
| 학습자 식별·로그인·역할·권한 | 자료 없음 — 확인 필요 | UC_01 사전조건 · SD_04 §9 |
| 제출 경로 · 반출·꾸러미 파일 형식 | 자료 없음 — 확인 필요 | UC_08 · UC_07 · UC_09 |
| 내부 API 경로(`/api/sessions/:id/turns`, `/api/gates/open` 등) | 원천에 없음 — SD_04 §2-2·§8 의 아키타입 모양에서 이 계획이 제안 `[추론]` | §2-2 테스트 코드 |
| 응답 시간·동시 사용자 등 비기능 요구 | 자료 없음 — 확인 필요 | SP-2 |

### 8-3 일정·기술 위험

| 위험 | 영향 | 대응 |
|---|---|---|
| 저사양 PC 에서 로컬 모델 지연 | UC3·UC4·UC5 해설이 수업 중 멈춤 | SP-2 를 W-06 에서 먼저, 선택지 모드 완주를 W-08 기준선으로(U6) |
| 판정 JSON 불안정 | G2 되돌림 과다로 자유 입력이 사실상 꺼짐 | SP-1, 스키마 지정 출력 + 재검증, 모델 후보 2종 |
| 정책값 NULL 이 기능을 막음 | 시연 시 판정·보고가 모두 보류 | 대시보드 kpi-policy 로 드러내고, 시연용 값은 "임시"로 표시해 policy_setting 에 기록 |
| DDL 개정 대기(R-05·R-06·R-07) | UC1·UC3·UC4 기록 일부 누락 | 개정 전까지 해당 테스트 기대값을 "저장 안 함"으로 명시 |
| 위기 감지 오탐·누락 | 학습 중단 또는 안전 공백 | 키워드 사전 판본 관리, 첫 화면 한계 고지(BR-CRS-05), 실값은 자문단 확정 후 |
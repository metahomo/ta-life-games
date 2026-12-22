# SD_03 데이터베이스 설계서 — DDBM 캔버스 (심리게임 실습 시뮬레이터)

| 항목 | 값 |
|---|---|
| 입력 | `SD_02_UIUX설계서_DDBM캔버스.md`(영역별 데이터 바인딩 · C1~C6 · §12 게이트 사상) · `SD_01_프로세스설계서_DDBM캔버스.md`(IPO Output · §10 인계 계약 · §11 게이트 맵) · `UC_00_개요_DDBM캔버스.md` · DDBM 캔버스 전문 |
| 개별 UC 문서 | 미입력 — UC 사후조건·업무규칙(BR)이 없다. 사후조건 대응은 UC_00 행 + SD_01 IPO Output 으로 대신하고, BR 대신 게이트(G0~G9)와 원천 블록을 제약 근거로 단다 |
| DDL 파일 | `ddbm_ddl.sql` (본 문서 §17 및 별도 파일 블록) |
| 실행 검증 | **미수행** — 이 작업 환경에서 DBMS 실행 수단이 없었다. 무오류·멱등·위반 거부 3종은 §18 미해결로 남긴다 |

## §1 설계 원칙

1. **로컬 단일 저장소.** 모든 테이블은 기관 PC 로컬 DB에 있다. 바깥으로 나가는 것은 `export_item`(익명 표본)과 `group_report`(집단 통계) 둘뿐이다. 근거: Intent [핵심 데이터] 머리글 · UC_00 §6 X4·X6.
2. **개인 식별 정보는 두지 않는다.** 학습자는 PC 안의 로컬 별칭(`learner.local_alias`)으로만 구분한다. 실명·연락처 컬럼 0개. 근거: Intent [미션] 기록 주권 보장 · SD_02 §9 가명 키 마스킹.
3. **판본·버전을 회차에 못 박는다.** 회차는 설치 판본·장면 버전·판정 버전을 FK로 고정한다(유도인데 저장 아님 — 참조 고정). 근거: Intent [부정적 영향] 모델 교체 전후 수치 단절 · SD_01 §10 P1→P2.
4. **게이트는 1급 엔티티.** 발생·해제 요청·해제를 `gate_event` 한 곳에 남기고, 열린 게이트 판정은 뷰 `v_gate_open` 한 곳에서만 한다. 근거: SD_01 §11 · SD_02 §12.
5. **G2 미통과 판정은 지표·일치율에 들어가지 않는다.** `judgment.recorded = FALSE` 행은 모든 지표 뷰에서 제외. 근거: Intent [핵심 이네이블러] 판정 출력 규격과 선택지 되돌림("오판이 기록에 남지 않게").
6. **임계값은 컬럼으로 두되 값은 비운다.** 확신 하한·일치율 기준·최소 집단 크기·철회 기한은 `policy_setting` 에 키만 두고 값은 NULL. 근거: 생성 규약 근거 규율 4.

### 1-1 명명·타입 규약

| 항목 | 규약 |
|---|---|
| 테이블·컬럼 | 영문 snake_case 단수형 |
| PK | `<테이블>_id` INTEGER (자동 증가 방식은 DBMS 별 — 주석) |
| 코드값 | VARCHAR + CHECK 열거 (`gate_code IN ('G0',…,'G9')`) |
| 시각 | TIMESTAMP (로컬 시각) |
| 참/거짓 | BOOLEAN |
| 비율 | DECIMAL(5,4) (0~1) |
| 용어 | 화면 문구는 `glossary_version` 의 title_key 로 참조, 번역어 자체는 glossary.yaml(파일) 에 둔다 |

## §2 표출 항목과 유도 속성

### 2-1 화면 표출 항목 전수

| 화면 | 영역 | 표시 항목 | 성격 | 근거(IPO·UC) |
|---|---|---|---|---|
| 공통 C1 | 진행 레일 | 설치 판본 | 저장 | P0 0.3·0.4 · UC9 |
| 공통 C1 | 진행 레일 | 판정 버전 | 저장 | P1 1.5 · UC2 |
| 공통 C1 | 진행 레일 | 입력 모드 | 저장 | P0 0.2 · P1 1.3 |
| 공통 C1 | 진행 레일 | 장면 버전 · 용어표 버전 | 저장 | P5 5.4 · SD_01 §10 |
| 공통 C1 | 진행 레일 | 막힌 단계 `[막힘 G#]` | 유도 | v_gate_open |
| 공통 C2 | 차단 블록 | 게이트 ID · 사유 · 해제 주체 | 유도(사유·주체는 상수) | gate_event + 게이트 상수표 |
| 공통 C2 | 차단 블록 | 해제 요청 일시 | 저장 | SD_02 §3-2 |
| S0 | 진단 결과 | 메모리 측정값 · 처리 속도 측정값 | 저장 | P0 0.1 |
| S0 | 진단 결과 | 판정 기준 | 상수(자료 없음) | P0 0.2 |
| S0 | 진단 결과 | 허용 모델 · 자유 입력 허용 | 저장 | P0 0.2 |
| S0 | 갱신 꾸러미 | 적용 판본 번호 · 적용 일시 | 저장 | P0 0.4 |
| S0 | 연락처 | 위기 지원 기관 · 학교 상담실 연락처 | 저장 | P0 0.5 |
| S1 | 레일 | 회차 번호 · 게임 · 도 | 저장(회차) / 장면 참조 | P1 1.1 |
| S1 | 대화 | 상대역 대사 | 저장 | P1 1.2 |
| S1 | 대화 | G3 대체 안내 | 저장(대체 여부 플래그) | P1 1.2 G3 |
| S1 | 학습 장치 | 포착 · 힌트 사용 | 저장 | P1 1.6 |
| S1 | 학습 장치 | 드라마 삼각형 역할 이동 | 저장 | P1 1.6 · Intent [핵심 데이터] 드라마 삼각형 역할 궤적 |
| S1 | 판정 카드 | 판정 자아상태 · 근거 · 확신 | 저장 | P1 1.5 |
| S1 | 판정 카드 | 일치율(참고) | 유도인데 저장(승인 시 고정) | P3 3.3 |
| S1 | 판정 카드 | 보류 사유(G2) | 유도 | judgment.format_ok/recorded |
| S1 | 입력기 | 선택지 대사 · 숨김 자아상태 | 상수(장면 YAML) | 시나리오 데이터 |
| S1 | 입력기 | 고른 자아상태 · 자유 입력 | 저장 | P1 1.3 |
| S1-X | 정지 안내 | 정지 일시 · 감지 근거 | 저장 | P1 1.4 |
| S1-X | 도움 안내 | 연락처 | 저장(S0 값 참조) | P0 0.5 |
| S1-X | 상태 | 재개 요청 · 재개 확인 · 회차 종료 | 저장 | SD_02 §6-3 |
| S2 | 돌아보기 | 숨김 자아상태 공개(차례별) | 저장(turn) + 상수(장면) | P2 2.2 |
| S2 | 돌아보기 | 탈출 대사 본보기 · 해설 | 상수(승인 장면 debrief) | P2 2.2 |
| S2 | 지표 | 회차별 포착 성공률 · 탈출률 | 유도 | P2 2.1 |
| S2 | 지표 | 입력 모드 | 저장 | P2 2.1 |
| S2 | 연구 동의 | 동의 여부 | 저장 | P2 2.3 |
| S2 | 연구 동의 | 철회 기한 | 상수(자료 없음) | Intent [핵심 장벽] 연구 동의 철회 처리 |
| S2 | G9 | 잠금·삭제 선택 | 저장 | P2 2.4 |
| S3 | 표본 표 | 표본 번호 · 자유 입력 요약 · 연구자 정답 · 후보 판정 | 저장 | P3 3.2 |
| S3 | 일치율 | 후보 일치율 · 이전 승인 일치율 | 유도인데 저장 | P3 3.3 |
| S3 | 일치율 | 기준값 | 상수(자료 없음) | G4 |
| S4 | 대상 표 | 가명 키(마스킹) · 동의 상태 · 반출 대상 여부 | 저장 / 유도(대상 여부) | P4 4.1·4.2 |
| S4 | 익명화 | 지운 고유 정보 내역 | 저장 | P4 4.3 |
| S5-W | 스키마 결과 | 필드별 통과·오류 | 저장 | P5 5.2 |
| S5-W·R | 반려 사유 | 사유 문구 | 저장 | P5 5.3 |
| S5-R | 감수 점검 | 3도 묘사·본보기·문화·출처 4항목 | 저장 | P5 5.3 |
| S5-R | 묶음 | 묶음 버전 | 저장 | P5 5.4 |
| S6 | 집단 통계 | 입력 모드별 회차 묶음 수 · 포착 성공률 · 탈출률 | 유도(보고 시 고정 저장) | P6 6.1·6.3 |
| S6 | 기관 | 기관명(마스킹) | 저장 | P6 |

### 2-2 저장/유도 판정 요약

| 판정 | 항목 수 | 처리 |
|---|:--:|---|
| 저장 | 33 | 컬럼 |
| 유도 | 6 | 뷰(§2-3) |
| 유도인데 저장 | 3 | 일치율(승인 고정) · 기관 보고 수치(보고 증빙 고정) · 이전 승인 일치율 |
| 상수 | 7 | 장면 YAML · 게이트 상수표 · `policy_setting`(값 자료 없음) |

### 2-3 유도 속성 총괄표

| 유도 속성 | 산출식 | 입력 컬럼 | 산출 시점 | 구현 위치 | 저장 여부와 근거 |
|---|---|---|---|---|---|
| 포착 성공률(회차) | 성공 포착 수 / 포착 기회 수 — **정의 자료 없음**, 잠정 `capture_event.is_correct` 비율 [추론] | capture_event.is_correct, session_id | 조회 시 | 뷰 `v_session_metric` | 저장 안 함 |
| 탈출률 | 탈출로 끝난 회차 / 결말 도달 회차(같은 판정 버전) — 잠정 [추론] | session.end_kind, judge_version_id | 조회 시 | 뷰 `v_learner_trend` | 저장 안 함 |
| 판정 보류 사유(G2) | `recorded = FALSE` 이면 보류 | judgment.format_ok, confidence, recorded | 판정 직후 | 애플리케이션(표시만) | 저장 안 함 — recorded 가 원천 |
| 열린 게이트·막힌 단계 | released_at IS NULL 인 gate_event | gate_event.* | 조회 시 | 뷰 `v_gate_open` | 저장 안 함 — 단일 판정 지점 |
| 반출 대상 여부(G5) | consent.status = 'agreed' | consent.status | 반출 시 | 뷰 `v_export_eligible` | 저장 안 함 |
| 일치율 | 연구자 정답 = 후보 판정 수 / 표본 수 | researcher_label, judgment | 재측정 실행 시 | 애플리케이션 계산 → `agreement_run.agreement_rate` | **유도인데 저장** — 승인 근거를 고정(버전 이력 감사). 재계산 금지: 표본이 이후 늘어도 승인 당시 값이 증빙 |
| 기관 집단 통계 | 모드별 v_session_metric 집계 | v_session_metric, session.input_mode | 보고 시 | 애플리케이션 → `group_report` | **유도인데 저장** — 학기 보고 증빙. 기관에 넘긴 값을 그대로 남겨야 함 |

같은 유도값을 두 곳에서 계산하지 않는다 — 포착 성공률은 `v_session_metric` 하나에서만, 집단 통계는 그 뷰를 읽어서만 만든다.

## §3 영역 구분과 개념 모델

| 영역 | 명칭 | 쓰기 주체 | 생애주기 | 대응 프로세스 |
|:--:|---|---|---|---|
| A | 실습 환경 | 도입 기관 전산 담당 | 학기 전 설치·갱신 | P0 |
| B | 콘텐츠·버전 | 작가·연구자(승인)·운영 | 버전 단위, 폐기 없이 누적 | P3·P5 → P0 |
| C | 회차 기록 | 학습자·시스템 | 회차 단위, 잠금 또는 삭제 | P1·P2 |
| D | 판정·검증 | 시스템(LLM)·연구자 | 판정은 회차와 함께, 일치율은 버전 교체마다 | P1 1.5 · P3 |
| E | 안전·동의·반출 | 시스템·학습자·연구자 | 정지 로그 누적, 동의는 철회까지 | P1 1.4 · P2 2.3 · P4 |
| F | 집필·감수 | 작가·연구자 | 제출→검사→감수 | P5 |
| G | 게이트·보고 | 시스템·교수자 | 게이트 발생→해제, 보고는 학기 단위 | 전 프로세스 · P6 |

@startuml
hide circle
skinparam backgroundColor #F3F1EB
skinparam shadowing false
skinparam linetype ortho
title 개념 모델 - 영역 간 관계
entity "A 실습 환경" as A {
  설치 프로파일
}
entity "B 콘텐츠-버전" as B {
  장면 - 판정 버전
}
entity "C 회차 기록" as C {
  회차 - 차례
}
entity "D 판정-검증" as D {
  판정 - 일치율
}
entity "E 안전-동의-반출" as E {
  정지 - 동의 - 반출
}
entity "F 집필-감수" as F {
  제출 - 감수
}
entity "G 게이트-보고" as G {
  게이트 이벤트 - 집단 보고
}
F ||--o{ B
B ||--o{ C
A ||--o{ C
C ||--o{ D
B ||--o{ D
C ||--o{ E
C }o..o{ G : 대상 참조
D }o..o{ G : 대상 참조
@enduml

## §4 전체 ERD

@startuml
hide circle
skinparam backgroundColor #F3F1EB
skinparam shadowing false
skinparam linetype ortho
title 전체 ERD - 심리게임 실습 시뮬레이터
entity "institution" as inst {
  * institution_id <<PK>>
}
entity "install_profile" as ip {
  * install_profile_id <<PK>>
  --
  institution_id <<FK>>
}
entity "package_apply" as pa {
  * package_apply_id <<PK>>
  --
  install_profile_id <<FK>>
  glossary_version_id <<FK>>
  model_prompt_version_id <<FK>>
}
entity "help_contact" as hc {
  * help_contact_id <<PK>>
  --
  institution_id <<FK>>
}
entity "glossary_version" as gv {
  * glossary_version_id <<PK>>
}
entity "scenario_version" as sv {
  * scenario_version_id <<PK>>
  --
  glossary_version_id <<FK>>
}
entity "model_prompt_version" as mpv {
  * model_prompt_version_id <<PK>>
}
entity "learner" as ln {
  * learner_id <<PK>>
  --
  install_profile_id <<FK>>
}
entity "session" as ss {
  * session_id <<PK>>
  --
  learner_id <<FK>>
  scenario_version_id <<FK>>
  package_apply_id <<FK>>
  judge_version_id <<FK>>
}
entity "turn" as tn {
  * turn_id <<PK>>
  --
  session_id <<FK>>
}
entity "judgment" as jd {
  * judgment_id <<PK>>
  --
  turn_id <<FK>>
  model_prompt_version_id <<FK>>
}
entity "researcher_label" as rl {
  * label_id <<PK>>
  --
  judgment_id <<FK>>
}
entity "agreement_run" as ar {
  * run_id <<PK>>
  --
  model_prompt_version_id <<FK>>
}
entity "stop_log" as sl {
  * stop_log_id <<PK>>
  --
  session_id <<FK>>
}
entity "consent" as cs {
  * consent_id <<PK>>
  --
  learner_id <<FK>>
}
entity "export_item" as ei {
  * item_id <<PK>>
  --
  batch_id <<FK>>
  consent_id <<FK>>
}
entity "submission" as sb {
  * submission_id <<PK>>
  --
  scenario_version_id <<FK>>
}
entity "gate_event" as ge {
  * gate_event_id <<PK>>
  --
  target_table
  target_id
}
entity "group_report" as gr {
  * report_id <<PK>>
  --
  institution_id <<FK>>
}
inst ||--o{ ip
inst ||--o{ hc
inst ||--o{ gr
ip ||--o{ pa
ip ||--o{ ln
gv ||--o{ sv
gv ||--o{ pa
mpv ||--o{ pa
ln ||--o{ ss
sv ||--o{ ss
pa ||--o{ ss
mpv ||--o{ ss
ss ||--o{ tn
tn ||--o{ jd
mpv ||--o{ jd
jd ||--o{ rl
mpv ||--o{ ar
ss ||--o{ sl
ln ||--o{ cs
cs ||--o{ ei
sv ||--o{ sb
ge }o..o| ss : 다형 참조
@enduml

## §5 A 실습 환경

### 5-1 ERD

@startuml
hide circle
skinparam backgroundColor #F3F1EB
skinparam shadowing false
skinparam linetype ortho
title A 실습 환경
entity "institution" as inst {
  * institution_id <<PK>>
  --
  display_name_masked
}
entity "install_profile" as ip {
  * install_profile_id <<PK>>
  --
  institution_id <<FK>>
  pc_label
  memory_measured
  speed_measured
  model_size
  free_input_allowed
  diagnosed_at
  installed_at
}
entity "package_apply" as pa {
  * package_apply_id <<PK>>
  --
  install_profile_id <<FK>>
  package_version
  glossary_version_id <<FK>>
  model_prompt_version_id <<FK>>
  applied_at
}
entity "help_contact" as hc {
  * help_contact_id <<PK>>
  --
  institution_id <<FK>>
  contact_kind
  contact_text
  confirmed_at
}
entity "policy_setting" as ps {
  * policy_key <<PK>>
  --
  policy_value
}
inst ||--o{ ip
inst ||--o{ hc
ip ||--o{ pa
@enduml

### 5-2 엔티티 명세

| 엔티티 | 용도 | 핵심 컬럼 | 쓰기 주체 | 생애주기 |
|---|---|---|---|---|
| institution | 도입 기관 | display_name_masked | 전산 담당 | 도입 시 1회 |
| install_profile | PC 사양·허용 모드 | memory_measured · speed_measured · model_size · free_input_allowed | 전산 담당(진단기) | 재진단 시 갱신 |
| package_apply | 갱신 꾸러미 적용 이력(판본) | package_version · glossary/model 버전 | 전산 담당 | 적용마다 1행 누적 |
| help_contact | 정지 화면 연락처 | contact_kind(crisis_center/school_counsel) · contact_text | 전산 담당 | 주기 확인 시 갱신 |
| policy_setting | 자료 없는 임계값 자리 | policy_key · policy_value(NULL) | 운영 | 값 확정 시 |

### 5-3 핵심 컬럼 설계 판단

- `free_input_allowed` 는 G0 판정 결과를 저장한다. 판정 기준값이 자료 없음이라 생성 컬럼으로 만들 수 없다 — 진단기(애플리케이션)가 정하고, 그 사실은 `gate_event(G0)` 에 함께 남긴다.
- 판본은 `install_profile` 에 덮어쓰지 않고 `package_apply` 로 누적한다. 회차가 어느 판본으로 돌았는지(U7) 역추적하려면 덮어쓰기가 불가하다.

## §6 B 콘텐츠·버전

### 6-1 ERD

@startuml
hide circle
skinparam backgroundColor #F3F1EB
skinparam shadowing false
skinparam linetype ortho
title B 콘텐츠-버전
entity "glossary_version" as gv {
  * glossary_version_id <<PK>>
  --
  version_label
  released_at
}
entity "scenario_version" as sv {
  * scenario_version_id <<PK>>
  --
  game_title_key
  degree
  version_label
  glossary_version_id <<FK>>
  author_alias
  status
  bundle_version
}
entity "model_prompt_version" as mpv {
  * model_prompt_version_id <<PK>>
  --
  model_name
  prompt_label
  status
  approved_at
}
gv ||--o{ sv
@enduml

### 6-2 엔티티 명세

| 엔티티 | 용도 | 핵심 컬럼 | 쓰기 주체 | 생애주기 |
|---|---|---|---|---|
| glossary_version | 용어표 판본 | version_label | 운영 | 개정마다 |
| scenario_version | 게임·도별 장면 판본 | game_title_key · degree(1~3) · status · bundle_version | 작가 등록, 연구자 승인 | draft → in_review → approved / rejected |
| model_prompt_version | 판정·상대역 모델·프롬프트 판본 | model_name · prompt_label · status | 연구자 | candidate → approved / rejected |

### 6-3 핵심 컬럼 설계 판단

- 장면 본문(stage·effect·hint·debrief)은 YAML 파일이 원본이다(Intent [핵심 이네이블러] YAML 시나리오 스키마). DB 는 판본 메타만 둔다 — 본문을 DB 에 복제하면 두 원본이 생긴다.
- `game_title_key` 는 번역어가 아니라 키다(Intent [핵심 장벽] 번역어 미확정).
- `bundle_version` 은 승인 후에만 채운다(CHECK).

## §7 C 회차 기록

### 7-1 ERD

@startuml
hide circle
skinparam backgroundColor #F3F1EB
skinparam shadowing false
skinparam linetype ortho
title C 회차 기록
entity "learner" as ln {
  * learner_id <<PK>>
  --
  install_profile_id <<FK>>
  local_alias
}
entity "session" as ss {
  * session_id <<PK>>
  --
  learner_id <<FK>>
  scenario_version_id <<FK>>
  package_apply_id <<FK>>
  judge_version_id <<FK>>
  session_no
  input_mode
  notice_ack_at
  started_at
  end_kind
  ended_at
  record_state
  record_state_at
}
entity "turn" as tn {
  * turn_id <<PK>>
  --
  session_id <<FK>>
  seq
  counterpart_line
  replaced_default
  response_kind
  chosen_ego_state
  free_text
}
entity "capture_event" as ce {
  * capture_event_id <<PK>>
  --
  turn_id <<FK>>
  is_correct
  captured_at
}
entity "device_use_log" as du {
  * device_use_id <<PK>>
  --
  turn_id <<FK>>
  device_kind
  used_at
}
entity "role_trace" as rt {
  * role_trace_id <<PK>>
  --
  turn_id <<FK>>
  from_role
  to_role
}
ln ||--o{ ss
ss ||--|{ tn
tn ||--o{ ce
tn ||--o{ du
tn ||--o{ rt
@enduml

### 7-2 엔티티 명세

| 엔티티 | 용도 | 핵심 컬럼 | 쓰기 주체 | 생애주기 |
|---|---|---|---|---|
| learner | PC 안 로컬 학습자 | local_alias | 학습자 | 삭제 시 회차와 함께 |
| session | 회차 | 판본·장면·판정 버전 FK · input_mode · end_kind · record_state | 시스템 | in_progress → ended/stopped → locked/deleted |
| turn | 차례 | counterpart_line · replaced_default(G3) · response_kind · chosen_ego_state · free_text | 시스템·학습자 | 회차와 함께 |
| capture_event | 포착 버튼 | is_correct | 학습자 | 회차와 함께 |
| device_use_log | 힌트·포착·삼각형 사용 | device_kind | 시스템 | 회차와 함께 |
| role_trace | 드라마 삼각형 역할 이동 | from_role · to_role | 시스템 | 회차와 함께 |

### 7-3 핵심 컬럼 설계 판단

- **record_state 상태 머신**: `open → locked | deleted`. `deleted` 는 행 삭제가 아니라 본문 컬럼(free_text·counterpart_line) 비움 + 상태 기록이다 [추론] — 정지 로그 점검(Intent [핵심 데이터] 정지 로그와 동의·익명화 기록)과 G9 이력을 잃지 않기 위함. 완전 삭제 요구 여부는 자료 없음 — 확인 필요.
- **end_kind**: `escaped | game_end | stopped_g1 | abandoned`. `stopped_g1` 회차는 지표 뷰에서 뺀다(SD_01 §10 [추론] 승계).
- `chosen_ego_state` 는 일곱 자아상태 키 — 일곱의 목록은 자료 없음(용어표 키로 받음). CHECK 대신 용어표 키 참조로 둔다.
- `replaced_default = TRUE` 이면 counterpart_line 은 YAML 기본 대사다(G3 결과). LLM 원문은 저장하지 않는다 [추론] — 수위 일탈 문장을 로컬에 쌓지 않기 위함.

## §8 D 판정·검증

### 8-1 ERD

@startuml
hide circle
skinparam backgroundColor #F3F1EB
skinparam shadowing false
skinparam linetype ortho
title D 판정-검증
entity "judgment" as jd {
  * judgment_id <<PK>>
  --
  turn_id <<FK>>
  model_prompt_version_id <<FK>>
  ego_state
  rationale
  confidence
  format_ok
  recorded
}
entity "researcher_label" as rl {
  * label_id <<PK>>
  --
  judgment_id <<FK>>
  researcher_alias
  gold_ego_state
  labeled_at
}
entity "agreement_run" as ar {
  * run_id <<PK>>
  --
  model_prompt_version_id <<FK>>
  sample_size
  agreement_rate <<derived>>
  passed
  run_at
}
jd ||--o{ rl
@enduml

### 8-2 엔티티 명세

| 엔티티 | 용도 | 핵심 컬럼 | 쓰기 주체 | 생애주기 |
|---|---|---|---|---|
| judgment | 자유 입력 LLM 판정 | ego_state · rationale · confidence · format_ok · recorded | 시스템 | 차례와 함께 |
| researcher_label | 연구자 정답 | gold_ego_state | 연구자 | 표본 판정 시 |
| agreement_run | 일치율 측정 | sample_size · agreement_rate · passed | 연구자·시스템 | 재측정마다 누적 |

### 8-3 핵심 컬럼 설계 판단

- `recorded` 는 G2 통과 여부다. `format_ok = FALSE` 이면 `recorded = FALSE` 를 CHECK 로 강제한다. 확신 하한 비교(`confidence < policy`)는 기준값이 자료 없음이라 애플리케이션 책임이다.
- `ego_state`·`rationale` 은 `format_ok = FALSE` 일 때 NULL 이어야 한다(깨진 판정을 남기지 않음).
- `agreement_rate` 는 유도인데 저장(§2-3). `passed` 는 기준값 미정이라 연구자가 기록한다.

## §9 E 안전·동의·반출

### 9-1 ERD

@startuml
hide circle
skinparam backgroundColor #F3F1EB
skinparam shadowing false
skinparam linetype ortho
title E 안전-동의-반출
entity "stop_log" as sl {
  * stop_log_id <<PK>>
  --
  session_id <<FK>>
  turn_id <<FK>>
  detect_source
  stopped_at
  resume_requested_at
  resolution
  resolved_at
}
entity "consent" as cs {
  * consent_id <<PK>>
  --
  learner_id <<FK>>
  status
  pseudonym_key
  agreed_at
  withdrawn_at
}
entity "export_batch" as eb {
  * batch_id <<PK>>
  --
  requested_by_alias
  exported_at
}
entity "export_item" as ei {
  * item_id <<PK>>
  --
  batch_id <<FK>>
  consent_id <<FK>>
  judgment_id <<FK>>
}
entity "anonymization_log" as al {
  * anon_log_id <<PK>>
  --
  batch_id <<FK>>
  removed_field
  removed_at
}
cs ||--o{ ei
eb ||--|{ ei
eb ||--o{ al
@enduml

### 9-2 엔티티 명세

| 엔티티 | 용도 | 핵심 컬럼 | 쓰기 주체 | 생애주기 |
|---|---|---|---|---|
| stop_log | 위기 정지 기록 | detect_source(keyword/llm/both) · resolution(resumed/ended) | 시스템·교수자 | 누적, 보존 기간 자료 없음 |
| consent | 연구 동의 | status(agreed/declined/withdrawn) · pseudonym_key | 학습자 | 철회까지 |
| export_batch · export_item | 익명 반출 | consent_id · judgment_id | 연구자 | 반출마다 |
| anonymization_log | 지운 고유 정보 내역 | removed_field | 시스템 | 반출마다 |

### 9-3 핵심 컬럼 설계 판단

- `pseudonym_key` 는 동의 단위로 익명화 **전에** 발급한다(SD_01 §7-3). 철회 시 이 키로 반출 이력을 찾는다. 키 생성 방식은 애플리케이션 책임.
- `stop_log` 에는 학습자 응답 원문을 넣지 않는다 — 감지 근거 종류만 둔다 [추론]. 자문단 점검(Intent [핵심 파트너] 위기 개입 전문가 자문단)에 원문이 필요한지는 자료 없음 — 확인 필요.

## §10 F 집필·감수

### 10-1 ERD

@startuml
hide circle
skinparam backgroundColor #F3F1EB
skinparam shadowing false
skinparam linetype ortho
title F 집필-감수
entity "submission" as sb {
  * submission_id <<PK>>
  --
  scenario_version_id <<FK>>
  submitted_at
}
entity "schema_check" as sc {
  * schema_check_id <<PK>>
  --
  submission_id <<FK>>
  field_name
  passed
  message
}
entity "review" as rv {
  * review_id <<PK>>
  --
  submission_id <<FK>>
  reviewer_alias
  chk_no_deg3_depiction
  chk_no_luring_line
  chk_culture
  chk_source
  decision
  reason
  reviewed_at
}
sb ||--|{ sc
sb ||--o{ rv
@enduml

### 10-2 엔티티 명세

| 엔티티 | 용도 | 핵심 컬럼 | 쓰기 주체 | 생애주기 |
|---|---|---|---|---|
| submission | 장면 제출 | scenario_version_id | 작가 | 재제출마다 1행 |
| schema_check | 필드별 검사 | field_name(stage/effect/hint/debrief) · passed | 시스템 | 제출마다 |
| review | 감수 | 4 점검 · decision · reason | 연구자 | 감수마다 |

### 10-3 핵심 컬럼 설계 판단

- `decision = 'approved'` 는 네 점검이 모두 TRUE 일 때만 허용(CHECK, G7). 반려는 `reason` 필수(SD_02 §10 두 뷰 같은 문구).

## §11 G 게이트·보고

### 11-1 ERD

@startuml
hide circle
skinparam backgroundColor #F3F1EB
skinparam shadowing false
skinparam linetype ortho
title G 게이트-보고
entity "gate_event" as ge {
  * gate_event_id <<PK>>
  --
  gate_code
  target_table
  target_id
  occurred_at
  release_requested_at
  released_at
  released_by_role
}
entity "group_report" as gr {
  * report_id <<PK>>
  --
  institution_id <<FK>>
  period_label
  input_mode
  judge_version_id <<FK>>
  session_count
  capture_rate <<derived>>
  escape_rate <<derived>>
  reported_at
}
entity "session" as ss {
  * session_id <<PK>>
}
ge }o..o| ss : target_table = session
@enduml

### 11-2 엔티티 명세

| 엔티티 | 용도 | 핵심 컬럼 | 쓰기 주체 | 생애주기 |
|---|---|---|---|---|
| gate_event | 게이트 발생·해제 이력 | gate_code · 다형 대상 · release_requested_at · released_at · released_by_role | 시스템·해제 주체 | 발생→(요청)→해제 |
| group_report | 기관 보고 증빙 | 모드·판정 버전별 수치 | 시스템(교수자 요청) | 학기마다 |

### 11-3 핵심 컬럼 설계 판단

- `gate_event` 는 다형 참조(`target_table`, `target_id`)라 FK 를 걸 수 없다. §16 에 주기 점검 쿼리를 둔다.
- `released_by_role` 은 SD_01 §11 해제 주체 열과 게이트별로 일치해야 한다(CHECK).
- `group_report` 는 G8 통과 행만 쓴다(애플리케이션 + v_gate_open 확인). 차단된 집단은 행을 만들지 않는다.

## §12 근거 역추적 구현

**경로 1 — S2 의 포착 성공률은 어느 판정 버전·장면 판본에서 왔는가**

```sql
SELECT m.session_id, m.capture_rate, s.judge_version_id, mpv.model_name, mpv.prompt_label,
       sv.game_title_key, sv.degree, sv.version_label, pa.package_version
FROM v_session_metric m
JOIN session s               ON s.session_id = m.session_id
JOIN model_prompt_version mpv ON mpv.model_prompt_version_id = s.judge_version_id
JOIN scenario_version sv     ON sv.scenario_version_id = s.scenario_version_id
JOIN package_apply pa        ON pa.package_apply_id = s.package_apply_id
WHERE s.learner_id = :learner_id;
```

**경로 2 — S1 판정 카드의 일치율은 어느 측정·표본에서 왔는가**

```sql
SELECT j.judgment_id, j.ego_state, j.rationale, ar.run_id, ar.agreement_rate, ar.sample_size, ar.run_at
FROM judgment j
JOIN agreement_run ar ON ar.model_prompt_version_id = j.model_prompt_version_id
                     AND ar.passed = TRUE
WHERE j.turn_id = :turn_id AND j.recorded = TRUE;
```

**경로 3 — S6 집단 통계의 한 행은 어느 회차들에서 왔는가(개인 식별 없이 판본까지만)**

```sql
SELECT gr.report_id, gr.input_mode, gr.session_count, COUNT(s.session_id) AS recount
FROM group_report gr
JOIN install_profile ip ON ip.institution_id = gr.institution_id
JOIN learner l          ON l.install_profile_id = ip.install_profile_id
JOIN session s          ON s.learner_id = l.learner_id
                       AND s.input_mode = gr.input_mode
                       AND s.judge_version_id = gr.judge_version_id
                       AND s.end_kind IN ('escaped','game_end')
WHERE gr.report_id = :report_id
GROUP BY gr.report_id, gr.input_mode, gr.session_count;
```

학기 경계(`period_label` → 기간)는 자료 없음이라 경로 3은 학기 필터 없이 판정 버전·모드로만 좁힌다.

@startuml
hide circle
skinparam backgroundColor #F3F1EB
skinparam shadowing false
skinparam linetype ortho
title 근거 역추적 경로
entity "S2 포착 성공률" as m {
  v_session_metric
}
entity "session" as s {
  * session_id <<PK>>
}
entity "model_prompt_version" as mpv {
  * model_prompt_version_id <<PK>>
}
entity "agreement_run" as ar {
  * run_id <<PK>>
}
entity "scenario_version" as sv {
  * scenario_version_id <<PK>>
}
entity "package_apply" as pa {
  * package_apply_id <<PK>>
}
entity "S6 group_report" as gr {
  * report_id <<PK>>
}
m }o--|| s : 경로 1
s }o--|| mpv : 경로 1-2
mpv ||--o{ ar : 경로 2
s }o--|| sv : 경로 1
s }o--|| pa : 경로 1
gr ||..o{ s : 경로 3 재집계
@enduml

## §13 게이트의 데이터 표현

| 게이트 | 판정 근거 데이터 | 차단 구현 | 해제 기록 |
|:--:|---|---|---|
| G0 | install_profile.free_input_allowed | CHECK: `free_input_allowed = FALSE` 인 설치본의 회차는 `input_mode = 'choice_only'` — 트리거(다른 테이블 값 참조) | gate_event G0 released_by_role = it_admin (재진단) |
| G1 | stop_log | 열린 G1 이 있는 회차에 turn 추가 금지 — 트리거 | stop_log.resolution · gate_event released_by_role = instructor |
| G2 | judgment.format_ok · confidence | CHECK `format_ok OR NOT recorded` · 확신 하한은 앱 | 해제는 다음 turn(선택지 응답) — gate_event released_by_role = learner |
| G3 | turn.replaced_default | 대체 시 gate_event 즉시 발생·해제(system) | released_by_role = system |
| G4 | agreement_run.passed | `model_prompt_version.status = 'approved'` 는 passed 측정이 있어야 — 트리거 | released_by_role = researcher |
| G5 | consent.status | 뷰 `v_export_eligible` 만 반출 입력 · export_item 삽입 시 동의 확인 트리거 | consent 변경(학습자) — released_by_role = learner |
| G6 | schema_check.passed | 실패 행이 있는 submission 의 review 삽입 금지 — 트리거 | 재제출 submission — released_by_role = writer |
| G7 | review.4 점검 · decision | CHECK: approved 는 4 점검 모두 TRUE · `scenario_version.bundle_version` 은 approved 에서만 | released_by_role = researcher |
| G8 | v_session_metric 집계 크기 | 최소 집단 크기 미정 → 앱이 판정, group_report 는 통과 행만 | released_by_role = operator |
| G9 | session.record_state | 같은 학습자 PC 에 `record_state = 'open'` 이고 끝난 회차가 있으면 새 회차 금지 — 트리거 | record_state 변경 — released_by_role = learner |

단일 판정 지점은 뷰 `v_gate_open` 이다. 화면(C1 레일·C2 블록)은 이 뷰만 읽는다.

## §14 IPO·UI 대 테이블 사상

### 14-1 IPO 단계 → 테이블

| IPO | 테이블 |
|---|---|
| 0.1·0.2 | install_profile (+ gate_event G0) |
| 0.3·0.4 | package_apply |
| 0.5 | help_contact |
| 1.1 | session.notice_ack_at |
| 1.2 | turn.counterpart_line · replaced_default (+ gate_event G3) |
| 1.3 | turn.response_kind · chosen_ego_state · free_text |
| 1.4 | stop_log (+ gate_event G1) |
| 1.5 | judgment (+ gate_event G2) |
| 1.6 | capture_event · device_use_log · role_trace |
| 1.7·1.8 | session.end_kind · ended_at |
| 2.1·2.2 | v_session_metric · v_learner_trend (뷰) |
| 2.3 | consent |
| 2.4 | session.record_state (+ gate_event G9) |
| 3.1 | model_prompt_version(candidate) |
| 3.2 | researcher_label |
| 3.3·3.4 | agreement_run · model_prompt_version.status (+ gate_event G4) |
| 4.1~4.4 | v_export_eligible · consent.pseudonym_key · export_batch · export_item · anonymization_log |
| 5.1~5.4 | submission · schema_check · review · scenario_version.bundle_version |
| 6.1~6.3 | group_report (+ gate_event G8) |

### 14-2 UI 컴포넌트 → 테이블

| 컴포넌트 | 테이블·뷰 |
|---|---|
| C1 진행 레일 | package_apply · session(judge_version_id·input_mode) · scenario_version · v_gate_open |
| C2 차단 블록 | v_gate_open · gate_event.release_requested_at |
| C3 정지 오버레이 | stop_log · help_contact |
| C4 판정 카드 | judgment · agreement_run |
| C5 지표 추이 | v_learner_trend · group_report |
| C6 이중 입력기 | install_profile.free_input_allowed · turn |

UC 사후조건 대응: 개별 UC 문서가 없어 UC_00 행 기준으로만 대응한다 — UC1→session.end_kind, UC2→judgment, UC3→stop_log, UC4→(뷰 조회, 변화 없음), UC5→session.record_state, UC6→agreement_run·model_prompt_version.status, UC7→export_*, UC8→submission·review, UC9→install_profile·package_apply·help_contact, UC10→group_report.

## §15 무결성 제약과 인덱스

| 근거(게이트·원천) | 제약 | 강제 위치 |
|---|---|---|
| 원칙 5 · G2 | `chk_judgment_g2`: `format_ok = TRUE OR (recorded = FALSE AND ego_state IS NULL AND rationale IS NULL)` | CHECK |
| G2 확신 하한 | confidence < policy('judge_confidence_min') → recorded = FALSE | 애플리케이션(기준값 자료 없음) |
| G7 | `chk_review_g7`: approved 이면 4 점검 TRUE · rejected 이면 reason NOT NULL | CHECK |
| G7 · 5.4 | `chk_sv_bundle`: bundle_version IS NULL OR status = 'approved' | CHECK |
| X3 | `chk_sv_degree`: degree IN (1,2,3) | CHECK |
| G9 | `chk_session_record_state` 열거 · 새 회차 금지 | CHECK + 트리거 |
| G0 | 설치본 자유 입력 차단 시 choice_only | 트리거 |
| G1 · G4 · G5 · G6 | §13 | 트리거 |
| G8 | 최소 집단 크기 | 애플리케이션(기준값 자료 없음) |
| 게이트 해제 주체 | `chk_gate_releaser` (게이트별 역할 고정) | CHECK |
| 판본 중복 | `uq_sv_version (game_title_key, degree, version_label)` · `uq_turn_seq (session_id, seq)` · `uq_consent_pseudo (pseudonym_key)` | UNIQUE |

트리거는 DBMS 별 문법이 달라 DDL 에는 **명세 주석**으로만 싣는다. 이 규칙들은 구현 전까지 애플리케이션이 강제한다 — 숨기지 않고 §18 에 남긴다.

### 다형 참조 점검

```sql
-- gate_event 대상이 사라진 고아 행
SELECT ge.gate_event_id FROM gate_event ge
WHERE ge.target_table = 'session'
  AND NOT EXISTS (SELECT 1 FROM session s WHERE s.session_id = ge.target_id);
```
같은 형태를 target_table 값(install_profile·turn·judgment·model_prompt_version·consent·submission·group_report)마다 주기적으로 돌린다.

### 인덱스

`session(learner_id, judge_version_id)` · `turn(session_id)` · `judgment(model_prompt_version_id, recorded)` · `gate_event(target_table, target_id, released_at)` · `consent(learner_id)`.

## §16 보존·마스킹·감사

- 민감 정보: 자유 입력·상대역 대사는 로컬에만. 실명 컬럼 없음. 기관명은 `display_name_masked`.
- 마스킹 조회: 연구자 화면(S4)은 `v_export_eligible` 를 통해 가명 키만 본다. 학습자 별칭은 노출하지 않는다.
- 반출 감사: export_batch · export_item · anonymization_log 3종으로 누가 언제 무엇을 지우고 내보냈는지 남긴다(IRB 사후 점검 — Intent [혜택] IRB 심의 위원회).
- 보존 기간: 정지 로그·회차 기록·반출 이력 모두 **자료 없음 — 확인 필요**. 기간 상수는 policy_setting 키만 둔다.
- 삭제: record_state = 'deleted' 는 본문 비움 [추론] — 완전 삭제 요건 확인 필요.

## §17 DDL 전문

별도 파일 `ddbm_ddl.sql` 로 싣는다(아래 파일 블록). 생성 순서는 FK 위상 정렬: policy_setting → institution → glossary_version → model_prompt_version → install_profile → package_apply → help_contact → scenario_version → learner → session → turn → judgment → researcher_label → agreement_run → capture_event → device_use_log → role_trace → stop_log → consent → export_batch → export_item → anonymization_log → submission → schema_check → review → gate_event → group_report → 뷰.

## §18 미해결·확인 필요

- **DDL 실행 검증 3종(무오류·멱등·위반 거부) 미수행** — DBMS 를 정하고 실행해야 한다.
- 대상 DBMS — 자료 없음(로컬 설치형이라는 것만 원천에 있음). DDL 의 `IF NOT EXISTS`·`CREATE OR REPLACE VIEW` 는 표준 외 구문이다.
- 개별 UC 사후조건·BR 미입력 — 제약 근거를 게이트·원천 블록으로 대신했다.
- 포착 성공률·탈출률 산출식 정의 — 자료 없음, 잠정식 [추론].
- 일곱 자아상태 목록 · 판정 확신 하한 · 일치율 기준 · 최소 집단 크기 · 철회 기한 · 보존 기간 — 자료 없음(policy_setting 키만).
- 트리거 6종(G0·G1·G4·G5·G6·G9) — 명세만, 구현은 DBMS 결정 후.
- 기록 삭제가 본문 비움인지 완전 삭제인지, 정지 로그에 응답 원문이 필요한지 — 확인 필요.
- 학기(period_label) 정의 · 사용자 인증·역할 — 자료 없음.
- 렌더 링크는 플랫폼이 생성한다 — 이 문서에서는 렌더 검증을 수행하지 않았다.
# SD_04 아키텍처 설계서 — DDBM 캔버스 (심리게임 실습 시뮬레이터)

| 항목 | 값 |
|---|---|
| 입력 | `UC_00_개요_DDBM캔버스.md` · `SD_01_프로세스설계서_DDBM캔버스.md` · `SD_03_데이터베이스설계서_DDBM캔버스.md` · `ddbm_ddl.sql` |
| 개별 UC 문서 | 미입력 — UC 단위는 UC_00 §3 의 10건으로 판정한다 |
| 공통모듈 설계서 | **입력 없음** — §7 은 시스템 내부 공통 기능(M02·M12)의 연계만 다룬다 |
| 시스템명 | 자료 없음 — 확인 필요 (`심리게임 실습 시뮬레이터`로 부른다 [추론]) |

## §1 목적과 표기

### 1-1 이 문서가 답하는 질문

| 질문 | 답하는 절 |
|---|---|
| 어느 모듈이 어느 테이블에 쓰는가 | §3 |
| 어느 모듈이 어느 유스케이스를 주도하는가 | §3 |
| 게이트는 어느 두 모듈 사이에 서는가 | §2-1 · §5 |
| 모듈끼리 누가 누구를 부르는가, 순환은 없는가 | §6 |
| 각 모듈이 밖에 내놓는 인터페이스는 무엇인가 | §8 |

### 1-2 ArchiMate 3.2 표기

**요소**

| 계층 | 매크로 | 이 문서에서의 쓰임 |
|---|---|---|
| Business | `Business_Actor` · `Business_Process` · `Business_Service` · `Business_Object` · `Business_Event` | 액터(UC_00 §4), 프로세스 P0~P6(SD_01), 실습·품질·운영 서비스 |
| Application | `Application_Component` · `Application_Service` · `Application_Function` · `Application_Interface` · `Application_DataObject` | 모듈 M01~M13 |
| Technology | `Technology_Node` · `Technology_Service` · `Technology_Artifact` | 기관 실습실 PC, 로컬 DB, Ollama 로컬 실행, DDL·YAML·갱신 꾸러미 |

**관계**

| 관계 | 매크로 | 의미 |
|---|---|---|
| Assignment | `Rel_Assignment(a,b)` | 행위자가 프로세스를 수행 · 노드가 서비스를 제공 |
| Realization | `Rel_Realization_Up(a,b)` | 하위가 상위를 실현 (모듈이 서비스를 실현) |
| Serving | `Rel_Serving_Up(a,b)` | 제공 (a 가 b 에 서비스 제공 — 의존 도면에서는 b 가 a 를 호출) |
| Access | `Rel_Access(a,b)` | 데이터 읽기·쓰기 |
| Composition | `Rel_Composition(a,b)` | 구성 |
| Triggering | `Rel_Triggering(a,b)` | 순서 유발 |
| Association | `Rel_Association(a,b)` | 느슨한 연관 |
| Flow | `Rel_Flow(a,b)` | 산출물 흐름 |
| Specialization | `Rel_Specialization_Up(a,b)` | 상속·구체화 |

## §2 모듈화 원칙

### 2-1 세 가지 기준

| 기준 | 내용 | 이 시스템에서의 적용 결과 |
|---|---|---|
| 1. 데이터 소유 | 한 테이블 묶음의 쓰기 권한은 한 모듈만 | SD_03 27개 테이블을 13개 모듈에 배타 배정(§3). `model_prompt_version`·`scenario_version` 은 상태를 바꾸는 승인 모듈(M06·M10)이 소유 |
| 2. 유스케이스 정합 | 한 UC 는 한 모듈이 주도 | UC1~UC10 각 1개 주도 모듈(§3) |
| 3. 게이트 경계 | 게이트를 사이에 둔 두 행위는 다른 모듈 | 아래 표. G5 때문에 동의 기록(M13)과 반출(M08)을, G6 때문에 형식 검사(M09)와 감수(M10)를 갈랐다 |

| 게이트 | 앞 행위(모듈) | 뒤 행위(모듈) | 기준 3 충족 |
|:--:|---|---|:--:|
| G0 | 사양 판정(M01) | 자유 입력 허용(M03) | 충족 |
| G1 | 위기 감지(M04) | 다음 차례 진행(M03) | 충족 |
| G2 | 판정 형식·확신 확인(M05) | 판정 기록 사용(M07·M06) | 충족 |
| G3 | 상대역 생성(로컬 LLM, 외부) | 대사 표시(M03) | 충족(경계는 시스템 밖 LLM 과 M03 사이) |
| G4 | 일치율 측정·승인(M06) | 갱신 꾸러미 편입(M01) | 충족 |
| G5 | 동의 기록(M13) | 익명 반출(M08) | 충족 |
| G6 | 스키마 검사(M09) | 감수(M10) | 충족 |
| G7 | 감수 승인(M10) | 묶음 편입·배포(M01) | 충족 |
| G8 | 집계(M07) | 기관 보고(M11) | 충족 |
| G9 | 회차 종료(M03) | 다음 회차 시작(M03) | **미충족** — §9 예외 |

### 2-2 아키타입 9종

| 코드 | 아키타입 | 하는 일 | 전형적 인터페이스 |
|---|---|---|---|
| IN | 수집 | 외부 입력을 시스템 안으로 들인다 | `POST /{res}` · `POST /{res}/import` |
| VA | 검증 | 누락·형식·규칙을 판정한다 | `POST /{res}/validate` · `GET /{res}/findings` |
| RF | 참조 | 기준 데이터를 조회·판본 고정한다 | `GET /{res}` · `POST /{res}/pin` |
| GE | 생성 | 산출물 초안을 만든다 | `POST /{res}/compose` · `GET /{res}/{id}` |
| RV | 검토 | 두 대상을 비교하고 차이를 남긴다 | `POST /{res}/compare` |
| AP | 승인 | 단계 승인과 게이트를 판정·해제한다 | `POST /{res}/approve` · `POST /gates/{code}/clear` |
| EX | 반출 | 외부로 내보내고 감사 기록을 남긴다 | `POST /{res}/export` · `POST /{res}/dispatch` |
| EV | 근거 | 근거를 부착하고 역추적을 제공한다 | `POST /evidence` · `GET /trace/{type}/{id}` |
| RU | 실행 | 작업을 돌리고 재현 가능하게 기록한다 | `POST /runs` · `GET /runs/{id}` |

가감 없음. 9종 그대로 쓴다.

### 2-3 아키타입 분포와 해석

| 코드 | 모듈 | 수 |
|:--:|---|:--:|
| IN | M01 · M13 | 2 |
| VA | M04 · M05 · M09 | 3 |
| RF | M02 | 1 |
| GE | M07 | 1 |
| RV | M06 | 1 |
| AP | M10 | 1 |
| EX | M08 · M11 | 2 |
| EV | M12 | 1 |
| RU | M03 | 1 |

**해석** — 검증(VA)이 가장 많고 반출(EX)이 둘이다. 이 시스템은 산출물을 만드는 시스템이 아니라 **학습자의 응답을 안전하게 받아 판정하고, 밖으로 나가는 것을 좁게 거르는 시스템**이다(Intent [핵심 이네이블러] 위기 감지·정지 장치 · 판정 출력 규격과 선택지 되돌림 · Intent [핵심 데이터] 머리글 "로컬에만"). 생성(GE)이 지표 산출 하나뿐인 것도 같은 성질이다 — 대사 생성은 시스템 밖 로컬 LLM 이 하고, 시스템은 그 출력을 검사(G3)만 한다. 반출이 둘인 것은 외부로 나가는 경로가 정확히 둘(익명 표본·집단 통계, SD_03 §1 원칙 1)이기 때문이다.

## §3 모듈 목록

| ID | 모듈 | 아키타입 | 주도 UC | 프로세스 | 쓰기 소유 테이블 |
|:--:|---|:--:|---|---|---|
| M01 | 실습 환경 설치·갱신 | IN | UC9 | P0 | institution · install_profile · package_apply · help_contact |
| M02 | 용어·정책 참조 | RF | — (공통) | 전 프로세스 | glossary_version · policy_setting |
| M03 | 장면 실습 엔진 | RU | UC1 · UC5 | P1 · P2 2.4 | learner · session · turn · capture_event · device_use_log · role_trace |
| M04 | 위기 감지·정지 | VA | UC3 | P1 1.4 | stop_log |
| M05 | 자유 입력 판정 | VA | UC2 | P1 1.5 | judgment |
| M06 | 판정 일치율 재검증 | RV | UC6 | P3 | model_prompt_version · researcher_label · agreement_run |
| M07 | 지표 산출 | GE | UC4 | P2 2.1·2.2 · P6 6.1 | (테이블 없음) 뷰 v_session_metric · v_learner_trend |
| M08 | 익명 표본 반출 | EX | UC7 | P4 4.2~4.4 | export_batch · export_item · anonymization_log |
| M09 | 장면 제출·형식 검사 | VA | UC8 | P5 5.1·5.2 | submission · schema_check |
| M10 | 장면 감수·묶음 승인 | AP | — (UC8 보조) | P5 5.3·5.4 | review · scenario_version |
| M11 | 기관 집단 보고 | EX | UC10 | P6 6.2·6.3 | group_report |
| M12 | 게이트 원장 | EV | — (공통) | 전 프로세스 | gate_event (+ 뷰 v_gate_open) |
| M13 | 연구 동의 기록 | IN | — (UC7 선행) | P2 2.3 · P4 4.1 | consent (+ 뷰 v_export_eligible) |

배정 점검: DDL 테이블 27개 = M01 4 + M02 2 + M03 6 + M04 1 + M05 1 + M06 3 + M08 3 + M09 2 + M10 2 + M11 1 + M12 1 + M13 1 = 27. **미배정 0건, 중복 0건.** 뷰 4개는 계산 지점 모듈에 배정(M07 2 · M12 1 · M13 1).

**읽기 전용 기준 데이터의 관리와 소비**
- `glossary_version`·`policy_setting`(M02): M03(화면·프롬프트 문구), M09(title_key 검사), M01(꾸러미 판본), M05·M11(임계값 — 값은 자료 없음)이 읽는다.
- `scenario_version`(M10 소유): M03 이 장면 판본을, M01 이 묶음 판본을 읽는다.
- `model_prompt_version`(M06 소유): M01 이 승인 판본을 읽어 꾸러미에 넣고, M03 이 회차의 판정 버전으로 고정한다.

**주도 모듈이 없는 모듈** — M02·M12 는 공통 기능, M10 은 UC8 의 보조(감수), M13 은 UC7 의 선행 단계다. UC 를 새로 만들지 않기 위해 주도 UC 를 비워 둔다(§9).

## §4 전체 아키텍처

@startuml
!include <archimate/Archimate>
skinparam backgroundColor #FFFFFF
skinparam nodesep 18
skinparam ranksep 26

package "비즈니스 계층" {
  Business_Actor(ba1, "학습자")
  Business_Actor(ba2, "교류분석 연구자")
  Business_Actor(ba3, "협력 시나리오 작가")
  Business_Actor(ba4, "도입 기관 전산 담당")
  Business_Actor(ba5, "실습 수업 교수자")
  Business_Service(bs1, "장면 실습 서비스")
  Business_Service(bs2, "품질-연구 서비스")
  Business_Service(bs3, "기관 운영 서비스")
}
package "애플리케이션 계층" {
  package "학습 실습" {
    Application_Component(m03, "M03 장면 실습 엔진 (RU)")
    Application_Component(m04, "M04 위기 감지-정지 (VA)")
    Application_Component(m05, "M05 자유 입력 판정 (VA)")
    Application_Component(m07, "M07 지표 산출 (GE)")
    Application_Component(m13, "M13 연구 동의 기록 (IN)")
  }
  package "품질-연구" {
    Application_Component(m06, "M06 일치율 재검증 (RV)")
    Application_Component(m08, "M08 익명 표본 반출 (EX)")
    Application_Component(m09, "M09 제출-형식 검사 (VA)")
    Application_Component(m10, "M10 감수-묶음 승인 (AP)")
  }
  package "기관 운영-공통" {
    Application_Component(m01, "M01 설치-갱신 (IN)")
    Application_Component(m11, "M11 기관 집단 보고 (EX)")
    Application_Component(m02, "M02 용어-정책 참조 (RF)")
    Application_Component(m12, "M12 게이트 원장 (EV)")
  }
}
package "기술 계층" {
  Technology_Node(tn1, "기관 실습실 PC")
  Technology_Service(ts1, "로컬 DB")
  Technology_Service(ts2, "Ollama 로컬 실행")
  Technology_Artifact(ta1, "ddbm_ddl.sql")
}

Rel_Assignment(ba1, bs1)
Rel_Assignment(ba2, bs2)
Rel_Assignment(ba3, bs2)
Rel_Assignment(ba4, bs3)
Rel_Assignment(ba5, bs3)
Rel_Realization_Up(m03, bs1)
Rel_Realization_Up(m06, bs2)
Rel_Realization_Up(m10, bs2)
Rel_Realization_Up(m01, bs3)
Rel_Realization_Up(m11, bs3)
Rel_Assignment(tn1, ts1)
Rel_Assignment(tn1, ts2)
Rel_Realization_Up(ta1, ts1)
Rel_Serving_Up(ts1, m12)
Rel_Serving_Up(ts2, m05)
Rel_Serving_Up(ts2, m03)
@enduml

**읽는 법** — 위에서 아래로 사람 → 모듈 → 기계다. 다섯 액터가 세 서비스를 쓰고, 각 서비스는 한 덩어리의 모듈이 실현한다(대표 실현 선만 그렸다). 기술 계층은 **기관 실습실 PC 한 대**뿐이다 — 서버·외부 API 가 없다는 원천 결정(UC_00 §6 X6)이 도면에서 노드 하나로 드러난다. 로컬 DB 는 모든 모듈이 쓰지만 대표로 M12 에만 선을 그었고, Ollama 는 LLM 을 부르는 두 모듈(M03 상대역, M05 판정)에만 닿는다. M04 의 LLM 판단 겹침과 M06 의 후보 판정도 Ollama 를 쓰나 요소 수 제한으로 생략했다. 요소 25개.

## §5 프로세스 대 모듈 배치

@startuml
!include <archimate/Archimate>
skinparam backgroundColor #FFFFFF
skinparam nodesep 18
skinparam ranksep 26

package "비즈니스 계층 - 프로세스" {
  Business_Process(p0, "P0 환경 준비-갱신")
  Business_Process(p1, "P1 장면 실습")
  Business_Process(p2, "P2 회차 마무리")
  Business_Process(p3, "P3 판정 재검증")
  Business_Process(p4, "P4 표본 반출")
  Business_Process(p5, "P5 장면 제출-공급")
  Business_Process(p6, "P6 집단 보고")
}
package "애플리케이션 계층 - 모듈" {
  Application_Component(m01, "M01 설치-갱신 (IN)")
  Application_Component(m03, "M03 실습 엔진 (RU)")
  Application_Component(m04, "M04 위기 감지 (VA)")
  Application_Component(m05, "M05 판정 (VA)")
  Application_Component(m07, "M07 지표 (GE)")
  Application_Component(m13, "M13 동의 (IN)")
  Application_Component(m06, "M06 재검증 (RV)")
  Application_Component(m08, "M08 반출 (EX)")
  Application_Component(m09, "M09 형식 검사 (VA)")
  Application_Component(m10, "M10 감수 (AP)")
  Application_Component(m11, "M11 보고 (EX)")
  Application_Component(m12, "M12 게이트 원장 (EV)")
}

Rel_Serving_Up(m01, p0)
Rel_Serving_Up(m03, p1)
Rel_Serving_Up(m04, p1)
Rel_Serving_Up(m05, p1)
Rel_Serving_Up(m07, p2)
Rel_Serving_Up(m13, p2)
Rel_Serving_Up(m03, p2)
Rel_Serving_Up(m06, p3)
Rel_Serving_Up(m13, p4)
Rel_Serving_Up(m08, p4)
Rel_Serving_Up(m09, p5)
Rel_Serving_Up(m10, p5)
Rel_Serving_Up(m07, p6)
Rel_Serving_Up(m11, p6)
Rel_Triggering(p5, p0)
Rel_Triggering(p3, p0)
Rel_Triggering(p0, p1)
Rel_Triggering(p1, p2)

note bottom of m12
  모든 게이트 G0~G9 의 발생-해제를
  기록한다. 차단 판정은 v_gate_open 한 곳.
end note
note bottom of m04
  G1: M04 가 막고 M03 이 멈춘다
end note
note bottom of m13
  G5: M13 동의가 없으면 M08 반출 불가
end note
note bottom of m09
  G6: M09 통과 전 M10 감수 불가
end note
@enduml

**읽는 법** — 위 줄은 SD_01 의 프로세스 일곱 개, 아래 줄은 그 단계를 수행하는 모듈이다. 한 프로세스에 모듈이 둘 이상 붙은 곳(P1·P2·P4·P5·P6)이 곧 게이트가 서는 곳이다 — 같은 프로세스 안이라도 게이트를 사이에 둔 행위는 다른 모듈이 맡는다(§2-1). 프로세스 사이 화살표는 SD_01 §2 의 시간축이고, P3·P5 가 P0 를 유발하는 것은 승인 판본이 갱신 꾸러미로 들어가는 버전 사슬(SD_01 §10)이다. M12 는 모든 프로세스에 걸리므로 선 대신 주석으로 표시했다. 요소 19개.

## §6 모듈 간 의존

@startuml
!include <archimate/Archimate>
skinparam backgroundColor #FFFFFF
skinparam nodesep 18
skinparam ranksep 26

package "애플리케이션 계층 - 의존" {
  Application_Component(m11, "M11 보고 (EX)")
  Application_Component(m08, "M08 반출 (EX)")
  Application_Component(m07, "M07 지표 (GE)")
  Application_Component(m13, "M13 동의 (IN)")
  Application_Component(m03, "M03 실습 엔진 (RU)")
  Application_Component(m04, "M04 위기 감지 (VA)")
  Application_Component(m01, "M01 설치-갱신 (IN)")
  Application_Component(m06, "M06 재검증 (RV)")
  Application_Component(m10, "M10 감수 (AP)")
  Application_Component(m09, "M09 형식 검사 (VA)")
  Application_Component(m05, "M05 판정 (VA)")
  Application_Component(m02, "M02 용어-정책 (RF)")
  Application_Component(m12, "M12 게이트 원장 (EV)")
}

Rel_Serving_Up(m07, m11)
Rel_Serving_Up(m01, m11)
Rel_Serving_Up(m13, m08)
Rel_Serving_Up(m05, m08)
Rel_Serving_Up(m03, m08)
Rel_Serving_Up(m03, m07)
Rel_Serving_Up(m03, m13)
Rel_Serving_Up(m04, m03)
Rel_Serving_Up(m05, m03)
Rel_Serving_Up(m01, m03)
Rel_Serving_Up(m10, m03)
Rel_Serving_Up(m02, m03)
Rel_Serving_Up(m01, m04)
Rel_Serving_Up(m06, m01)
Rel_Serving_Up(m10, m01)
Rel_Serving_Up(m02, m01)
Rel_Serving_Up(m05, m06)
Rel_Serving_Up(m09, m10)
Rel_Serving_Up(m02, m09)
Rel_Serving_Up(m02, m05)
Rel_Serving_Up(m12, m03)

note bottom of m12
  M12 는 아무도 부르지 않는 말단이다.
  M01 M03 M04 M05 M06 M08 M09 M10 M11 M13
  전부가 게이트 기록-조회로 M12 를 부른다.
  (선은 M03 만 그렸다)
end note
@enduml

**읽는 법** — `Rel_Serving_Up(a, b)` 는 "a 가 b 에 제공한다", 곧 **b 가 a 를 부른다**. 위쪽일수록 소비자(보고·반출), 아래쪽일수록 공급자(용어·게이트)다. 판정 버전은 M03 이 M01 의 판본에서 받아 M05 에 넘기므로 M05 는 M06 을 부르지 않는다 — 이 한 가지 결정이 M06→M05 와 M05→M06 의 순환을 끊는다. M09 는 M10 을 부르지 않고 M10 이 M09 의 형식 통과 목록을 가져간다(감수 대기열은 끌어오기). 요소 14개.

### 6-1 의존 규칙 점검

| 순환 의존 | 말단 모듈 | 최다 피의존 모듈 | 데이터 소유 중복 |
|---|---|---|---|
| **없음** — 위상 순서: M12 · M02 → M05 · M09 → M06 · M10 → M01 → M04 → M03 → M07 · M13 → M11 · M08 | M12(게이트 원장) · M02(용어·정책) — 둘 다 나가는 호출 0 | M12 (10개 모듈이 호출) · 다음 M02 (4) · M03 (4) | **없음** (27/27 배타 배정). 단 G9 는 기준 3 예외 — §9 |

모두가 쓰는 M12 는 말단이다. M12 가 게이트 해제 시 다른 모듈을 직접 부르면(예: 해제 후 M03 회차 재개 호출) 즉시 순환이 생긴다 — 해제 후속 동작은 **각 소유 모듈이 v_gate_open 을 다시 읽어** 처리한다.

## §7 공통모듈 연계

공통모듈 설계서는 입력되지 않았다. 아래는 시스템 안에서 공통 역할을 하는 M02·M12 의 참조 관계다.

@startuml
!include <archimate/Archimate>
skinparam backgroundColor #FFFFFF
skinparam nodesep 18
skinparam ranksep 26

package "애플리케이션 계층 - 업무 모듈" {
  Application_Component(m01, "M01 설치-갱신 (IN)")
  Application_Component(m03, "M03 실습 엔진 (RU)")
  Application_Component(m05, "M05 판정 (VA)")
  Application_Component(m09, "M09 형식 검사 (VA)")
  Application_Component(m11, "M11 보고 (EX)")
}
package "애플리케이션 계층 - 공통 기능" {
  Application_Component(m02, "M02 용어-정책 참조 (RF)")
  Application_Component(m12, "M12 게이트 원장 (EV)")
  Application_Service(as1, "title_key 조회-판본 고정")
  Application_Service(as2, "게이트 기록-열린 게이트 조회")
  Application_DataObject(do1, "glossary_version")
  Application_DataObject(do2, "policy_setting")
  Application_DataObject(do3, "gate_event")
}
package "기술 계층" {
  Technology_Artifact(ta1, "glossary.yaml")
}

Rel_Realization_Up(m02, as1)
Rel_Realization_Up(m12, as2)
Rel_Access(m02, do1)
Rel_Access(m02, do2)
Rel_Access(m12, do3)
Rel_Realization_Up(ta1, do1)
Rel_Serving_Up(as1, m01)
Rel_Serving_Up(as1, m03)
Rel_Serving_Up(as1, m09)
Rel_Serving_Up(as1, m05)
Rel_Serving_Up(as2, m03)
Rel_Serving_Up(as2, m11)
@enduml

**읽는 법·참조 규칙**
1. 업무 모듈은 공통 기능의 **서비스**만 부르고 테이블(`glossary_version`·`policy_setting`·`gate_event`)에 직접 쓰지 않는다.
2. 번역어 본문은 glossary.yaml 파일이 원본이고 `glossary_version` 은 판본 메타만 둔다(SD_03 §6-3). 화면·프롬프트·장면은 title_key 로만 참조한다(Intent [핵심 이네이블러] 용어표와 title_key 참조 구조).
3. `policy_setting` 값은 전부 자료 없음이다. 소비 모듈은 값이 NULL 이면 **차단 쪽으로** 동작한다 [추론] — 예: 최소 집단 크기 미정이면 M11 은 보고하지 않는다.
4. 게이트 차단 판정은 M12 의 열린 게이트 조회 한 곳에서만 한다(SD_03 §13). 업무 모듈이 자체 판정 로직을 복제하지 않는다.

## §8 제공 인터페이스 — API 도출 근거

| 모듈 | 아키타입 | 제공 인터페이스(모양) | 주 소비자 |
|:--:|:--:|---|---|
| M01 | IN | 사양 진단 등록 · 꾸러미 적용 등록(import) · 연락처 등록 · 설치 프로파일 조회 | 전산 담당(S0) · M03 · M04 · M11 |
| M13 | IN | 동의 등록·변경(철회 포함) · 가명 키 발급 · 반출 가능 대상 조회 | 학습자(S2) · M08 |
| M02 | RF | 용어표 판본 조회·고정(pin) · 정책 키 조회 | M01 · M03 · M05 · M09 |
| M03 | RU | 회차 시작(run) · 차례 진행 · 포착·힌트 기록 · 회차 종료 · 기록 잠금·삭제 · 회차 조회 | 학습자(S1·S2) · M07 · M08 · M13 |
| M04 | VA | 위기 검사(validate) · 정지 기록 조회(findings) · 재개 요청·확인 | M03 · 교수자(S1-X) |
| M05 | VA | 판정 요청(validate) · 판정 조회(findings, recorded 만) | M03 · M06 · M08 |
| M09 | VA | 장면 제출 · 스키마 검사(validate) · 검사 결과 조회(findings) | 작가(S5-W) · M10 |
| M06 | RV | 표본 정답 등록 · 일치율 측정(compare) · 승인 판본 조회 | 연구자(S3) · M01 |
| M07 | GE | 회차 지표 산출·조회(compose) · 학습자 추이 조회 | 학습자(S2) · M11 |
| M10 | AP | 감수 결과 등록·승인(approve) · 반려 · 승인 장면·묶음 판본 조회 | 연구자(S5-R) · M01 · M03 |
| M08 | EX | 반출 묶음 생성(export) · 익명화 내역 조회 | 연구자(S4) |
| M11 | EX | 집단 보고 생성(export) · 보고 조회 | 교수자(S6) |
| M12 | EV | 게이트 발생 기록 · 해제 요청 · 해제(clear) · 열린 게이트 조회 · 대상별 게이트 이력(trace) | 전 모듈 · 화면 C1·C2 |

같은 아키타입은 같은 모양이다 — VA 세 모듈(M04·M05·M09)은 모두 `validate` + `findings` 쌍, EX 두 모듈(M08·M11)은 모두 `export` + 감사 조회 쌍. 게이트 해제는 M12 의 `clear` 하나로 모으되, 호출 권한은 SD_01 §11 해제 주체(DDL `chk_gate_releaser`)를 따른다. 세부 엔드포인트·게이트웨이 배치는 API 문서로 넘긴다. 외부 API 는 없다(UC_00 §6 X6) — 이 인터페이스들은 PC 안 애플리케이션 내부 경계다.

## §9 미해결·확인 필요

- **기준 3 예외 — G9**: 회차 종료와 다음 회차 시작이 둘 다 M03 안에 있다. `record_state` 는 `session` 의 컬럼이고 기준 1(데이터 소유)이 우선하므로 분리하지 않았다. 충돌하지 않는 이유: G9 판정 자체는 M12 의 열린 게이트 조회로 하고 M03 은 그 결과만 읽는다. 별도 모듈로 떼려면 `record_state` 를 별도 테이블로 분리하는 SD_03 개정이 먼저다.
- **UC5 주도 모듈**: UC5(회차기록잠금삭제)는 M03 이 주도한다 — 위와 같은 이유. UC 정합상 M03 이 UC1·UC5 두 개를 주도한다.
- **주도 UC 없는 모듈**: M02·M12(공통), M10(UC8 보조), M13(UC7 선행). 개별 UC 문서에서 UC8 을 제출/감수로, UC7 을 동의/반출로 나눌지 확인 필요 — 나누면 M10·M13 이 주도 모듈이 된다.
- **소유 애매한 기준 데이터**: `policy_setting` 의 쓰기 주체는 SD_03 에서 "운영"이며, 운영 주체 액터(G8 해제 주체 포함)는 UC_00 에 없다 — 자료 없음, 확인 필요.
- **institution 소유**: M01 에 두었으나 M11 도 기관 단위로 보고한다. 읽기만 하므로 중복 소유는 아니다.
- **M04 의 LLM 사용**: 위기 감지는 키워드와 LLM 판단을 겹친다. M04 가 Ollama 를 직접 쓰는지, M05 를 거치는지 정하지 않았다 — M05 를 거치면 판정 버전 정책(G2)에 위기 판단이 섞이므로 직접 사용을 권한다 [추론].
- **트리거 6종**: SD_03 에서 명세만 있는 트리거는 해당 소유 모듈(G0 M03 · G1 M03 · G4 M06 · G5 M08 · G6 M10 · G9 M03)이 구현 전까지 애플리케이션 단에서 강제한다.
- **공통모듈 설계서**: 입력 없음. 외부 공통모듈이 생기면 M02·M12 와의 중복을 점검해야 한다.
- **사용자 인증·역할**: 자료 없음 — `clear` 호출 권한을 누가 검사할지 정해지지 않았다.
- 렌더 링크는 플랫폼이 생성한다 — 이 문서에서는 렌더 검증을 수행하지 않았다.

## 관련 문서

- /Users/woo/DevOps/claude_sdd/backend/.tmp/ddbm-tmux/in-mxrackjd-759543a2-UC_00_개요_DDBM캔버스.md
- /Users/woo/DevOps/claude_sdd/backend/.tmp/ddbm-tmux/in-mxrackjd-759543a2-SD_01_프로세스설계서_DDBM캔버스.md
- /Users/woo/DevOps/claude_sdd/backend/.tmp/ddbm-tmux/in-mxrackjd-759543a2-SD_03_데이터베이스설계서_DDBM캔버스.md
- /Users/woo/DevOps/claude_sdd/backend/.tmp/ddbm-tmux/in-mxrackjd-759543a2-ddbm_ddl.sql
- 공통모듈 설계서 — 입력 없음
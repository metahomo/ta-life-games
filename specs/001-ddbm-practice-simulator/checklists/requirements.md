# Specification Quality Checklist: 심리게임 알아차림 실습 시뮬레이터

**Purpose**: plan 단계로 넘어가기 전에 명세가 완전하고 품질 기준을 충족하는지 확인한다
**Created**: 2026-12-21
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] 구현 세부(언어·프레임워크·API)가 FR·SC 에 없다 — FR·SC 행에서 제품명·기술명을 검색한 결과 0건
- [x] 사용자 가치와 비즈니스 필요에 초점을 둔다 — User Story 마다 Intent 근거가 있다
- [x] 비기술 이해관계자가 읽을 수 있다
- [x] 필수 절(User Scenarios · Requirements · Success Criteria · Assumptions)을 모두 채웠다

## Requirement Completeness

- [x] [NEEDS CLARIFICATION] 마커가 남아 있지 않다 — 값이 없는 항목은 기본값과 근거를 Assumptions 에 적었다
- [x] 요구를 시험할 수 있고 모호하지 않다 — FR 91건 모두 수용 기준 열이 있다
- [x] 모든 FR 에 근거 도면이 있다(빈칸 0건)
- [x] 성공 기준을 측정할 수 있다 — SC 16건 모두 "0건/일치" 와 측정 방법으로 적었다
- [x] 성공 기준에 기술명이 없다
- [x] 모든 User Story 에 수용 시나리오가 있다(10건)
- [x] 경계 사례를 찾아 적었다
- [x] 범위가 분명하다 — Assumptions 끝에 범위 밖 목록이 있다
- [x] 의존과 가정을 적었다 — 도면 어긋남 R-01~R-12 의 채택값을 포함한다

## Feature Readiness

- [x] 사용자 유형이 관리자와 일반 사용자로 나뉘고, FR 마다 대상 열이 있다
- [x] Project2612 의 보조 문서(SD_04·IMPL·style-guide·DGM·SAD)를 전부 읽었고, 주 근거와 어긋나는 곳은 Assumptions 에 채택값과 함께 적었다(낮은 확신 판정·단계 이름·G1 재개·견본 수치)
- [x] UC1~UC10 이 모두 FR 영역에 대응한다(B=UC1, C=UC4, D=UC5, E=UC3, F=UC2, G=UC6, H=UC7, I=UC8, J=UC9, K=UC10)
- [x] 게이트 G0~G9 가 모두 FR 에 대응한다(G0 FR-016·091, G1 FR-021·022, G2 FR-042, G3 FR-012, G4 FR-063, G5 FR-070, G6 FR-081, G7 FR-084, G8 FR-101, G9 FR-035)
- [x] 시스템 경계(UC_00 §6) 6항마다 위반 지점을 FR 로 옮겼다
- [x] 구현 세부가 명세에 새어 들지 않았다

## Notes

- Intent-Specify.md 의 "한 번에 한 마일스톤" 규칙은 이번 요청(웹서비스 전체 명세)과 맞지 않아 따르지 않았다. 사유는 spec Assumptions 에 있다.
- DDL 에 없는 저장 항목(콘·기믹·크로스업·자기 매김·숨김 모드·중단 지점·규칙 판본)이 FR 에 있다. plan 단계에서 DDL 개정이 필요하다.
- 다음 단계: `/speckit-clarify` — 질문 후보는 Assumptions 의 "값이 없는 임계값" 과 G1 선후 채택값이다.

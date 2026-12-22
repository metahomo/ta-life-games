# Screen Contract — 화면 정의 (apps/web, 9507)

원본: SD_02 §2~§12 · style-guide §3~§6. 모든 화면은 상단에 C1 진행 레일을 둔다(FR-005). 게이트 표현은 C2 하나로 그린다(FR-006). 문구는 용어표 키로만 부른다(FR-008).

| 경로 | 화면 | 역할 가드 | 부르는 API | 게이트 표현 | FR |
|---|---|---|---|---|---|
| `/` | 대시보드 + 역할 진입 카드 5종 | 없음 | `GET /api/dashboard` · `POST /api/role/*` | kpi-gates | FR-001·002·003 |
| `/play/new` | 첫 화면 고지(4항, 2·3도 잠금 안내) | learner | `GET /api/scenarios` · `POST /api/sessions` · `notice-ack` | G9(시작 비활성) | FR-010·125 |
| `/play/:id` | S1 장면 실습: 대화 말풍선 · 단계 막대 · 코치 영역(⚑ 포착·힌트·삼각형) · C4 판정 카드 · C6 입력기 · ■ 멈추기(오른쪽 위 고정) | learner | `POST /turns` · `/devices` · `/stop` · `/decline` | G0(자유 입력 칸 아래 사유) · G2(판정 카드 보류) · G3(안내 줄) | FR-012~019·040~054·120·121·127·128 |
| `/play/:id` 위 오버레이 | S1-X 위기 정지(`role=alertdialog`, 닫기 없음, 정지 색 전용) | learner / instructor(재개) | `resume-request` · `resume` | G1 | FR-021·022·129 |
| `/review/:id` | S2 돌아보기: 느낌 확인 → 해설·본보기 → C5 추이 → 역할 궤적·자기 인식 차이 → 연구 동의 → 기록 정리 | learner(본인) | `GET /review` · `PUT /consent` · `POST /record` | G9 | FR-030~039·126 |
| `/admin/install` | S0 설치·갱신 | it_admin | `/api/install/*` | G0 | FR-090~095 |
| `/admin/validate` | S3 판정 재검증 | researcher | `/api/validation/*` | G4 | FR-060~065 |
| `/admin/export` | S4 표본 반출(가명 키 마스킹, 동의 요청 버튼 없음) | researcher | `/api/exports*` | G5 | FR-070~075 |
| `/admin/scenes/write` | S5-W 장면 제출 | writer | `/api/submissions*` | G6 · G7 반려 사유 | FR-080~082 |
| `/admin/scenes/review` | S5-R 장면 감수 | researcher | `/api/reviews*` | G7 | FR-083~086 |
| `/admin/stats` | S6 집단 통계(개인 수치 없음) | instructor | `/api/stats/*` · `/api/group-reports` | G8 | FR-100~104 |

## 키보드·접근성 규약 (FR-009·121·122)

| 키 | 동작 | 화면 |
|---|---|---|
| Tab / Shift+Tab | 이동 | 전체 |
| 1~5 | 선택지 고르기 | S1 |
| F | 포착 | S1 |
| Esc | 멈추기(학습자 정지 확인 대화) | S1 |

- 차단 블록과 정지 화면은 낭독기가 먼저 읽는다(`alertdialog`, 포커스 이동). 단계 막대는 `aria-current`, 판정은 `role=status` 로 둔다.
- 대비 4.5:1(큰 글자 3:1), 누름 영역 44×44px, 글자 150% 에서 깨지지 않음, `prefers-reduced-motion` 을 따른다.
- 자아상태 표지: ■CP ●NP ◆A ▲FC △NC ▼AC ✕RC 를 색·약어·모양으로 함께 표시한다(FR-123).

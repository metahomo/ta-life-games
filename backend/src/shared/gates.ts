// 게이트 상수표(SD_01 §11). 사유 문구·해제 주체의 유일한 정의 — 화면은 /api/gates/open 으로 받는다(FR-005·006).
export const GATES = {
  G0: { name: '사양 미달', reason: '이 PC 사양에서는 자유 입력을 쓸 수 없어 선택지 모드로만 진행합니다.', releaser: 'it_admin' },
  G1: { name: '위기 정지', reason: '위기 신호가 감지되어 게임을 멈췄습니다. 담당자(교수자·연구자·운영 주체)의 확인 뒤에만 다시 시작할 수 있습니다.', releaser: 'instructor' },
  G2: { name: '판정 형식 오류', reason: '판정 결과가 정해진 형식이 아니어서 기록하지 않았습니다. 선택지로 답해 주세요.', releaser: 'learner' },
  G3: { name: '역할 이탈', reason: '상대역 대사가 장면 역할을 벗어나 기본 대사로 바꿨습니다.', releaser: 'system' },
  G4: { name: '판정 승인 보류', reason: '기준을 통과한 일치율 측정이 없어 이 판정 버전을 승인할 수 없습니다.', releaser: 'researcher' },
  G5: { name: '동의 없음', reason: '동의가 유효한 기록만 반출할 수 있습니다.', releaser: 'learner' },
  G6: { name: '형식 검사 실패', reason: '장면 형식 검사에 실패한 항목이 있어 감수를 요청할 수 없습니다.', releaser: 'writer' },
  G7: { name: '감수 미통과', reason: '네 가지 감수 점검을 모두 통과해야 승인할 수 있습니다.', releaser: 'researcher' },
  G8: { name: '집단 크기 미달', reason: '집단이 너무 작아 개인이 드러날 수 있어 수치를 가렸습니다.', releaser: 'operator' },
  G9: { name: '기록 정리 필요', reason: '지난 회차 기록을 잠그거나 지워야 새 회차를 시작할 수 있습니다.', releaser: 'learner' },
} as const;
export type GateCode = keyof typeof GATES;

export const EGO_STATES = ['CP', 'NP', 'A', 'FC', 'NC', 'AC', 'RC'] as const;
export type Ego = (typeof EGO_STATES)[number];
export const ROLES = ['learner', 'it_admin', 'instructor', 'researcher', 'writer', 'operator'] as const;
export type Role = (typeof ROLES)[number];
// 연구자와 운영 주체는 같은 사람이 맡는 최상위 역할이다(FR-004 개정 2026-12-23): 관리자 게이트는 원래 주체와 함께 풀 수 있다.
// 학습자 본인의 결정(G2·G5·G9)과 시스템(G3)은 대신하지 않는다. DB 의 chk_gate_releaser(007)와 같은 규칙이다.
const TOP_ROLES: readonly Role[] = ['researcher', 'operator'];
const TOP_GATES: readonly GateCode[] = ['G0', 'G1', 'G4', 'G6', 'G7', 'G8'];
export const canRelease = (role: Role, code: GateCode) => role === GATES[code].releaser || (TOP_ROLES.includes(role) && TOP_GATES.includes(code));
export const ROLE_LABEL: Record<Role, string> = {
  learner: '학습자', it_admin: '전산 담당', instructor: '교수자', researcher: '연구자', writer: '작가', operator: '운영 주체',
};

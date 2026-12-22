import type { Scene, Stage, Choice } from './scenes.js';

// 상태·분기 엔진(UC1 S5, FR-014): effect 로 다음 단계를 정한다. 순수 함수 — 같은 입력이면 같은 결과(SC-009).
export interface Step { stage: Stage | null; end: null | 'escaped' | 'game_end'; line: string }

export function stageOf(scene: Scene, key: string | null): Stage {
  const st = scene.stages.find((s) => s.key === (key ?? scene.start));
  if (!st) throw new Error(`stage ${key} 없음`);
  return st;
}

// 같은 단계에 머물 때(hold)는 변형 대사를 돌려 답 외우기를 줄인다(FR-015)
export function lineFor(st: Stage, holdCount: number): string {
  const all = [st.line, ...(st.variants ?? [])];
  return all[holdCount % all.length];
}

export function apply(scene: Scene, cur: Stage, choice: Pick<Choice, 'effect' | 'next'>, holdCount: number): Step {
  if (choice.effect === 'exit') return { stage: null, end: 'escaped', line: scene.endings.escaped };
  if (choice.effect === 'hold') return { stage: cur, end: null, line: lineFor(cur, holdCount + 1) };
  if (!choice.next || choice.next === 'end') return { stage: null, end: 'game_end', line: scene.endings.game_end };
  const nx = stageOf(scene, choice.next);
  return { stage: nx, end: null, line: nx.line };
}

// 선택지 순서는 회차 번호로 섞는다(재현 가능, FR-015)
export function shuffled<T>(arr: T[], seed: number): T[] {
  const a = [...arr];
  let x = (seed * 9301 + 49297) % 233280;
  for (let i = a.length - 1; i > 0; i--) {
    x = (x * 9301 + 49297) % 233280;
    const j = Math.floor((x / 233280) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 자유 입력 판정 결과(자아상태)를 단계의 선택지 효과로 옮긴다. 맞는 선택지가 없으면 머문다.
export function choiceForEgo(st: Stage, ego: string | null): Choice | { effect: 'hold'; next?: string; to_role: null; ego: string; text: string } {
  const c = st.choices.find((x) => x.ego === ego);
  return c ?? { effect: 'hold', to_role: null, ego: ego ?? '', text: '' };
}

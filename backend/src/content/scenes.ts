import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { EGO_STATES } from '../shared/gates.js';

export interface Choice { ego: string; text: string; effect: 'advance' | 'hold' | 'exit'; to_role: string | null; next?: string }
export interface Stage { key: string; formula_mark: string; npc_role: string; mode?: string; line: string; variants?: string[]; hint: string; capture_correct: boolean; choices: Choice[] }
export interface Scene {
  scene_key: string; game_title_key: string; degree: 1 | 2 | 3; version_label: string; glossary: string; author_alias?: string;
  npc_name: string; pc_role: string; setting: string; narration?: boolean; start: string; stages: Stage[];
  endings: { game_end: string; escaped: string };
  debrief: { summary: string; escape_model: string; discussion?: string[] };
}

const FORMULA = ['con', 'gimmick', 'response', 'switch', 'crossup', 'payoff'];
const ROLES = ['persecutor', 'rescuer', 'victim'];
const LURING = /(이렇게 하면 .*(넘어온다|조종)|상대를 (조종|굴복)|게임을 거는 법)/;

export interface FieldCheck { field: 'stage' | 'effect' | 'hint' | 'debrief'; passed: boolean; message: string | null }

// 형식 검사(UC8, FR-080·085) — 필드 4종별 결과. 하나라도 실패하면 G6.
export function checkScene(raw: string): { scene: Scene | null; checks: FieldCheck[] } {
  const res: Record<FieldCheck['field'], string[]> = { stage: [], effect: [], hint: [], debrief: [] };
  let s: any = null;
  try { s = YAML.parse(raw); } catch (e: any) { res.stage.push(`YAML 문법 오류: ${String(e.message).split('\n')[0]}`); }
  if (s && typeof s === 'object') {
    for (const k of ['scene_key', 'game_title_key', 'degree', 'version_label', 'npc_name', 'setting', 'start'])
      if (s[k] === undefined || s[k] === '') res.stage.push(`필수 항목 없음: ${k}`);
    if (![1, 2, 3].includes(s.degree)) res.stage.push('degree 는 1·2·3 중 하나');
    const stages: any[] = Array.isArray(s.stages) ? s.stages : [];
    if (!stages.length) res.stage.push('stages 가 비었다');
    const keys = new Set(stages.map((x) => x?.key));
    if (s.start && !keys.has(s.start)) res.stage.push(`start 단계 "${s.start}" 가 없다`);
    for (const st of stages) {
      const at = `단계 ${st?.key ?? '?'}`;
      if (!st?.key || !st?.line) res.stage.push(`${at}: key·line 필수`);
      if (st?.formula_mark && !FORMULA.includes(st.formula_mark)) res.stage.push(`${at}: formula_mark 값 오류`);
      if (st?.npc_role && !ROLES.includes(st.npc_role)) res.stage.push(`${at}: npc_role 값 오류`);
      if (s.degree === 3 && st?.mode !== 'narration') res.stage.push(`${at}: 3도 장면은 서술(mode: narration)로만 쓴다`);
      if (LURING.test(String(st?.line ?? ''))) res.stage.push(`${at}: 끌어들이는 대사 본보기는 실을 수 없다`);
      if (!st?.hint) res.hint.push(`${at}: hint 없음`);
      const ch: any[] = Array.isArray(st?.choices) ? st.choices : [];
      if (ch.length < 2) res.effect.push(`${at}: 선택지는 2개 이상`);
      for (const c of ch) {
        if (!EGO_STATES.includes(c?.ego)) res.effect.push(`${at}: 자아상태 키 오류 "${c?.ego}"`);
        if (!['advance', 'hold', 'exit'].includes(c?.effect)) res.effect.push(`${at}: effect 는 advance·hold·exit`);
        if (c?.effect === 'advance' && c?.next !== 'end' && !keys.has(c?.next)) res.effect.push(`${at}: advance 의 next "${c?.next}" 가 없다`);
        if (c?.to_role != null && !ROLES.includes(c.to_role)) res.effect.push(`${at}: to_role 값 오류`);
      }
    }
    if (stages.length && !stages.some((st) => (st?.choices ?? []).some((c: any) => c?.effect === 'exit'))) res.effect.push('장면에 탈출(exit) 선택지가 하나는 있어야 한다');
    if (!s.endings?.game_end || !s.endings?.escaped) res.debrief.push('endings.game_end·escaped 필수');
    if (!s.debrief?.summary || !s.debrief?.escape_model) res.debrief.push('debrief.summary·escape_model 필수');
  }
  const checks = (Object.keys(res) as FieldCheck['field'][]).map((f) => ({
    field: f, passed: res[f].length === 0, message: res[f].length ? res[f].slice(0, 5).join(' / ') : null,
  }));
  return { scene: checks.every((c) => c.passed) ? (s as Scene) : null, checks };
}

let cache: Map<string, Scene> | null = null;
export function loadScenes(dir: string): Map<string, Scene> {
  if (cache) return cache;
  const m = new Map<string, Scene>();
  for (const f of fs.readdirSync(path.join(dir, 'scenarios')).filter((x) => x.endsWith('.yaml'))) {
    const raw = fs.readFileSync(path.join(dir, 'scenarios', f), 'utf8');
    const { scene, checks } = checkScene(raw);
    if (!scene) throw new Error(`장면 형식 오류 ${f}: ${checks.filter((c) => !c.passed).map((c) => c.message).join('; ')}`);
    m.set(`${scene.game_title_key}|${scene.degree}|${scene.version_label}`, scene);
  }
  cache = m;
  return m;
}
export const sceneKey = (g: string, d: number, v: string) => `${g}|${d}|${v}`;

export function loadYaml<T = any>(dir: string, file: string): T {
  return YAML.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
}

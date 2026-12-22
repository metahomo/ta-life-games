import type { Db } from '../storage/db.js';
import { AppError } from '../errors.js';
import { GATES, type GateCode } from '../shared/gates.js';

export const nowSql = 'NOW()';

export async function policy(db: Db, key: string): Promise<number | null> {
  const r = await db.one('SELECT policy_value v FROM policy_setting WHERE policy_key = ?', [key]);
  if (r?.v == null || r.v === '') return null;
  const n = Number(r.v);
  return Number.isFinite(n) ? n : null;
}
export async function llmTimeout(db: Db) { return (await policy(db, 'llm_timeout_ms')) ?? 15000; }

export async function openGate(db: Db, code: GateCode, table: string, id: number) {
  const ex = await db.one('SELECT gate_event_id FROM gate_event WHERE gate_code=? AND target_table=? AND target_id=? AND released_at IS NULL', [code, table, id]);
  if (ex) return ex.gate_event_id as number;
  return (await db.exec('INSERT INTO gate_event (gate_code, target_table, target_id, occurred_at) VALUES (?,?,?,NOW())', [code, table, id])).insertId;
}
export async function releaseGates(db: Db, code: GateCode, table: string, id: number, role: string) {
  await db.exec('UPDATE gate_event SET released_at = NOW(), released_by_role = ? WHERE gate_code=? AND target_table=? AND target_id=? AND released_at IS NULL', [role, code, table, id]);
}
export function gateError(code: GateCode, extra: Record<string, unknown> = {}): AppError {
  return new AppError(423, `GATE_${code}`, GATES[code].reason, { gate: code, releaser: GATES[code].releaser, ...extra });
}
export const intParam = (v: unknown, name = 'id') => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new AppError(400, 'BAD_REQUEST', `${name} 가 올바르지 않습니다`);
  return n;
};
export function body<T = any>(req: { body?: unknown }): T { return (req.body ?? {}) as T; }

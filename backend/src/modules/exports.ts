// UC_07 익명 표본 내보내기 (S4) — 연구자. 가명 키만, 키 대응표 없음, 익명화 내역 기록
import type { FastifyInstance } from 'fastify';
import type { Ctx } from '../app.js';
import { AppError } from '../errors.js';
import { requirePerm, audit } from '../auth/auth.js';
import { body, intParam } from './common.js';

const REMOVED = ['local_alias', 'learner_id', 'session_id', 'install_profile', 'institution', 'free_text_names', 'timestamps_exact'];
const scrub = (t: string | null) => (t ?? '').replace(/[0-9]{2,4}[- .]?[0-9]{3,4}[- .]?[0-9]{4}/g, '[번호]').replace(/[\w.]+@[\w.]+/g, '[메일]');

export function registerExports(app: FastifyInstance, ctx: Ctx) {
  const db = ctx.db;
  const r = { preHandler: requirePerm('export.manage') };

  async function eligible(from?: string, to?: string) {
    const rows = await db.q(`SELECT e.consent_id, e.pseudonym_key, e.judgment_id, j.ego_state, j.confidence, t.free_text, t.created_at
      FROM v_export_eligible e JOIN judgment j ON j.judgment_id = e.judgment_id JOIN turn t ON t.turn_id = j.turn_id
      WHERE (? IS NULL OR t.created_at >= ?) AND (? IS NULL OR t.created_at < ? + INTERVAL 1 DAY) ORDER BY e.judgment_id`, [from ?? null, from ?? null, to ?? null, to ?? null]);
    const all = await db.one(`SELECT COUNT(*) n FROM judgment j JOIN turn t ON t.turn_id = j.turn_id WHERE j.recorded = TRUE
      AND (? IS NULL OR t.created_at >= ?) AND (? IS NULL OR t.created_at < ? + INTERVAL 1 DAY)`, [from ?? null, from ?? null, to ?? null, to ?? null]);
    return { rows, excluded: Number(all.n) - rows.length };
  }

  app.get('/exports/eligible', r, async (req) => {
    const q = req.query as any;
    const { rows, excluded } = await eligible(q.from || undefined, q.to || undefined);
    return { count: rows.length, excluded, keys: [...new Set(rows.map((x) => x.pseudonym_key))].map((k) => k.slice(0, 4) + '••••'),
      sample: rows.slice(0, 20).map((x) => ({ key: x.pseudonym_key.slice(0, 4) + '••••', judgment_id: x.judgment_id, ego_state: x.ego_state })) };
  });

  app.get('/exports', r, async () => db.q(`SELECT b.*, (SELECT COUNT(*) FROM export_item i WHERE i.batch_id = b.batch_id) items,
      (SELECT GROUP_CONCAT(removed_field) FROM anonymization_log a WHERE a.batch_id = b.batch_id) removed FROM export_batch b ORDER BY b.batch_id DESC`));

  app.post('/exports', r, async (req) => {
    const b = body<{ from?: string; to?: string; confirm?: boolean }>(req);
    const { rows, excluded } = await eligible(b.from || undefined, b.to || undefined);
    if (!rows.length) throw new AppError(409, 'NOTHING_ELIGIBLE', '동의가 유효한 기록이 없어 반출할 것이 없습니다');
    if (!b.confirm) return { preview: true, count: rows.length, excluded, removed_fields: REMOVED };
    const batch = await db.tx(async (t) => {
      const id = (await t.exec('INSERT INTO export_batch (requested_by_alias, exported_at, range_note, item_count) VALUES (?, NOW(), ?, ?)',
        [req.user!.username, `${b.from ?? '처음'} ~ ${b.to ?? '지금'}`, rows.length])).insertId;
      for (const x of rows) await t.exec('INSERT INTO export_item (batch_id, consent_id, judgment_id) VALUES (?,?,?)', [id, x.consent_id, x.judgment_id]);
      for (const f of REMOVED) await t.exec('INSERT INTO anonymization_log (batch_id, removed_field, removed_at) VALUES (?,?,NOW())', [id, f]);
      return id;
    });
    await audit(db, req, 'export.create', `batch:${batch}`);
    return { batch_id: batch, count: rows.length, excluded };
  });

  app.get('/exports/:id/file', r, async (req, reply) => {
    const id = intParam((req.params as any).id);
    const rows = await db.q(`SELECT c.pseudonym_key, j.ego_state, j.confidence, j.con_flag, j.gimmick_flag, j.crossup_flag, t.free_text, t.formula_mark, DATE(t.created_at) d
      FROM export_item i JOIN consent c ON c.consent_id = i.consent_id JOIN judgment j ON j.judgment_id = i.judgment_id JOIN turn t ON t.turn_id = j.turn_id
      WHERE i.batch_id = ? AND c.status = 'agreed'`, [id]);
    const head = 'pseudonym_key,date,formula_mark,ego_state,confidence,con,gimmick,crossup,text';
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [head, ...rows.map((x) => [x.pseudonym_key, x.d, x.formula_mark, x.ego_state, x.confidence, x.con_flag, x.gimmick_flag, x.crossup_flag, scrub(x.free_text)].map(esc).join(','))].join('\n');
    reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="lgpp-export-${id}.csv"`);
    return '\uFEFF' + csv;
  });
}

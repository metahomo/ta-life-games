// UC_09 설치 꾸러미 적용 (S0) — 전산 담당
import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import type { Ctx } from '../app.js';
import { AppError } from '../errors.js';
import { requirePerm, audit } from '../auth/auth.js';
import { body, intParam, openGate, policy, releaseGates } from './common.js';

export function registerInstall(app: FastifyInstance, ctx: Ctx) {
  const db = ctx.db;
  const view = { preHandler: requirePerm('install.view') };
  const manage = { preHandler: requirePerm('install.manage') };
  const canView = (req: any) => req.user?.perms.includes('install.manage') || req.user?.perms.includes('install.view');

  app.get('/install/profiles', { preHandler: async (req) => { if (!canView(req)) await requirePerm('install.manage')(req); } }, async () => {
    const rows = await db.q(`SELECT ip.*, i.display_name_masked institution,
        (SELECT COUNT(*) FROM v_gate_open g WHERE g.gate_code='G0' AND g.target_table='install_profile' AND g.target_id=ip.install_profile_id) g0_open,
        (SELECT COUNT(*) FROM learner l WHERE l.install_profile_id = ip.install_profile_id) learners
      FROM install_profile ip JOIN institution i ON i.institution_id = ip.institution_id ORDER BY ip.install_profile_id`);
    const applies = await db.q(`SELECT pa.*, gv.version_label glossary, CONCAT(m.model_name,' · ',m.prompt_label) judge
      FROM package_apply pa JOIN glossary_version gv ON gv.glossary_version_id = pa.glossary_version_id
      JOIN model_prompt_version m ON m.model_prompt_version_id = pa.model_prompt_version_id ORDER BY pa.applied_at DESC`);
    const contacts = await db.q('SELECT * FROM help_contact ORDER BY institution_id, contact_kind');
    return { profiles: rows.map((r) => ({ ...r, applies: applies.filter((a) => a.install_profile_id === r.install_profile_id) })), contacts,
      spec_min: { memory_mb: await policy(db, 'spec_memory_min_mb'), speed: await policy(db, 'spec_speed_min') } };
  });

  // 사양 진단(FR-090·091): 기준 미달이면 G0 — 설치는 계속하되 자유 입력을 끈다
  app.post('/install/diagnose', manage, async (req) => {
    const b = body<{ install_profile_id: number; memory_mb: number; speed: number; response_ms?: number }>(req);
    const id = intParam(b.install_profile_id, 'install_profile_id');
    const minMem = await policy(db, 'spec_memory_min_mb');
    const minSpeed = await policy(db, 'spec_speed_min');
    const ok = minMem != null && minSpeed != null && Number(b.memory_mb) >= minMem && Number(b.speed) >= minSpeed;
    const size = Number(b.memory_mb) >= (minMem ?? Infinity) * 2 ? 'medium' : 'small';
    await db.exec(`UPDATE install_profile SET memory_measured = ?, speed_measured = ?, model_size = ?, free_input_allowed = ?, diagnosed_at = NOW(), response_ms = ? WHERE install_profile_id = ?`,
      [`${b.memory_mb}MB`, `${b.speed}`, size, ok, b.response_ms ?? null, id]);
    if (ok) await releaseGates(db, 'G0', 'install_profile', id, req.user!.role); else await openGate(db, 'G0', 'install_profile', id);
    await audit(db, req, 'install.diagnose', `profile:${id}`);
    return { free_input_allowed: ok, model_size: size, reason: ok ? null : (minMem == null ? '사양 기준값이 설정되지 않아 안전하게 선택지 모드로 둡니다' : '사양 기준 미달') };
  });

  // 갱신 꾸러미(FR-092·093): 판본·해시 검사, 손상이면 판본 그대로
  app.post('/install/packages', manage, async (req) => {
    const b = body<{ install_profile_id: number; package_version: string; manifest: string; sha256: string; glossary_label?: string }>(req);
    const id = intParam(b.install_profile_id, 'install_profile_id');
    const got = crypto.createHash('sha256').update(String(b.manifest ?? '')).digest('hex');
    if (!b.package_version || got !== String(b.sha256 ?? '').toLowerCase())
      throw new AppError(409, 'PACKAGE_CORRUPT', '꾸러미 해시가 맞지 않아 적용하지 않았습니다. 판본은 그대로입니다.');
    const gv = await db.one('SELECT glossary_version_id FROM glossary_version WHERE version_label = ?', [b.glossary_label ?? ctx.glossaryCurrent]);
    const jv = await db.one("SELECT model_prompt_version_id FROM model_prompt_version WHERE status='approved' ORDER BY approved_at DESC LIMIT 1");
    if (!gv || !jv) throw new AppError(409, 'MISSING_VERSION', '용어표 또는 승인된 판정 버전이 없습니다');
    await db.exec('INSERT INTO package_apply (install_profile_id, package_version, glossary_version_id, model_prompt_version_id, applied_at) VALUES (?,?,?,?,NOW())',
      [id, b.package_version, gv.glossary_version_id, jv.model_prompt_version_id]);
    await audit(db, req, 'install.package', `${id}:${b.package_version}`);
    return { ok: true };
  });

  app.put('/install/contacts', manage, async (req) => {
    const b = body<{ institution_id: number; contact_kind: string; contact_text: string }>(req);
    if (!['crisis_center', 'school_counsel'].includes(b.contact_kind) || !b.contact_text?.trim()) throw new AppError(400, 'BAD_REQUEST', '연락처 종류와 내용을 입력하세요');
    const ex = await db.one('SELECT help_contact_id FROM help_contact WHERE institution_id = ? AND contact_kind = ?', [b.institution_id, b.contact_kind]);
    if (ex) await db.exec('UPDATE help_contact SET contact_text = ?, confirmed_at = NOW() WHERE help_contact_id = ?', [b.contact_text.trim().slice(0, 200), ex.help_contact_id]);
    else await db.exec('INSERT INTO help_contact (institution_id, contact_kind, contact_text, confirmed_at) VALUES (?,?,?,NOW())', [b.institution_id, b.contact_kind, b.contact_text.trim().slice(0, 200)]);
    await audit(db, req, 'install.contact', `inst:${b.institution_id}`);
    return { ok: true };
  });

  app.post('/install/complete', manage, async (req) => {
    const id = intParam(body(req).install_profile_id, 'install_profile_id');
    const ip = await db.one('SELECT * FROM install_profile WHERE install_profile_id = ?', [id]);
    if (!ip) throw new AppError(404, 'NOT_FOUND', '설치 프로파일이 없습니다');
    const c = await db.one('SELECT COUNT(*) n FROM help_contact WHERE institution_id = ?', [ip.institution_id]);
    if (!c.n) throw new AppError(409, 'CONTACT_REQUIRED', '위기 지원 연락처를 먼저 등록해야 설치를 마칠 수 있습니다');
    if (!ip.diagnosed_at) throw new AppError(409, 'DIAGNOSE_REQUIRED', '사양 진단을 먼저 하세요');
    await db.exec('UPDATE install_profile SET installed_at = COALESCE(installed_at, NOW()) WHERE install_profile_id = ?', [id]);
    return { ok: true };
  });
}

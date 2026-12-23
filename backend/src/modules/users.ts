// 사용자·권한 관리(FR-003) — 운영 주체·연구자(users.manage)
import type { FastifyInstance } from 'fastify';
import type { Ctx } from '../app.js';
import { AppError } from '../errors.js';
import { hashPassword, requirePerm, audit } from '../auth/auth.js';
import { ROLES, ROLE_LABEL } from '../shared/gates.js';
import { body, intParam } from './common.js';

export function registerUsers(app: FastifyInstance, ctx: Ctx) {
  const db = ctx.db;
  const m = { preHandler: requirePerm('users.manage') };
  app.get('/users', m, async () => ({
    users: await db.q(`SELECT u.user_id, u.username, u.display_name, u.role, u.active, u.failed_count, u.locked_until, u.created_at, l.local_alias,
        (SELECT MAX(at) FROM audit_log a WHERE a.user_id = u.user_id AND a.action='login') last_login
      FROM app_user u LEFT JOIN learner l ON l.learner_id = u.learner_id ORDER BY FIELD(u.role,'operator','it_admin','instructor','researcher','writer','learner'), u.username`),
    roles: await Promise.all(ROLES.map(async (r) => ({ role: r, label: ROLE_LABEL[r], perms: (await db.q('SELECT perm FROM role_permission WHERE role = ? ORDER BY perm', [r])).map((x) => x.perm) }))),
    audit: await db.q('SELECT a.audit_id, a.action, a.target, a.at, u.username FROM audit_log a LEFT JOIN app_user u ON u.user_id = a.user_id ORDER BY a.audit_id DESC LIMIT 40'),
  }));
  app.post('/users', m, async (req) => {
    const b = body<{ username: string; display_name: string; password: string; role: string; install_profile_id?: number }>(req);
    if (!/^[a-z0-9_.-]{3,32}$/.test(b.username ?? '')) throw new AppError(400, 'BAD_REQUEST', '아이디는 영문 소문자·숫자 3~32자');
    if (!ROLES.includes(b.role as any)) throw new AppError(400, 'BAD_REQUEST', '역할 오류');
    if (String(b.password ?? '').length < 8) throw new AppError(400, 'BAD_REQUEST', '비밀번호는 8자 이상');
    const id = await db.tx(async (t) => {
      let lid: number | null = null;
      if (b.role === 'learner') {
        const ip = intParam(b.install_profile_id ?? (await t.one('SELECT MIN(install_profile_id) i FROM install_profile')).i, 'install_profile_id');
        lid = (await t.exec('INSERT INTO learner (install_profile_id, local_alias) VALUES (?,?)', [ip, b.display_name.slice(0, 64)])).insertId;
      }
      return (await t.exec('INSERT INTO app_user (username, display_name, password_hash, role, learner_id) VALUES (?,?,?,?,?)', [b.username, b.display_name.slice(0, 64), hashPassword(b.password), b.role, lid])).insertId;
    });
    await audit(db, req, 'users.create', `${b.username}:${b.role}`);
    return { id };
  });
  app.put('/users/:id', m, async (req) => {
    const id = intParam((req.params as any).id);
    const b = body<{ role?: string; active?: boolean; unlock?: boolean }>(req);
    const u = await db.one('SELECT * FROM app_user WHERE user_id = ?', [id]);
    if (!u) throw new AppError(404, 'NOT_FOUND', '사용자가 없습니다');
    if (id === req.user!.id && (b.active === false || (b.role && b.role !== req.user!.role))) throw new AppError(409, 'SELF_LOCKOUT', '자기 자신의 역할과 사용 여부는 바꿀 수 없습니다');
    if (b.role) {
      if (!ROLES.includes(b.role as any)) throw new AppError(400, 'BAD_REQUEST', '역할 오류');
      if (b.role === 'learner' && !u.learner_id) throw new AppError(409, 'NO_LEARNER', '학습자 별칭이 없는 계정은 학습자로 바꿀 수 없습니다');
      await db.exec('UPDATE app_user SET role = ? WHERE user_id = ?', [b.role, id]);
    }
    if (typeof b.active === 'boolean') await db.exec('UPDATE app_user SET active = ? WHERE user_id = ?', [b.active, id]);
    if (b.unlock) await db.exec('UPDATE app_user SET failed_count = 0, locked_until = NULL WHERE user_id = ?', [id]);
    await audit(db, req, 'users.update', `${u.username}:${JSON.stringify(b)}`);
    return { ok: true };
  });
}

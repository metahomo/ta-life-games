import crypto from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Db } from '../storage/db.js';
import { AppError } from '../errors.js';
import { ROLE_LABEL, type Role } from '../shared/gates.js';

// 비밀번호: scrypt(N=16384) + 무작위 솔트. 저장 형식 scrypt$salt$hash (research R14)
export function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(pw, salt, 32).toString('hex');
  return `scrypt$${salt}$${h}`;
}
export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, salt, h] = stored.split('$');
  if (alg !== 'scrypt' || !salt || !h) return false;
  const got = crypto.scryptSync(pw, salt, 32);
  const want = Buffer.from(h, 'hex');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

export interface SessionUser { id: number; username: string; display_name: string; role: Role; learner_id: number | null; perms: string[] }
declare module 'fastify' { interface FastifyRequest { user: SessionUser | null } }

const COOKIE = 'lgpp_sid';
const MAX_AGE_S = 8 * 3600;
const LOCK_FAILS = 5;
const LOCK_MIN = 15;

export async function permsOf(db: Db, role: string): Promise<string[]> {
  return (await db.q('SELECT perm FROM role_permission WHERE role = ? ORDER BY perm', [role])).map((r) => r.perm);
}

async function loadUser(db: Db, id: number): Promise<SessionUser | null> {
  const u = await db.one('SELECT user_id, username, display_name, role, learner_id, active FROM app_user WHERE user_id = ?', [id]);
  if (!u || !u.active) return null;
  const perms = await permsOf(db, u.role);
  let learnerId: number | null = u.learner_id;
  // 실습 권한이 있는데 학습자 별칭이 없는 계정(예: 운영 주체) — 실습 기록이 묶일 별칭을 처음 한 번 만든다(마이그레이션 005 와 같은 규칙)
  if (learnerId === null && perms.includes('play')) {
    const ip = (await db.one('SELECT MIN(install_profile_id) i FROM install_profile'))?.i;
    if (ip) {
      const lid = (await db.exec('INSERT INTO learner (install_profile_id, local_alias) VALUES (?,?)', [ip, `운영실습-${u.user_id}`])).insertId;
      await db.exec('UPDATE app_user SET learner_id = ? WHERE user_id = ? AND learner_id IS NULL', [lid, u.user_id]);
      learnerId = (await db.one('SELECT learner_id FROM app_user WHERE user_id = ?', [u.user_id])).learner_id;
    }
  }
  return { id: u.user_id, username: u.username, display_name: u.display_name, role: u.role, learner_id: learnerId, perms };
}

export function registerAuth(app: FastifyInstance, db: Db, opts: { secure: boolean }) {
  app.decorateRequest('user', null);
  app.addHook('preHandler', async (req) => {
    req.user = null;
    const raw = req.cookies?.[COOKIE];
    if (!raw) return;
    const v = req.unsignCookie(raw);
    if (!v.valid || !v.value) return;
    const [id, exp] = v.value.split('.');
    if (Number(exp) < Date.now() / 1000) return;
    req.user = await loadUser(db, Number(id)); // 역할 변경·비활성은 다음 요청부터 바로 반영
  });

  const view = (u: SessionUser) => ({ ...u, role_label: ROLE_LABEL[u.role] });

  app.post('/auth/login', async (req, reply) => {
    const { username, password } = (req.body ?? {}) as { username?: string; password?: string };
    if (!username || !password) throw new AppError(400, 'BAD_REQUEST', '아이디와 비밀번호를 입력하세요');
    // 잠금 여부는 DB 시계끼리 비교한다(locked_until 도 DB 의 NOW() 로 썼다) — DB 시간대(KST·UTC)와 무관
    const u = await db.one('SELECT *, (locked_until IS NOT NULL AND locked_until > NOW()) AS is_locked FROM app_user WHERE username = ?', [String(username).trim()]);
    if (u && Number(u.is_locked) === 1)
      throw new AppError(429, 'AUTH_LOCKED', `로그인을 ${LOCK_FAILS}번 틀려 잠시 잠겼습니다. ${LOCK_MIN}분 뒤 다시 시도하세요`);
    if (!u || !u.active || !verifyPassword(String(password), u.password_hash)) {
      if (u) await db.exec(`UPDATE app_user SET failed_count = failed_count + 1,
          locked_until = IF(failed_count >= ?, NOW() + INTERVAL ? MINUTE, NULL) WHERE user_id = ?`, [LOCK_FAILS, LOCK_MIN, u.user_id]);
      throw new AppError(401, 'AUTH_FAILED', '아이디 또는 비밀번호가 맞지 않습니다');
    }
    await db.exec('UPDATE app_user SET failed_count = 0, locked_until = NULL WHERE user_id = ?', [u.user_id]);
    await db.exec('INSERT INTO audit_log (user_id, action, target) VALUES (?, ?, ?)', [u.user_id, 'login', u.role]);
    const exp = Math.floor(Date.now() / 1000) + MAX_AGE_S;
    reply.setCookie(COOKIE, `${u.user_id}.${exp}`, { signed: true, httpOnly: true, sameSite: 'lax', secure: opts.secure, path: '/', maxAge: MAX_AGE_S });
    return { user: view((await loadUser(db, u.user_id))!) };
  });
  app.post('/auth/logout', async (_req, reply) => { reply.clearCookie(COOKIE, { path: '/' }); return { ok: true }; });
  app.get('/auth/me', async (req) => ({ user: req.user ? view(req.user) : null }));
}

// RBAC: 라우트마다 권한 키 하나. 로그인 안 했으면 401, 권한 없으면 403 (FR-003, SC-008)
export function requirePerm(perm: string) {
  return async (req: FastifyRequest) => {
    if (!req.user) throw new AppError(401, 'AUTH_REQUIRED', '로그인이 필요합니다');
    if (!req.user.perms.includes(perm)) throw new AppError(403, 'FORBIDDEN', '이 기능을 쓸 권한이 없습니다');
  };
}
export async function audit(db: Db, req: FastifyRequest, action: string, target: string) {
  await db.exec('INSERT INTO audit_log (user_id, action, target) VALUES (?, ?, ?)', [req.user?.id ?? null, action, target.slice(0, 100)]);
}

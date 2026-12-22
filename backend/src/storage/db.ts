// mysql2 는 이 폴더(storage/) 안에서만 import 한다(plan Constitution ①, tests/static.test.ts 가 검사).
import mysql, { type Pool, type PoolConnection, type ResultSetHeader } from 'mysql2/promise';
import type { Config } from '../config.js';
import { AppError } from '../errors.js';

export type Row = any;
export interface Db {
  q<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  one<T = Row>(sql: string, params?: unknown[]): Promise<T>;
  exec(sql: string, params?: unknown[]): Promise<{ insertId: number; affected: number }>;
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  raw(): Pool;
}

// 트리거(SIGNAL 45000 'GATE_G#')·CHECK(4025) 위반을 업무 오류로 바꾼다(data-model §5)
function mapErr(e: any): never {
  const msg: string = e?.sqlMessage || e?.message || '';
  const gate = /GATE_(G\d)/.exec(msg);
  if (gate) throw new AppError(423, `GATE_${gate[1]}`, gate[1]);
  if (e?.errno === 4025) throw new AppError(409, 'CONSTRAINT', msg.replace(/^.*constraint\s*/i, '제약 위반: '));
  if (e?.errno === 1062) throw new AppError(409, 'DUPLICATE', '이미 있는 값입니다');
  if (e?.errno === 1452) throw new AppError(409, 'REFERENCE', '참조 대상이 없습니다');
  throw e;
}

function wrap(conn: Pool | PoolConnection, pool: Pool): Db {
  const self: Db = {
    async q(sql, params = []) {
      try { const [rows] = await conn.query(sql, params); return rows as any[]; } catch (e) { mapErr(e); }
    },
    async one(sql, params = []) { return (await self.q(sql, params))[0] as any; },
    async exec(sql, params = []) {
      try {
        const [r] = await conn.query<ResultSetHeader>(sql, params);
        return { insertId: r.insertId, affected: r.affectedRows };
      } catch (e) { mapErr(e); }
    },
    async tx(fn) {
      if ('release' in conn) return fn(self); // 이미 트랜잭션 안
      const c = await pool.getConnection();
      try {
        await c.beginTransaction();
        const out = await fn(wrap(c, pool));
        await c.commit();
        return out;
      } catch (e) { await c.rollback(); throw e; } finally { c.release(); }
    },
    async close() { await pool.end(); },
    raw() { return pool; },
  };
  return self;
}

export function createDb(cfg: Config['db'], opts: { multipleStatements?: boolean } = {}): Db {
  const pool = mysql.createPool({
    ...cfg, waitForConnections: true, connectionLimit: 10, timezone: '+09:00',
    dateStrings: true, multipleStatements: opts.multipleStatements ?? false, charset: 'utf8mb4',
    typeCast: (field, next) => {
      if (field.type === 'TINY' && field.length === 1) { const v = field.string(); return v === null ? null : v === '1'; }
      if (field.type === 'NEWDECIMAL') { const v = field.string(); return v === null ? null : Number(v); }
      return next();
    },
  });
  return wrap(pool, pool);
}

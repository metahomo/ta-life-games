import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Config } from '../config.js';
import { createDb } from './db.js';

// schema_migrations 표로 001~004 를 한 번씩, 순서대로 적용한다(research R8).
// 이미 적용한 파일의 해시가 바뀌면 멈춘다 — design/ddbm_ddl.sql 을 먼저 고치라는 뜻.
export async function migrate(cfg: Config, log: (s: string) => void = () => {}) {
  const db = createDb(cfg.db, { multipleStatements: true });
  try {
    await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(64) PRIMARY KEY, sha256 CHAR(64) NOT NULL, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
    const files = fs.readdirSync(cfg.migrationsDir).filter((f) => /^\d{3}_.*\.sql$/.test(f)).sort();
    const done = new Map((await db.q('SELECT version, sha256 FROM schema_migrations')).map((r) => [r.version, r.sha256]));
    for (const f of files) {
      const sql = fs.readFileSync(path.join(cfg.migrationsDir, f), 'utf8');
      const sha = crypto.createHash('sha256').update(sql).digest('hex');
      if (done.has(f)) {
        if (done.get(f) !== sha) throw new Error(`이미 적용한 마이그레이션이 바뀌었다: ${f}`);
        continue;
      }
      await db.raw().query(sql);
      await db.exec('INSERT INTO schema_migrations (version, sha256) VALUES (?, ?)', [f, sha]);
      log(`applied ${f}`);
    }
    return files.length;
  } finally { await db.close(); }
}

export async function latestMigration(db: { one: (s: string) => Promise<any> }) {
  const r = await db.one('SELECT MAX(version) v FROM schema_migrations');
  return r?.v ?? null;
}

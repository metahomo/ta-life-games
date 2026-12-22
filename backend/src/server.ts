import { loadConfig } from './config.js';
import { buildApp, buildCtx } from './app.js';
import { migrate } from './storage/migrate.js';

const cfg = loadConfig();
// 시작 때 마이그레이션(기본). MIGRATE_ON_START=0 은 DB 없이 «서버가 뜨는지» 만 보는 CI 이미지 smoke 전용 —
// 운영에서는 끄지 않는다(DB 가 없으면 뜨지 않는 편이 안전하다: 새 파드는 준비 상태가 못 되고 옛 파드가 계속 받는다)
if (process.env.MIGRATE_ON_START !== '0') await migrate(cfg, (s) => console.log(s));
else console.log('migrate: MIGRATE_ON_START=0 — 건너뜀(smoke 전용)');
const ctx = buildCtx(cfg);
const app = await buildApp(ctx);
await app.listen({ host: cfg.apiHost, port: cfg.apiPort });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await app.close(); await ctx.db.close(); process.exit(0); });

import { loadConfig } from './config.js';
import { buildApp, buildCtx } from './app.js';
import { migrate } from './storage/migrate.js';

const cfg = loadConfig();
await migrate(cfg, (s) => console.log(s));
const ctx = buildCtx(cfg);
const app = await buildApp(ctx);
await app.listen({ host: cfg.apiHost, port: cfg.apiPort });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await app.close(); await ctx.db.close(); process.exit(0); });

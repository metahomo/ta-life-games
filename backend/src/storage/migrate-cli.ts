import { loadConfig } from '../config.js';
import { migrate } from './migrate.js';
const cfg = loadConfig();
migrate(cfg, (s) => console.log(s)).then((n) => { console.log(`migrations ok (${n} files) → ${cfg.db.database}`); })
  .catch((e) => { console.error('migrate failed:', e.message); process.exit(1); });

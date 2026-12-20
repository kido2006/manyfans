import { config } from './config.js';
import { initDatabase } from './db/init.js';
import { createApp } from './app.js';

initDatabase({ seed: true });
const app = createApp();

const host = process.env.HOST || (config.nodeEnv === 'production' || process.env.RENDER ? '0.0.0.0' : '127.0.0.1');
app.listen(config.port, host, () => {
  console.log(`[ManyFans API] Listening on http://${host}:${config.port} (${config.nodeEnv})`);
  console.log(`[ManyFans API] SQLite DB: ${config.sqlitePath}`);
  console.log(`[ManyFans API] Dev Sandbox: ${config.enableDevSandbox ? 'ENABLED' : 'DISABLED'}`);
});

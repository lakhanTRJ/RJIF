import { startRegistrationSyncWorker } from './operations/registrationSync.js';
import { startOperationsNotificationWorker } from './operations/notifications.js';
import { operationsPool } from './operations/db.js';
import { createApp } from './app.js';
import { assertProductionConfig, config } from './config.js';
import { pool } from './db.js';
import { startEmailWorker } from './emailWorker.js';

assertProductionConfig();
const server = createApp().listen(config.port, config.host, () =>
  console.log(`RJIF server listening on http://${config.host}:${config.port}`),
);
const stopEmailWorker = startEmailWorker();
const stopOperationsWorker = startOperationsNotificationWorker();
const stopRegistrationSync = startRegistrationSyncWorker();
const sessionCleanup = setInterval(
  async () => {
    try {
      await pool.query('DELETE FROM admin_sessions WHERE expires<UNIX_TIMESTAMP()');
      await pool.query('DELETE FROM account_access_tokens WHERE expires_at<NOW()');
    } catch (error) {
      console.error(
        JSON.stringify({ level: 'error', type: 'token_cleanup', code: error.code || 'cleanup_unavailable' }),
      );
    }
  },
  60 * 60 * 1000,
);
sessionCleanup.unref();
async function shutdown(signal) {
  console.log(`${signal} received; shutting down`);
  clearInterval(sessionCleanup);
  stopEmailWorker();
  stopOperationsWorker();
  stopRegistrationSync();
  server.close(async () => {
    await operationsPool.end();
    await pool.end();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

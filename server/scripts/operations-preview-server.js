import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { pool } from '../src/db.js';
import { operationsPool } from '../src/operations/db.js';
if (
  config.env !== 'test' ||
  config.db.database !== 'rjif_operations_test' ||
  Number(config.db.port) !== 3313 ||
  config.host !== '127.0.0.1'
)
  throw new Error('The preview server is restricted to the isolated loopback test environment.');
const server = createApp().listen(config.port, config.host, () =>
  console.log(
    `Isolated operations preview: http://${config.host}:${config.port}. Notification workers are not started.`,
  ),
);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () =>
    server.close(async () => {
      await operationsPool.end();
      await pool.end();
      process.exit(0);
    }),
  );

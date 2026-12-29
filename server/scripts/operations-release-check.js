import fs from 'node:fs/promises';
import path from 'node:path';
import { constants } from 'node:fs';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import sharp from 'sharp';
import { config, assertProductionConfig } from '../src/config.js';
let db;
try {
  if (config.env !== 'production')
    throw new Error('Load the existing production environment before checking this release.');
  assertProductionConfig();
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 20 || (major === 20 && minor < 9)) throw new Error('Node 20.9 or newer is required.');
  if (
    config.db.database !== 'rjif_staging' ||
    !['127.0.0.1', 'localhost'].includes(config.db.host) ||
    config.db.port !== 3306
  )
    throw new Error('This deployment helper is scoped to the existing local rjif_staging database only.');
  const release = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  await fs.access(path.join(release, 'client/dist/index.html'));
  await fs.access(config.uploadDir, constants.R_OK | constants.W_OK);
  await fs.access(path.dirname(config.uploadDir), constants.W_OK);
  const image = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#c91622' } })
    .jpeg()
    .toBuffer();
  if (!image.length) throw new Error('Native photo processing failed.');
  db = await mysql.createConnection({ ...config.db, timezone: 'Z' });
  const [rows] = await db.query('SELECT id FROM schema_migrations');
  const completed = new Set(rows.map((row) => row.id));
  const files = (await fs.readdir(path.join(release, 'database/migrations')))
    .filter((name) => name.endsWith('.sql'))
    .sort();
  if (files.some((name) => Number(name.slice(0, 3)) < 38 && !completed.has(name)))
    throw new Error('Required pre-existing database migrations are missing.');
  const [tables] = await db.query(
    "SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME LIKE 'ops_%'",
  );
  if (tables.length && !completed.has('038_event_operations_foundation.sql'))
    throw new Error(
      'Untracked operational tables exist. Inspect the earlier migration attempt before proceeding.',
    );
  if (tables.some((row) => row.name === 'ops_event_editions')) {
    const [[active]] = await db.query('SELECT COUNT(*) AS n FROM ops_event_editions WHERE ops_enabled=1');
    if (active.n)
      throw new Error(
        'An operational edition is already activated. This first-release helper cannot be used after cutover.',
      );
  }
  const [[version]] = await db.query('SELECT VERSION() AS version');
  console.log(
    `Preflight passed: Node ${process.versions.node}; native photo processing ready; MySQL ${version.version}; database ${config.db.database}.`,
  );
  console.log('Pending migrations: ' + files.filter((file) => !completed.has(file)).join(', '));
  console.log('No database or application data were changed by this check.');
} catch (error) {
  console.error('Release preflight failed: ' + (error.code || error.message));
  process.exitCode = 1;
} finally {
  if (db) await db.end();
}

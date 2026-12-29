import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { pool, query } from '../src/db.js';
import { operationsPool, operationsQuery } from '../src/operations/db.js';
test(
  'operations feature gate, edition creation, audit and RM isolation work over real HTTP/MySQL',
  { skip: process.env.RJIF_OPERATIONS_INTEGRATION !== '1' },
  async () => {
    assert.equal(config.db.database, 'rjif_operations_test');
    assert.notEqual(config.env, 'production');
    const ids = [],
      eventIds = [],
      suffix = crypto.randomBytes(5).toString('hex'),
      password = 'Isolated-operations-2027!';
    const app = createApp(),
      admin = request.agent(app),
      rm = request.agent(app),
      editor = request.agent(app);
    const previous = config.eventOperationsEnabled;
    try {
      config.eventOperationsEnabled = false;
      assert.equal((await request(app).get('/api/ops/admin/editions')).status, 404);
      config.eventOperationsEnabled = true;
      assert.equal((await request(app).get('/api/ops/admin/editions')).status, 401);
      for (const [role, agent] of [
        ['administrator', admin],
        ['relationship_manager', rm],
        ['editor', editor],
      ]) {
        const email = `${role}-${suffix}@example.invalid`,
          created = await query(
            'INSERT INTO admin_users(email,password_hash,role,is_active) VALUES (?,?,?,1)',
            [email, await bcrypt.hash(password, 4), role],
          );
        ids.push(created.insertId);
        assert.equal((await agent.post('/api/admin/login').send({ email, password })).status, 200);
      }
      const csrf = (await admin.get('/api/ops/session')).body.csrfToken;
      const input = {
        forum: 'india',
        edition_key: `test-${suffix}`,
        name: 'Synthetic event',
        starts_at: '2027-01-06T08:00:00+05:30',
        ends_at: '2027-01-06T21:00:00+05:30',
        timezone: 'Asia/Kolkata',
        venue: 'Test only',
      };
      assert.equal((await admin.post('/api/ops/admin/editions').send(input)).status, 403);
      const made = await admin.post('/api/ops/admin/editions').set('X-CSRF-Token', csrf).send(input);
      assert.equal(made.status, 201);
      eventIds.push(made.body.id);
      assert.equal(made.body.ops_enabled, 0);
      assert.equal(made.body.status, 'draft');
      assert.equal(made.body.starts_at, '2027-01-06T02:30:00.000Z');
      assert.equal(
        (await admin.post('/api/ops/admin/editions').set('X-CSRF-Token', csrf).send(input)).status,
        409,
      );
      const south = await admin
        .post('/api/ops/admin/editions')
        .set('X-CSRF-Token', csrf)
        .send({ ...input, forum: 'south' });
      assert.equal(south.status, 201);
      eventIds.push(south.body.id);
      const rows = (await admin.get('/api/ops/admin/editions')).body;
      assert.equal(rows.filter((row) => eventIds.includes(row.id)).length, 2);
      assert.equal(rows.find((row) => row.id === made.body.id).starts_at, '2027-01-06T02:30:00.000Z');
      assert.equal(
        (await admin.get(`/api/ops/admin/audits?event_id=${made.body.id}`)).body[0].action,
        'edition_created',
      );
      assert.equal((await rm.get('/api/ops/admin/editions')).status, 403);
      assert.equal((await rm.get('/api/admin/registrations')).status, 403);
      assert.equal((await editor.get('/api/ops/admin/editions')).status, 403);
      await query('UPDATE admin_users SET is_active=0 WHERE id=?', [ids[1]]);
      assert.equal((await rm.get('/api/ops/session')).status, 401);
    } finally {
      for (const id of eventIds) {
        await operationsQuery('DELETE FROM ops_audit_log WHERE event_id=?', [id]);
        await operationsQuery('DELETE FROM ops_event_editions WHERE id=?', [id]);
      }
      for (const id of ids) await query('DELETE FROM admin_users WHERE id=?', [id]);
      config.eventOperationsEnabled = previous;
      await operationsPool.end();
      await pool.end();
    }
  },
);

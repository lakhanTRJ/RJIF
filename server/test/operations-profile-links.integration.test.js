import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { config } from '../src/config.js';
import { createApp } from '../src/app.js';
import { pool, query } from '../src/db.js';
import { operationsPool, operationsQuery as sql } from '../src/operations/db.js';
const uuid = () => crypto.randomUUID();
test(
  'provider profile links are scoped, expiring, revocable and single-submission, with approval and allocation protected',
  { skip: process.env.RJIF_OPERATIONS_INTEGRATION !== '1' },
  async () => {
    assert.equal(config.env, 'test');
    assert.equal(config.db.database, 'rjif_operations_test');
    assert.equal(Number(config.db.port), 3313);
    const old = config.eventOperationsEnabled,
      suffix = uuid().slice(0, 8),
      organisations = [];
    let userId, eventId;
    try {
      config.eventOperationsEnabled = true;
      const password = 'Local-profile-link-test!';
      const user = await query(
        "INSERT INTO admin_users(email,password_hash,role,is_active) VALUES (?,?,'administrator',1)",
        [`links-${suffix}@example.invalid`, await bcrypt.hash(password, 4)],
      );
      userId = user.insertId;
      const app = createApp(),
        admin = request.agent(app),
        guest = request(app);
      await admin.post('/api/admin/login').send({ email: `links-${suffix}@example.invalid`, password });
      const csrf = (await admin.get('/api/ops/session')).body.csrfToken;
      const post = (url, body = {}) => admin.post(url).set('X-CSRF-Token', csrf).send(body);
      const event = await post('/api/ops/admin/editions', {
        forum: 'india',
        edition_key: `links-${suffix}`,
        name: 'Profile link test',
        venue: 'Synthetic venue',
        timezone: 'Asia/Kolkata',
        starts_at: '2044-01-06T09:00:00+05:30',
        ends_at: '2044-01-06T19:00:00+05:30',
      });
      assert.equal(event.status, 201);
      eventId = event.body.id;
      const base = `/api/ops/admin/editions/${eventId}`;
      for (let n = 0; n < 2; n++) {
        const org = await post(`${base}/providers`, {
          company_name: `Synthetic company ${n}`,
          description: `Original ${n}`,
          booth_code: `LINK-${n}`,
          capacity: 2,
        });
        assert.equal(org.status, 201);
        organisations.push(org.body.organisation_id);
      }
      const route = (n) => `${base}/providers/${organisations[n]}/profile-link`;
      assert.equal((await guest.post(route(0)).send({})).status, 401);
      assert.equal((await admin.post(route(0)).send({})).status, 403);
      await sql(
        "UPDATE ops_provider_profiles SET approval_status='approved',approved_details=details WHERE event_id=? AND organisation_id=?",
        [eventId, organisations[0]],
      );
      const issued = await post(route(0));
      assert.equal(issued.status, 200);
      const token = new URLSearchParams(new URL(issued.body.url).hash.slice(1)).get('token');
      assert.equal((await post(route(0))).body.url, issued.body.url);
      const view = () => guest.post('/api/ops/public/provider-profile/view').send({ token });
      const initial = await view();
      assert.equal(initial.status, 200);
      assert.equal(initial.body.company_name, 'Synthetic company 0');
      assert.deepEqual(initial.body.booths, ['LINK-0']);
      assert.equal(initial.body.approved_details, undefined);
      assert.equal(initial.body.capacity, undefined);
      const [stored] = await sql('SELECT * FROM ops_provider_profile_links WHERE event_id=?', [eventId]);
      assert.equal(stored.token_hash.length, 64);
      assert.ok(!JSON.stringify(stored).includes(token));
      assert.equal(
        (await guest.post('/api/ops/public/provider-profile/view').send({ token: token + 'x' })).status,
        404,
      );
      assert.equal(
        (
          await guest
            .post('/api/ops/public/provider-profile/submit')
            .send({ token, details: { website: 'javascript:alert(1)' } })
        ).status,
        422,
      );
      const details = {
        company_name: 'Wrong company',
        description: 'Provider supplied details',
        contact_person: 'Provider contact',
        email: 'supplier@example.invalid',
        organisation_id: organisations[1],
        booth_code: 'HACK',
        capacity: 999,
        approval_status: 'approved',
      };
      const submitted = await guest.post('/api/ops/public/provider-profile/submit').send({ token, details });
      assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
      const profiles = await sql(
        'SELECT * FROM ops_provider_profiles WHERE event_id=? ORDER BY organisation_id',
        [eventId],
      );
      const updated =
        typeof profiles[0].details === 'string' ? JSON.parse(profiles[0].details) : profiles[0].details;
      const published =
        typeof profiles[0].approved_details === 'string'
          ? JSON.parse(profiles[0].approved_details)
          : profiles[0].approved_details;
      assert.equal(updated.company_name, 'Synthetic company 0');
      assert.equal(updated.description, 'Provider supplied details');
      assert.equal(profiles[0].approval_status, 'pending');
      assert.equal(published.description, 'Original 0');
      assert.equal(
        (
          await sql(
            'SELECT capacity,booth_code FROM ops_booth_allocations WHERE event_id=? AND organisation_id=?',
            [eventId, organisations[0]],
          )
        )[0].capacity,
        2,
      );
      assert.equal((await view()).status, 410);
      assert.equal(
        (
          await guest
            .post('/api/ops/public/provider-profile/submit')
            .send({ token, details: { description: 'Retry must not overwrite' } })
        ).body.already_submitted,
        true,
      );
      const next = await post(route(0));
      assert.notEqual(next.body.url, issued.body.url);
      const nextToken = new URLSearchParams(new URL(next.body.url).hash.slice(1)).get('token');
      const other = await post(route(1));
      const otherToken = new URLSearchParams(new URL(other.body.url).hash.slice(1)).get('token');
      assert.equal((await post(`${route(0)}/revoke`)).status, 200);
      assert.equal(
        (await guest.post('/api/ops/public/provider-profile/view').send({ token: nextToken })).status,
        410,
      );
      assert.equal(
        (await guest.post('/api/ops/public/provider-profile/view').send({ token: otherToken })).body
          .company_name,
        'Synthetic company 1',
      );
      await sql(
        'UPDATE ops_provider_profile_links SET expires_at=UTC_TIMESTAMP(3)-INTERVAL 1 SECOND WHERE event_id=? AND organisation_id=?',
        [eventId, organisations[1]],
      );
      assert.equal(
        (await guest.post('/api/ops/public/provider-profile/view').send({ token: otherToken })).status,
        410,
      );
      config.eventOperationsEnabled = false;
      assert.equal((await view()).status, 404);
      config.eventOperationsEnabled = true;
    } finally {
      if (eventId) {
        for (const table of [
          'ops_provider_profile_links',
          'ops_booth_allocations',
          'ops_provider_profiles',
          'ops_audit_log',
        ])
          await sql(`DELETE FROM ${table} WHERE event_id=?`, [eventId]);
        await sql('DELETE FROM ops_event_editions WHERE id=?', [eventId]);
      }
      for (const org of organisations) await sql('DELETE FROM ops_provider_organisations WHERE id=?', [org]);
      if (userId) await query('DELETE FROM admin_users WHERE id=?', [userId]);
      config.eventOperationsEnabled = old;
      await operationsPool.end();
      await pool.end();
    }
  },
);

import sharp from 'sharp';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { pool, query } from '../src/db.js';
import { operationsPool, operationsQuery as sql } from '../src/operations/db.js';

test(
  'delegate imports preserve commerce and QR credentials; RM assignments immediately scope profile, notes and private photos',
  { skip: process.env.RJIF_OPERATIONS_INTEGRATION !== '1' },
  async () => {
    assert.equal(config.db.database, 'rjif_operations_test');
    assert.equal(config.env, 'test');
    assert.equal(Number(config.db.port), 3313);
    const suffix = crypto.randomUUID(),
      users = [],
      events = [],
      products = [],
      orders = [],
      participants = [];
    const app = createApp(),
      admin = request.agent(app),
      rm = request.agent(app),
      other = request.agent(app),
      previous = config.eventOperationsEnabled;
    let assetKeys = [];
    try {
      config.eventOperationsEnabled = true;
      for (const [role, agent] of [
        ['administrator', admin],
        ['relationship_manager', rm],
        ['relationship_manager', other],
      ]) {
        const email = `${users.length}-${suffix}@example.invalid`,
          password = 'Isolated-participant-test-2027!';
        const made = await query(
          'INSERT INTO admin_users(email,password_hash,role,is_active) VALUES (?,?,?,1)',
          [email, await bcrypt.hash(password, 4), role],
        );
        users.push(made.insertId);
        assert.equal((await agent.post('/api/admin/login').send({ email, password })).status, 200);
      }
      const csrf = (await admin.get('/api/ops/session')).body.csrfToken,
        rmCsrf = (await rm.get('/api/ops/session')).body.csrfToken;
      const write = (agent, url, body, token = csrf) => agent.post(url).set('X-CSRF-Token', token).send(body);
      for (const forum of ['india', 'south']) {
        const made = await write(admin, '/api/ops/admin/editions', {
          forum,
          edition_key: `participants-${suffix}`,
          name: 'Test edition',
          starts_at: '2027-01-06T08:00:00+05:30',
          ends_at: '2027-01-06T22:00:00+05:30',
          timezone: 'Asia/Kolkata',
          venue: 'Test',
        });
        assert.equal(made.status, 201);
        events.push(made.body.id);
        const [product] = await pool.execute(
          "INSERT INTO commerce_products(code,kind,forum,name,sale_price_paise) VALUES (?,'delegate_pass',?,'Synthetic',10000)",
          [`${forum}-${suffix}`, forum],
        );
        products.push(product.insertId);
        const [order] = await pool.execute(
          "INSERT INTO commerce_orders(public_id,product_id,subtotal_paise,total_paise,customer_name,company,email,phone,billing_address,status,consented_at) VALUES (?,?,10000,10000,'Billing person','Test company','test@example.invalid','9876543210','Test address','paid',NOW())",
          [crypto.randomUUID(), product.insertId],
        );
        orders.push(order.insertId);
        await pool.execute(
          "INSERT INTO order_attendees(order_id,attendee_number,full_name,email,phone) VALUES (?,1,'Actual delegate','test@example.invalid','9876543210')",
          [order.insertId],
        );
      }
      const [attendee] = await query('SELECT id FROM order_attendees WHERE order_id=?', [orders[0]]);
      const qrHash = crypto.randomBytes(32).toString('hex');
      await pool.execute(
        'INSERT INTO digital_passes(order_id,attendee_id,pass_number,qr_token_hash) VALUES (?,?,?,?)',
        [orders[0], attendee.id, `RJIF-2027-${suffix}`, qrHash],
      );
      const url = `/api/ops/admin/editions/${events[0]}`;
      assert.equal(
        (await write(admin, `${url}/import/preview`, { source_order_ids: [orders[1]] })).status,
        422,
      );
      const preview = await write(admin, `${url}/import/preview`, { source_order_ids: [orders[0]] });
      assert.equal(preview.status, 200);
      assert.equal(preview.body.items[0].full_name, 'Actual delegate');
      const imported = await write(admin, `${url}/import/confirm`, { source_order_ids: [orders[0]] });
      assert.equal(imported.status, 200, JSON.stringify(imported.body));
      assert.equal(imported.body.imported, 1);
      let directory = (await admin.get(`${url}/participants`)).body;
      const id = directory.items[0].id;
      participants.push(id);
      assert.equal(directory.items[0].approval_status, 'approved');
      const manual = await write(admin, `${url}/participants`, {
        full_name: 'Manual unapproved',
        approval_status: 'approved',
        payment_status: 'paid',
        legacy_attendee_id: attendee.id,
      });
      assert.equal(manual.status, 201);
      participants.push(manual.body.id);
      assert.equal(
        (
          await sql('SELECT approval_status,legacy_attendee_id FROM ops_participants WHERE id=?', [
            manual.body.id,
          ])
        )[0].approval_status,
        'pending',
      );
      const accountEmails = await query('SELECT id,email FROM admin_users WHERE id IN (?,?)', [
        users[1],
        users[2],
      ]);
      for (const person of accountEmails) {
        const result = await write(admin, `${url}/managers`, {
          email: person.email,
          password: 'Unused-existing-password!',
          full_name: 'Test RM',
          can_edit_delegates: true,
        });
        assert.equal(result.status, 201, JSON.stringify(result.body));
      }
      // RM allocation picker searches human details and scopes the edition.
      const candidates = await admin.get(`${url}/assignment-candidates`).query({ q: 'Actual delegate' });
      assert.equal(candidates.status, 200, JSON.stringify(candidates.body));
      assert.deepEqual(
        candidates.body.items.map((row) => row.id),
        [id],
      );
      assert.equal(candidates.body.items[0].manager_user_id, null);
      assert.equal(
        (await admin.get(`${url}/assignment-candidates`).query({ q: 'Test company' })).body.total,
        1,
      );
      assert.equal(
        (await admin.get(`${url}/assignment-candidates`).query({ q: '9876543210' })).body.total,
        1,
      );
      assert.equal(
        (await admin.get(`${url}/assignment-candidates`).query({ q: 'test@example.invalid' })).body.total,
        1,
      );
      assert.equal((await admin.get(`${url}/assignment-candidates`).query({ q: '%' })).body.total, 0);
      assert.equal(
        (await admin.get(`${url}/assignment-candidates`).query({ manager: 'invalid' })).status,
        422,
      );
      assert.equal((await rm.get(`${url}/assignment-candidates`)).status, 403);
      assert.equal(
        (await admin.get(`/api/ops/admin/editions/${events[1]}/assignment-candidates`)).body.total,
        0,
      );
      const selection = await admin
        .get(`${url}/assignment-candidates`)
        .query({ q: 'Actual delegate', selection: 'all' });
      assert.deepEqual(selection.body.items, [{ id, manager_user_id: null }]);
      assert.equal((await rm.get(`/api/ops/rm/participants/${id}`)).status, 404);
      assert.equal(
        (
          await write(admin, `${url}/assignments`, {
            participant_ids: [id],
            manager_user_id: users[1],
            reason: 'Test allocation',
          })
        ).status,
        200,
      );
      const assigned = await admin.get(`${url}/assignment-candidates`).query({ manager: users[1] });
      assert.equal(assigned.body.total, 1);
      assert.equal(assigned.body.items[0].manager_name, 'Test RM');
      assert.equal(
        (await admin.get(`${url}/assignment-candidates`).query({ q: 'Actual delegate' })).body.total,
        0,
      );
      // A stale browser must not overwrite another administrator's assignment.
      const stale = await write(admin, `${url}/assignments`, {
        participant_ids: [id],
        manager_user_id: users[2],
        reason: 'Stale selection',
        expected_assignments: [{ participant_id: id, manager_user_id: null }],
      });
      assert.equal(stale.status, 409, JSON.stringify(stale.body));
      const unchanged = await write(admin, `${url}/assignments`, {
        participant_ids: [id],
        manager_user_id: users[1],
        reason: 'Same selection',
        expected_assignments: [{ participant_id: id, manager_user_id: users[1] }],
      });
      assert.equal(unchanged.status, 200, JSON.stringify(unchanged.body));
      assert.equal(unchanged.body.changed, 0);
      assert.equal((await rm.get(`/api/ops/rm/participants/${id}`)).status, 200);
      assert.equal((await other.get(`/api/ops/rm/participants/${id}`)).status, 404);
      assert.equal((await rm.get(`/api/ops/rm/editions/${events[0]}/participants`)).body.total, 1);
      assert.equal((await rm.get(`/api/ops/rm/editions/${events[1]}/participants`)).body.total, 0);
      assert.equal(
        (
          await rm
            .put(`/api/ops/rm/participants/${id}`)
            .set('X-CSRF-Token', rmCsrf)
            .send({ designation: 'Owner', payment_status: 'refunded' })
        ).status,
        200,
      );
      assert.equal(
        (await write(rm, `/api/ops/rm/participants/${id}/notes`, { body: 'Private follow-up' }, rmCsrf))
          .status,
        201,
      );
      // Genuine tiny PNG fixture, not a public CMS upload.
      const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#c91622' } })
        .png()
        .toBuffer();
      const uploaded = await rm
        .post(`/api/ops/rm/participants/${id}/photo`)
        .set('X-CSRF-Token', rmCsrf)
        .attach('photo', png, { filename: 'portrait.png', contentType: 'image/png' });
      assert.equal(uploaded.status, 201, JSON.stringify(uploaded.body));
      assetKeys = (await sql('SELECT storage_key FROM ops_assets WHERE participant_id=?', [id])).map(
        (r) => r.storage_key,
      );
      assert.equal((await rm.get(`/api/ops/rm/participants/${id}/photo`)).status, 200);
      assert.equal((await other.get(`/api/ops/rm/participants/${id}/photo`)).status, 404);
      assert.equal((await request(app).get(`/api/ops/admin/participants/${id}/photo`)).status, 401);
      assert.equal((await request(app).get(`/media/${assetKeys[0]}`)).status, 404);
      const permission = await admin
        .put(`${url}/managers/${users[1]}`)
        .set('X-CSRF-Token', csrf)
        .send({ is_active: true, can_edit_delegates: false, full_name: 'Test RM', mobile: '' });
      assert.equal(permission.status, 200);
      assert.equal(
        (
          await rm
            .put(`/api/ops/rm/participants/${id}`)
            .set('X-CSRF-Token', rmCsrf)
            .send({ company: 'Forbidden edit' })
        ).status,
        403,
      );
      assert.equal(
        (
          await write(admin, `${url}/assignments`, {
            participant_ids: [id, 999999999],
            manager_user_id: users[2],
            reason: 'Must rollback',
          })
        ).status,
        422,
      );
      assert.equal((await rm.get(`/api/ops/rm/participants/${id}`)).status, 200);
      assert.equal(
        (
          await write(admin, `${url}/assignments`, {
            participant_ids: [id],
            manager_user_id: users[2],
            reason: 'Reassigned',
          })
        ).status,
        200,
      );
      assert.equal((await rm.get(`/api/ops/rm/participants/${id}`)).status, 404);
      assert.equal((await rm.get(`/api/ops/rm/participants/${id}/notes`)).status, 404);
      assert.equal((await rm.get(`/api/ops/rm/participants/${id}/photo`)).status, 404);
      const again = await write(admin, `${url}/import/confirm`, { source_order_ids: [orders[0]] });
      assert.equal(again.body.existing, 1);
      assert.equal(again.body.imported, 0);
      assert.equal(
        (await sql('SELECT designation FROM ops_participants WHERE id=?', [id]))[0].designation,
        'Owner',
      );
      assert.equal(
        (await query('SELECT status FROM commerce_orders WHERE id=?', [orders[0]]))[0].status,
        'paid',
      );
      assert.equal(
        (await query('SELECT qr_token_hash FROM digital_passes WHERE order_id=?', [orders[0]]))[0]
          .qr_token_hash,
        qrHash,
      );
      assert.equal(
        (await other.get(`/api/ops/rm/participants/${id}/notes`)).body[0].body,
        'Private follow-up',
      );
    } finally {
      for (const eventId of events) {
        await sql(
          'DELETE a FROM ops_notification_attempts a JOIN ops_notification_jobs j ON j.id=a.job_id WHERE j.event_id=?',
          [eventId],
        );
        await sql('DELETE FROM ops_notification_jobs WHERE event_id=?', [eventId]);
        await sql('DELETE FROM ops_account_grants WHERE event_id=?', [eventId]);
        const ids = (await sql('SELECT id FROM ops_participants WHERE event_id=?', [eventId])).map(
          (r) => r.id,
        );
        for (const id of ids) {
          await sql('UPDATE ops_participants SET photo_asset_id=NULL WHERE id=?', [id]);
          for (const table of [
            'ops_assets',
            'ops_participant_notes',
            'ops_assignment_history',
            'ops_rm_assignments',
          ])
            await sql(`DELETE FROM ${table} WHERE participant_id=?`, [id]);
        }
        await sql('DELETE FROM ops_passes WHERE event_id=?', [eventId]);
        await sql('DELETE FROM ops_participants WHERE event_id=?', [eventId]);
        await sql('DELETE FROM ops_staff_memberships WHERE event_id=?', [eventId]);
        await sql('DELETE FROM ops_audit_log WHERE event_id=?', [eventId]);
        await sql('DELETE FROM ops_event_editions WHERE id=?', [eventId]);
      }
      for (const key of assetKeys)
        await fs.unlink(path.resolve(config.uploadDir, '../event-operations-private', key)).catch(() => {});
      for (const id of orders) {
        await query('DELETE FROM digital_passes WHERE order_id=?', [id]);
        await query('DELETE FROM commerce_orders WHERE id=?', [id]);
      }
      for (const id of products) await query('DELETE FROM commerce_products WHERE id=?', [id]);
      for (const id of users) await query('DELETE FROM admin_users WHERE id=?', [id]);
      config.eventOperationsEnabled = previous;
      await operationsPool.end();
      await pool.end();
    }
  },
);

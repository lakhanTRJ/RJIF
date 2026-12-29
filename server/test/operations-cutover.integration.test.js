import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { config } from '../src/config.js';
import { createApp } from '../src/app.js';
import { pool, query } from '../src/db.js';
import { operationsPool, operationsQuery as sql } from '../src/operations/db.js';
import { passToken, sha256 } from '../src/passService.js';
import { syncIssuedOrder } from '../src/operations/registrationSync.js';
const uuid = () => crypto.randomUUID();
test(
  'cutover reconciles legacy first entry, preserves old QR links, links subsequent payments, and audits attendance void/reinstate atomically',
  { skip: process.env.RJIF_OPERATIONS_INTEGRATION !== '1' },
  async () => {
    assert.equal(config.env, 'test');
    assert.equal(config.db.database, 'rjif_operations_test');
    assert.equal(Number(config.db.port), 3313);
    const app = createApp(),
      admin = request.agent(app),
      suffix = uuid().slice(0, 8),
      users = [],
      orders = [],
      originalFlag = config.eventOperationsEnabled;
    let eventId, productId;
    try {
      config.eventOperationsEnabled = true;
      const password = 'Synthetic-cutover-password!';
      for (const role of ['administrator', 'event_staff']) {
        const u = await query(
          'INSERT INTO admin_users(email,password_hash,role,is_active) VALUES (?,?,?,1)',
          [`${role}-${suffix}@example.invalid`, await bcrypt.hash(password, 4), role],
        );
        users.push(u.insertId);
      }
      assert.equal(
        (
          await admin
            .post('/api/admin/login')
            .send({ email: `administrator-${suffix}@example.invalid`, password })
        ).status,
        200,
      );
      const csrf = (await admin.get('/api/ops/session')).body.csrfToken;
      const post = (url, body) => admin.post(url).set('X-CSRF-Token', csrf).send(body),
        put = (url, body) => admin.put(url).set('X-CSRF-Token', csrf).send(body);
      const starts = new Date(Date.now() - 3600000).toISOString(),
        ends = new Date(Date.now() + 3600000).toISOString(),
        year = starts.slice(0, 4);
      const e = await post('/api/ops/admin/editions', {
        forum: 'south',
        edition_key: `cutover-${suffix}`,
        name: 'Synthetic cutover event',
        venue: 'Test only',
        timezone: 'UTC',
        starts_at: starts,
        ends_at: ends,
      });
      assert.equal(e.status, 201);
      eventId = e.body.id;
      const base = `/api/ops/admin/editions/${eventId}`;
      const product = await query(
        "INSERT INTO commerce_products(code,kind,forum,name,sale_price_paise) VALUES (?,'delegate_pass','south','Synthetic cutover',10000)",
        [`cutover-${suffix}`],
      );
      productId = product.insertId;
      for (const [n, status] of [
        [1, 'paid'],
        [2, 'pending'],
      ]) {
        const o = await query(
          "INSERT INTO commerce_orders(public_id,product_id,subtotal_paise,total_paise,customer_name,company,email,phone,billing_address,status,consented_at) VALUES (?,?,10000,10000,'Synthetic contact','Synthetic company','contact@example.invalid','9876543210','Test address',?,NOW())",
          [uuid(), productId, status],
        );
        orders.push(o.insertId);
        await query(
          'INSERT INTO order_attendees(order_id,attendee_number,full_name,email,phone) VALUES (?,1,?,?,?)',
          [o.insertId, `Synthetic delegate ${n}`, 'delegate@example.invalid', '9876543210'],
        );
      }
      const attendees = await query(
        'SELECT id,order_id FROM order_attendees WHERE order_id IN (?,?) ORDER BY id',
        orders,
      );
      const number = `RJSF-${year}-${suffix.toUpperCase()}`,
        token = passToken(number),
        hash = sha256(token);
      await sql(
        "INSERT INTO digital_passes(order_id,attendee_id,pass_number,qr_token_hash,status,checked_in_at) VALUES (?,?,?,?,'checked_in',UTC_TIMESTAMP()-INTERVAL 30 MINUTE)",
        [orders[0], attendees[0].id, number, hash],
      );
      const imported = await post(`${base}/import/confirm`, { source_order_ids: orders });
      assert.equal(imported.status, 200, JSON.stringify(imported.body));
      assert.equal(imported.body.imported, 2);
      assert.equal(
        (await put(`${base}/days`, { days: [{ opens_at: starts, closes_at: ends }] })).status,
        200,
      );
      await post(`${base}/gates`, { name: 'Test gate' });
      const [gate] = await sql('SELECT id FROM ops_gates WHERE event_id=?', [eventId]);
      assert.equal(
        (await put(`${base}/staff/${users[1]}`, { gate_id: gate.id, is_active: true })).status,
        200,
      );
      assert.equal((await admin.get(`${base}/readiness`)).body.ready, false);
      assert.equal(
        (await post(`${base}/legacy-history/confirm`, { legacy_timezone: 'Asia/Kolkata' })).status,
        422,
      );
      const history = await post(`${base}/legacy-history/preview`, { legacy_timezone: 'UTC' });
      assert.equal(history.body.entry_candidates, 1);
      assert.equal((await post(`${base}/legacy-history/confirm`, { legacy_timezone: 'UTC' })).status, 200);
      const repeat = await post(`${base}/legacy-history/confirm`, { legacy_timezone: 'UTC' });
      assert.equal(repeat.body.entry_candidates, 0);
      const ready = await admin.get(`${base}/readiness`);
      assert.equal(ready.body.ready, true, JSON.stringify(ready.body));
      assert.equal((await post(`${base}/activate`, { acknowledgement: e.body.edition_key })).status, 200);
      const overview = (await admin.get(`${base}/overview`)).body;
      assert.equal(overview.attendance.unique_attendees, 1);
      assert.equal(overview.attendance.inside, 0);
      assert.equal(overview.attendance.checked_out, 0);
      assert.equal(
        (await query('SELECT qr_token_hash FROM digital_passes WHERE pass_number=?', [number]))[0]
          .qr_token_hash,
        hash,
      );
      const oldLink = await request(app).get(`/api/public/passes/${encodeURIComponent(token)}`);
      assert.equal(oldLink.status, 200);
      assert.ok(oldLink.body.operations_pass_url.startsWith('/event-pass/#token='));
      const legacyPdf = await request(app).get(`/api/public/passes/${encodeURIComponent(token)}/pdf`);
      assert.equal(legacyPdf.status, 200);
      assert.equal(legacyPdf.headers['content-type'], 'application/pdf');
      assert.equal((await post('/api/admin/check-in/scan', { pass_number: number })).status, 409);
      const enter = await post('/api/ops/gate/movements', {
        event_id: eventId,
        credential: token,
        direction: 'in',
        gate_id: gate.id,
        request_key: uuid(),
      });
      assert.equal(enter.status, 200, JSON.stringify(enter.body));
      const leave = await post('/api/ops/gate/movements', {
        event_id: eventId,
        credential: token,
        direction: 'out',
        gate_id: gate.id,
        request_key: uuid(),
      });
      assert.equal(leave.status, 200);
      const bad = await post(`${base}/attendance/adjustments`, {
        movement_ids: [enter.body.movement_id],
        action: 'void',
        reason: 'Synthetic incorrect pairing',
        request_key: uuid(),
      });
      assert.equal(bad.status, 409);
      assert.equal(
        (
          await sql('SELECT COUNT(*) AS n FROM ops_attendance_adjustments WHERE movement_id=?', [
            enter.body.movement_id,
          ])
        )[0].n,
        0,
      );
      const adjustment = {
        movement_ids: [enter.body.movement_id, leave.body.movement_id],
        action: 'void',
        reason: 'Synthetic scan correction',
        request_key: uuid(),
      };
      assert.equal((await post(`${base}/attendance/adjustments`, adjustment)).status, 200);
      assert.equal((await post(`${base}/attendance/adjustments`, adjustment)).body.adjusted, 2);
      assert.equal(
        (
          await sql(
            'SELECT COUNT(*) AS n FROM ops_attendance_adjustments a JOIN ops_attendance_movements m ON m.id=a.movement_id WHERE m.event_id=?',
            [eventId],
          )
        )[0].n,
        2,
      );
      assert.equal((await admin.get(`${base}/overview`)).body.attendance.checked_out, 0);
      const [pending] = await sql(
        'SELECT id FROM ops_participants WHERE event_id=? AND legacy_attendee_id=?',
        [eventId, attendees[1].id],
      );
      await sql("UPDATE ops_participants SET designation='Keep this edit' WHERE id=?", [pending.id]);
      await query("UPDATE commerce_orders SET status='paid' WHERE id=?", [orders[1]]);
      const nextNumber = `RJSF-${year}-NEXT-${suffix}`,
        nextToken = passToken(nextNumber);
      await query(
        'INSERT INTO digital_passes(order_id,attendee_id,pass_number,qr_token_hash) VALUES (?,?,?,?)',
        [orders[1], attendees[1].id, nextNumber, sha256(nextToken)],
      );
      await syncIssuedOrder(orders[1]);
      const [updated] = await sql(
        'SELECT approval_status,designation,approval_mode FROM ops_participants WHERE id=?',
        [pending.id],
      );
      assert.equal(updated.approval_status, 'approved');
      assert.equal(updated.approval_mode, 'commerce');
      assert.equal(updated.designation, 'Keep this edit');
      assert.equal(
        (await request(app).post('/api/ops/public/pass/view').send({ token: nextToken })).status,
        200,
      );
      assert.equal(
        (
          await post(`/api/ops/admin/participants/${pending.id}/approval`, {
            approval_status: 'revoked',
            reason: 'Synthetic admin hold',
          })
        ).status,
        200,
      );
      await syncIssuedOrder(orders[1]);
      assert.equal(
        (await sql('SELECT approval_status FROM ops_participants WHERE id=?', [pending.id]))[0]
          .approval_status,
        'revoked',
      );
      assert.equal(
        (await request(app).post('/api/ops/public/pass/view').send({ token: nextToken })).status,
        403,
      );
      const [mappedPass] = await sql(
        'SELECT id FROM ops_passes WHERE legacy_pass_id=(SELECT id FROM digital_passes WHERE pass_number=?)',
        [number],
      );
      assert.equal(
        (
          await post(`/api/ops/admin/passes/${mappedPass.id}/revoke`, {
            reason: 'Synthetic cancellation check',
          })
        ).status,
        200,
      );
      for (const suffix of ['', '/qr.svg', '/pdf'])
        assert.equal(
          (await request(app).get(`/api/public/passes/${encodeURIComponent(token)}${suffix}`)).status,
          403,
        );
    } finally {
      if (eventId) {
        await sql(
          'DELETE a FROM ops_notification_attempts a JOIN ops_notification_jobs j ON j.id=a.job_id WHERE j.event_id=?',
          [eventId],
        );
        for (const table of [
          'ops_notification_jobs',
          'ops_account_grants',
          'ops_request_results',
          'ops_legacy_imports',
        ])
          await sql(`DELETE FROM ${table} WHERE event_id=?`, [eventId]);
        await sql(
          'DELETE a FROM ops_attendance_adjustments a JOIN ops_attendance_movements m ON m.id=a.movement_id WHERE m.event_id=?',
          [eventId],
        );
        for (const table of [
          'ops_attendance_movements',
          'ops_presence',
          'ops_passes',
          'ops_participants',
          'ops_audit_log',
          'ops_staff_memberships',
          'ops_gates',
          'ops_event_days',
        ])
          await sql(`DELETE FROM ${table} WHERE event_id=?`, [eventId]);
        await sql('DELETE FROM ops_event_editions WHERE id=?', [eventId]);
      }
      for (const order of orders) {
        await query('DELETE FROM digital_passes WHERE order_id=?', [order]);
        await query('DELETE FROM commerce_orders WHERE id=?', [order]);
      }
      if (productId) await query('DELETE FROM commerce_products WHERE id=?', [productId]);
      for (const user of users) await query('DELETE FROM admin_users WHERE id=?', [user]);
      config.eventOperationsEnabled = originalFlag;
      await operationsPool.end();
      await pool.end();
    }
  },
);

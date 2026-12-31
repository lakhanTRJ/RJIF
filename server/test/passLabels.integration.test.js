import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { inflateSync } from 'node:zlib';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { config } from '../src/config.js';
import { createApp } from '../src/app.js';
import { pool, query } from '../src/db.js';
import { operationsPool, operationsQuery as sql } from '../src/operations/db.js';
import { passToken, sha256, emailOrderPasses } from '../src/passService.js';
import { issueIndividualPass } from '../src/operations/passes.js';
const uuid = () => crypto.randomUUID();
const binary = (res, done) => {
  const chunks = [];
  res.on('data', (chunk) => chunks.push(chunk));
  res.on('end', () => done(null, Buffer.concat(chunks)));
};
function pdfText(buffer) {
  let text = '';
  for (const match of buffer.toString('latin1').matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    try {
      const data = inflateSync(Buffer.from(match[1], 'latin1')).toString('latin1');
      text += [...data.matchAll(/<([a-f0-9]+)>/gi)]
        .map((row) => Buffer.from(row[1], 'hex').toString('latin1'))
        .join('');
    } catch {
      /* Image and uncompressed streams are not text. */
    }
  }
  return text;
}
test(
  'pass labels support speakers, exhibitors, partners and custom text on existing QR passes without changing payment or participant permissions',
  { skip: process.env.RJIF_OPERATIONS_INTEGRATION !== '1' },
  async () => {
    assert.equal(config.env, 'test');
    assert.equal(config.db.database, 'rjif_operations_test');
    assert.equal(Number(config.db.port), 3313);
    const suffix = uuid().slice(0, 8),
      users = [],
      previous = config.eventOperationsEnabled;
    let eventId, orderId, productId, orgId;
    try {
      config.eventOperationsEnabled = true;
      const app = createApp(),
        admin = request.agent(app),
        rm = request.agent(app),
        password = 'Synthetic-label-test-password!';
      for (const [role, agent] of [
        ['administrator', admin],
        ['relationship_manager', rm],
      ]) {
        const email = `label-${role}-${suffix}@example.invalid`,
          made = await query('INSERT INTO admin_users(email,password_hash,role,is_active) VALUES (?,?,?,1)', [
            email,
            await bcrypt.hash(password, 4),
            role,
          ]);
        users.push(made.insertId);
        assert.equal((await agent.post('/api/admin/login').send({ email, password })).status, 200);
      }
      const csrf = (await admin.get('/api/ops/session')).body.csrfToken;
      const post = (url, body) => admin.post(url).set('X-CSRF-Token', csrf).send(body),
        put = (url, body) => admin.put(url).set('X-CSRF-Token', csrf).send(body);
      const event = await post('/api/ops/admin/editions', {
        forum: 'india',
        edition_key: `labels-${suffix}`,
        name: 'Synthetic label event',
        starts_at: '2047-01-07T09:00:00+05:30',
        ends_at: '2047-01-07T21:00:00+05:30',
        timezone: 'Asia/Kolkata',
        venue: 'Synthetic',
      });
      assert.equal(event.status, 201);
      eventId = event.body.id;
      const product = await query(
        "INSERT INTO commerce_products(code,kind,forum,name,sale_price_paise) VALUES (?,'delegate_pass','india','Synthetic label pass',10000)",
        [`labels-${suffix}`],
      );
      productId = product.insertId;
      const order = await query(
        "INSERT INTO commerce_orders(public_id,product_id,subtotal_paise,total_paise,customer_name,company,email,phone,billing_address,status,consented_at) VALUES (?,?,10000,11800,'Synthetic contact','Synthetic company','contact@example.invalid','9000000000','Synthetic','paid',UTC_TIMESTAMP())",
        [uuid(), productId],
      );
      orderId = order.insertId;
      const attendee = await query(
        "INSERT INTO order_attendees(order_id,attendee_number,full_name,email,phone) VALUES (?,1,'Synthetic speaker','speaker@example.invalid','9000000001')",
        [orderId],
      );
      const number = `RJIF-2047-LABEL-${suffix}`,
        token = passToken(number);
      await query(
        'INSERT INTO digital_passes(order_id,attendee_id,pass_number,qr_token_hash) VALUES (?,?,?,?)',
        [orderId, attendee.insertId, number, sha256(token)],
      );
      const legacyBase = `/api/admin/registrations/${orderId}`,
        labelUrl = `${legacyBase}/attendees/${attendee.insertId}/pass-label`;
      assert.equal((await request(app).get(`${legacyBase}/pass-labels`)).status, 401);
      assert.equal((await rm.get(`${legacyBase}/pass-labels`)).status, 403);
      const list = await admin.get(`${legacyBase}/pass-labels`);
      assert.equal(list.status, 200);
      assert.equal(list.body.items[0].label, 'Delegate');
      assert.equal((await admin.put(labelUrl).send({ label: 'Speaker' })).status, 403);
      for (const label of ['', 'x'.repeat(41), 'Bad\nLabel', ['Speaker']])
        assert.equal((await put(labelUrl, { label })).status, 422);
      assert.equal(
        (await put(`${legacyBase}/attendees/999999999/pass-label`, { label: 'Speaker' })).status,
        404,
      );
      const beforeMoney = await query('SELECT * FROM commerce_orders WHERE id=?', [orderId]),
        beforePass = await query('SELECT * FROM digital_passes WHERE order_id=?', [orderId]);
      assert.equal(
        (
          await put(labelUrl, {
            label: 'Speaker',
            original_label: 'Delegate',
            category: 'provider_representative',
          })
        ).status,
        200,
      );
      const view = await request(app).get(`/api/public/passes/${encodeURIComponent(token)}`);
      assert.equal(view.status, 200);
      assert.equal(view.body.pass_label, 'Speaker');
      assert.equal(view.headers['cache-control'], 'no-store');
      const legacyPdf = await request(app)
        .get(`/api/public/passes/${encodeURIComponent(token)}/pdf`)
        .buffer(true)
        .parse(binary);
      assert.equal(legacyPdf.status, 200);
      assert.match(pdfText(legacyPdf.body), /SPEAKER PASS/);
      let email;
      await emailOrderPasses(orderId, {
        sendMail: async (message) => {
          email = message;
        },
      });
      assert.match(pdfText(email.attachments[0].content), /SPEAKER PASS/);
      assert.equal(email.to, 'contact@example.invalid');

      const imported = await post(`/api/ops/admin/editions/${eventId}/import/confirm`, {
        source_order_ids: [orderId],
      });
      assert.equal(imported.status, 200);
      const [participant] = await sql(
        'SELECT * FROM ops_participants WHERE event_id=? AND legacy_attendee_id=?',
        [eventId, attendee.insertId],
      );
      const opsUrl = `/api/ops/admin/participants/${participant.id}/pass-label`;
      assert.equal((await admin.get(opsUrl)).body.label, 'Speaker');
      assert.equal((await rm.get(opsUrl)).status, 403);
      assert.equal((await put(opsUrl, { label: 'Partner', original_label: 'Speaker' })).status, 200);
      assert.equal((await put(labelUrl, { label: 'Delegate', original_label: 'Speaker' })).status, 409);
      assert.equal(
        (await request(app).get(`/api/public/passes/${encodeURIComponent(token)}`)).body.pass_label,
        'Partner',
      );
      const opsView = await request(app).post('/api/ops/public/pass/view').send({ token });
      assert.equal(opsView.status, 200, JSON.stringify(opsView.body));
      assert.equal(opsView.body.pass_label, 'Partner');
      assert.equal(opsView.body.category, 'delegate');
      const opsPdf = await request(app)
        .post('/api/ops/public/pass/pdf')
        .send({ token })
        .buffer(true)
        .parse(binary);
      assert.equal(opsPdf.status, 200);
      assert.match(pdfText(opsPdf.body), /PARTNER/);
      assert.deepEqual(await query('SELECT * FROM commerce_orders WHERE id=?', [orderId]), beforeMoney);
      assert.deepEqual(await query('SELECT * FROM digital_passes WHERE order_id=?', [orderId]), beforePass);
      const org = await sql('INSERT INTO ops_provider_organisations(public_id,name) VALUES (?,?)', [
        uuid(),
        'Synthetic exhibitor',
      ]);
      orgId = org.insertId;
      await sql(
        "INSERT INTO ops_provider_profiles(event_id,organisation_id,details,approval_status) VALUES (?,?,'{}','approved')",
        [eventId, orgId],
      );
      const rep = await sql(
        "INSERT INTO ops_participants(public_id,event_id,category,approval_status,full_name,company) VALUES (?,?,'provider_representative','approved','Synthetic exhibitor representative','Synthetic exhibitor')",
        [uuid(), eventId],
      );
      await sql('INSERT INTO ops_representatives(participant_id,organisation_id) VALUES (?,?)', [
        rep.insertId,
        orgId,
      ]);
      const repPass = await issueIndividualPass(eventId, rep.insertId, { id: users[0] });
      const repView = await request(app).post('/api/ops/public/pass/view').send({ token: repPass.token });
      assert.equal(repView.status, 200);
      assert.equal(repView.body.pass_label, 'Exhibitor');
      const repLabel = `/api/ops/admin/participants/${rep.insertId}/pass-label`;
      assert.equal((await put(repLabel, { label: 'VIP Guest' })).status, 200);
      const updated = await request(app).post('/api/ops/public/pass/view').send({ token: repPass.token });
      assert.equal(updated.body.pass_label, 'VIP Guest');
      assert.equal(updated.body.category, 'provider_representative');
      const customPdf = await request(app)
        .post('/api/ops/public/pass/pdf')
        .send({ token: repPass.token })
        .buffer(true)
        .parse(binary);
      assert.equal(customPdf.status, 200);
      assert.match(pdfText(customPdf.body), /VIP GUEST/);
      const pending = await sql(
        "INSERT INTO ops_participants(public_id,event_id,full_name) VALUES (?,?,'Synthetic pending')",
        [uuid(), eventId],
      );
      assert.equal(
        (await put(`/api/ops/admin/participants/${pending.insertId}/pass-label`, { label: 'Speaker' }))
          .status,
        200,
      );
      assert.equal((await post(`/api/ops/admin/participants/${pending.insertId}/pass`, {})).status, 403);
      assert.ok(
        (
          await query(
            "SELECT id FROM admin_audit_log WHERE admin_user_id=? AND action='pass_label_updated'",
            [users[0]],
          )
        ).length >= 3,
      );
    } finally {
      if (eventId) {
        await sql(
          'DELETE a FROM ops_notification_attempts a JOIN ops_notification_jobs j ON j.id=a.job_id WHERE j.event_id=?',
          [eventId],
        );
        for (const table of ['ops_notification_jobs', 'ops_account_grants', 'ops_passes'])
          await sql(`DELETE FROM ${table} WHERE event_id=?`, [eventId]);
        await sql(
          'DELETE r FROM ops_representatives r JOIN ops_participants p ON p.id=r.participant_id WHERE p.event_id=?',
          [eventId],
        );
        for (const table of ['ops_participants', 'ops_provider_profiles', 'ops_audit_log'])
          await sql(`DELETE FROM ${table} WHERE event_id=?`, [eventId]);
        await sql('DELETE FROM ops_event_editions WHERE id=?', [eventId]);
      }
      if (orgId) await sql('DELETE FROM ops_provider_organisations WHERE id=?', [orgId]);
      if (orderId) {
        await query('DELETE FROM digital_passes WHERE order_id=?', [orderId]);
        await query('DELETE FROM commerce_orders WHERE id=?', [orderId]);
      }
      if (productId) await query('DELETE FROM commerce_products WHERE id=?', [productId]);
      for (const id of users) {
        await query('DELETE FROM admin_audit_log WHERE admin_user_id=?', [id]);
        await query('DELETE FROM admin_users WHERE id=?', [id]);
      }
      config.eventOperationsEnabled = previous;
      await operationsPool.end();
      await pool.end();
    }
  },
);

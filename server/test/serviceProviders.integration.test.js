import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { config } from '../src/config.js';
import { pool } from '../src/db.js';
import { createApp } from '../src/app.js';

test(
  'service provider bookings, payment verification, webhook, private uploads and admin actions',
  { skip: process.env.RJIF_SERVICE_INTEGRATION !== '1' },
  async () => {
    assert.equal(config.db.database, 'rjif_local');
    assert.notEqual(config.env, 'production');
    const account = {
      keyId: 'rzp_test_service_preview',
      keySecret: 'service-preview-secret',
      webhookSecret: 'service-preview-webhook',
    };
    config.razorpay = account;
    config.razorpayLegacy = {};
    const nativeFetch = global.fetch;
    const orders = new Map();
    let sequence = 0;
    global.fetch = async (url, options) => {
      assert.match(String(url), /^https:\/\/api\.razorpay\.com\/v1\//);
      if (String(url).endsWith('/orders') && options.method === 'POST') {
        const body = JSON.parse(options.body);
        const row = { ...body, id: 'order_service_preview_' + ++sequence, status: 'created', amount_paid: 0 };
        orders.set(row.id, row);
        return Response.json(row);
      }
      if (String(url).includes('/payments/')) {
        const row = [...orders.values()][0];
        return Response.json({
          id: 'pay_service_preview',
          order_id: row.id,
          amount: row.amount,
          currency: 'INR',
          status: 'captured',
        });
      }
      throw new Error('Unexpected gateway call');
    };
    const app = createApp();
    const admin = request.agent(app);
    const publicClient = request(app);
    const email = 'admin@service-preview.invalid';
    let adminId;
    const files = [];
    try {
      const [created] = await pool.execute(
        "INSERT INTO admin_users (email,password_hash,role,is_active) VALUES (?,?,'administrator',1)",
        [email, await bcrypt.hash('Service-preview-password!2027', 10)],
      );
      adminId = created.insertId;
      const login = await admin
        .post('/api/admin/login')
        .send({ email, password: 'Service-preview-password!2027' });
      assert.equal(login.status, 200);
      const session = await admin.get('/api/admin/session');
      const csrf = session.body.csrfToken;
      assert.ok(csrf);
      const boothEdit = '/api/admin/service-provider/booths/BR-8';
      assert.equal((await publicClient.put(boothEdit).send({})).status, 401);
      assert.equal((await admin.put(boothEdit).send({})).status, 403);
      assert.equal(
        (
          await admin
            .put(boothEdit)
            .set('X-CSRF-Token', csrf)
            .send({
              allocation_name: 'Preview display',
              booth_name: 'Booth BR-8',
              price: '75000.00',
              type_name: '6 ft booth',
              size_text: '6 ft square',
              includes_text: 'Table and chairs',
              details: '<b>Plain booth details</b>',
            })
        ).status,
        200,
      );
      const boothList = await publicClient.get('/api/public/service-provider/booths');
      const edited = boothList.body.find((row) => row.code === 'BR-8');
      assert.equal(edited.allocation_name, 'Preview display');
      assert.equal(edited.details, '<b>Plain booth details</b>');
      assert.equal(edited.status, 'booked');
      assert.equal(
        (await admin.put(boothEdit).set('X-CSRF-Token', csrf).send({ allocation_name: '' })).status,
        200,
      );
      assert.equal(edited.size_text, '6 ft square');
      assert.equal(Number(edited.price_paise), 7500000);

      const contact = {
        company: 'Integration Preview',
        full_name: 'Preview Person',
        email: 'person@service-preview.invalid',
        phone: '9876543210',
        gstin: '27ABCDE1234F1Z5',
      };
      const booking = (booth, method, key) => ({
        ...contact,
        booth_code: booth,
        payment_method: method,
        addons: [],
        idempotency_key: key,
        total_paise: 1,
      });
      const bank = await publicClient
        .post('/api/public/service-provider/bookings')
        .send(booking('BR-8', 'bank', 'integration-bank-attempt-1'));
      assert.equal(bank.status, 201, JSON.stringify(bank.body));
      assert.equal(bank.body.status, 'awaiting_bank');
      assert.equal(bank.body.total_paise, 8850000);
      const retry = await publicClient
        .post('/api/public/service-provider/bookings')
        .send(booking('BR-8', 'bank', 'integration-bank-attempt-1'));
      assert.equal(retry.body.reference, bank.body.reference);
      const conflict = await publicClient
        .post('/api/public/service-provider/bookings')
        .send(booking('BR-8', 'bank', 'integration-bank-attempt-2'));
      assert.equal(conflict.status, 409);
      let rows = await admin.get('/api/admin/service-provider');
      const bankRow = rows.body.bookings.find((row) => row.public_id === bank.body.reference);
      assert.ok(bankRow);
      assert.equal((await request(app).get('/api/admin/service-provider')).status, 401);
      assert.equal(
        (
          await admin
            .post(`/api/admin/service-provider/bookings/${bankRow.id}/mark-paid`)
            .send({ amount_received: '88500', reference: 'test' })
        ).status,
        403,
      );
      assert.equal(
        (
          await admin
            .post(`/api/admin/service-provider/bookings/${bankRow.id}/mark-paid`)
            .set('X-CSRF-Token', csrf)
            .send({ amount_received: '1', reference: 'test' })
        ).status,
        422,
      );
      assert.equal(
        (
          await admin
            .post(`/api/admin/service-provider/bookings/${bankRow.id}/mark-paid`)
            .set('X-CSRF-Token', csrf)
            .send({ amount_received: '88500', reference: 'NEFT-PREVIEW' })
        ).status,
        200,
      );
      assert.equal(
        (
          await admin
            .post(`/api/admin/service-provider/bookings/${bankRow.id}/cancel`)
            .set('X-CSRF-Token', csrf)
            .send({})
        ).status,
        409,
      );
      const online = await publicClient
        .post('/api/public/service-provider/bookings')
        .send(booking('BR-7', 'razorpay', 'integration-online-attempt-1'));
      assert.equal(online.status, 201, JSON.stringify(online.body));
      assert.equal(online.body.gateway.amount, 8850000);
      const gatewayId = online.body.gateway.order_id;
      const confirmation = {
        razorpay_order_id: gatewayId,
        razorpay_payment_id: 'pay_service_preview',
        razorpay_signature: '0'.repeat(64),
      };
      assert.equal(
        (await publicClient.post('/api/public/service-provider/payments/verify').send(confirmation)).status,
        400,
      );
      confirmation.razorpay_signature = crypto
        .createHmac('sha256', account.keySecret)
        .update(`${gatewayId}|pay_service_preview`)
        .digest('hex');
      const verified = await publicClient
        .post('/api/public/service-provider/payments/verify')
        .send(confirmation);
      assert.equal(verified.status, 200, JSON.stringify(verified.body));
      assert.equal(verified.body.status, 'paid');
      const event = {
        event: 'payment.captured',
        payload: {
          payment: {
            entity: {
              id: 'pay_service_preview',
              order_id: gatewayId,
              amount: 8850000,
              currency: 'INR',
              status: 'captured',
            },
          },
        },
      };
      const raw = JSON.stringify(event);
      const signature = crypto.createHmac('sha256', account.webhookSecret).update(raw).digest('hex');
      const webhook = await publicClient
        .post('/api/public/payments/razorpay/webhook')
        .set('x-razorpay-signature', signature)
        .set('x-razorpay-event-id', 'service-preview-event')
        .send(event);
      assert.equal(webhook.status, 200, JSON.stringify(webhook.body));
      const race = await Promise.all(
        ['a', 'b'].map((suffix) =>
          publicClient
            .post('/api/public/service-provider/bookings')
            .send(booking('BR-4', 'bank', 'integration-race-attempt-' + suffix)),
        ),
      );
      assert.deepEqual(race.map((result) => result.status).sort(), [201, 409]);
      const pending = race.find((result) => result.status === 201);
      rows = await admin.get('/api/admin/service-provider');
      const pendingRow = rows.body.bookings.find((row) => row.public_id === pending.body.reference);
      assert.equal(
        (
          await admin
            .post(`/api/admin/service-provider/bookings/${pendingRow.id}/cancel`)
            .set('X-CSRF-Token', csrf)
            .send({})
        ).status,
        200,
      );
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aC1kAAAAASUVORK5CYII=',
        'base64',
      );
      const pdf = Buffer.from('%PDF-1.4\nPreview document\n%%EOF');
      let upload = publicClient.post('/api/public/service-provider/checklist');
      for (const [key, value] of Object.entries({
        ...contact,
        email: '',
        gstin: '',
        company_profile: 'Preview company profile.',
        pass_names: 'Person One\nPerson Two',
        needs_power: 'yes',
        needs_screen: 'no',
      }))
        upload = upload.field(key, value);
      for (const field of [
        'backdrop_pdf',
        'social_artwork',
        'catalogue_ad',
        'owner_photo',
        'logo_pdf',
        'logo_png',
      ])
        upload = upload.attach(field, field.endsWith('pdf') ? pdf : png, {
          filename: field + (field.endsWith('pdf') ? '.pdf' : '.png'),
        });
      const submitted = await upload;
      assert.equal(submitted.status, 201, JSON.stringify(submitted.body));
      rows = await admin.get('/api/admin/service-provider');
      const submission = rows.body.submissions.find((row) => row.public_id === submitted.body.reference);
      assert.ok(submission);
      const metadata = typeof submission.files === 'string' ? JSON.parse(submission.files) : submission.files;
      files.push(...Object.values(metadata).map((file) => file.stored));
      const fileUrl = `/api/admin/service-provider/submissions/${submission.id}/files/logo_png`;
      assert.equal((await publicClient.get(fileUrl)).status, 401);
      assert.equal((await admin.get(fileUrl)).status, 200);
      assert.equal(
        (await publicClient.get('/media/service-provider-private/' + metadata.logo_png.stored)).status,
        404,
      );
    } finally {
      global.fetch = nativeFetch;
      await pool.execute(
        "UPDATE service_booths SET details=NULL,size_text='6 ft × 6 ft',includes_text='Standard setup and branded backdrop · One table and two chairs · Two exhibitor passes' WHERE code='BR-8'",
      );
      const [bookings] = await pool.execute(
        "SELECT id,booth_code FROM service_bookings WHERE email='person@service-preview.invalid'",
      );
      for (const row of bookings)
        await pool.execute(
          "UPDATE service_booths SET status='available',active_booking_id=NULL,allocation_name=NULL WHERE code=? AND active_booking_id=?",
          [row.booth_code, row.id],
        );
      await pool.execute("DELETE FROM service_bookings WHERE email='person@service-preview.invalid'");
      await pool.execute(
        "DELETE FROM service_submissions WHERE company='Integration Preview' AND full_name='Preview Person'",
      );
      await pool.execute('DELETE FROM payment_events WHERE provider_event_id=?', [
        `${account.keyId}:service-preview-event`,
      ]);
      if (adminId) {
        await pool.execute('DELETE FROM admin_audit_log WHERE admin_user_id=?', [adminId]);
        await pool.execute('DELETE FROM admin_users WHERE id=?', [adminId]);
      }
      for (const file of files)
        await fs.unlink(path.resolve(config.uploadDir, '../service-provider-private', file)).catch(() => {});
      await pool.end();
    }
  },
);

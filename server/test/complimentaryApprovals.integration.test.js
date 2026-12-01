import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { pool } from '../src/db.js';
import { issuePassesForOrder, queuePassEmail } from '../src/passService.js';

test(
  'shared complimentary requests wait for approval, enforce company capacity and issue once',
  { skip: process.env.RJIF_APPROVAL_INTEGRATION !== '1' },
  async () => {
    assert.equal(config.db.database, 'rjif_approval_test');
    assert.equal(Number(config.db.port), 3308);
    assert.equal(config.env, 'test');
    const app = createApp(),
      client = request(app),
      admin = request.agent(app);
    const unique = crypto.randomUUID(),
      email = `admin-${unique}@approval.invalid`;
    const nativeFetch = global.fetch;
    global.fetch = async () => {
      throw new Error('External requests are forbidden in approval tests.');
    };
    try {
      await pool.execute(
        "INSERT INTO admin_users (email,password_hash,role,is_active) VALUES (?,?,'administrator',1)",
        [email, await bcrypt.hash('Approval-preview-password!2027', 10)],
      );
      assert.equal(
        (await admin.post('/api/admin/login').send({ email, password: 'Approval-preview-password!2027' }))
          .status,
        200,
      );
      const csrf = (await admin.get('/api/admin/session')).body.csrfToken;
      const created = await admin
        .post('/api/admin/products')
        .set('X-CSRF-Token', csrf)
        .send({
          code: 'approval-' + unique,
          forum: 'india',
          name: 'Shared company complimentary',
          member_count: 1,
          redemption_limit: 162,
          requires_approval: true,
          expires_at: '2030-12-01T00:00:00Z',
        });
      assert.equal(created.status, 201, JSON.stringify(created.body));
      const link = new URL(created.body.checkoutUrl, 'https://preview.invalid');
      const body = (company) => ({
        product_code: link.searchParams.get('pass'),
        complimentary_token: link.searchParams.get('complimentary'),
        quantity: 2,
        idempotency_key: crypto.randomUUID(),
        company,
        customer_name: 'Preview Person',
        email: 'contact@approval.invalid',
        phone: '9876543210',
        billing_address: 'Preview Address',
        consent: true,
        attendees: [
          { full_name: 'Person One', email: 'one@approval.invalid', phone: '9876543210' },
          { full_name: 'Person Two', email: 'two@approval.invalid', phone: '9876543211' },
        ],
      });
      const products = await client
        .get('/api/public/products')
        .query({ code: body('').product_code, complimentary: body('').complimentary_token });
      assert.equal(products.body[0].requires_approval, 1);
      const legacy = await admin
        .post('/api/admin/products')
        .set('X-CSRF-Token', csrf)
        .send({
          code: 'legacy-' + unique,
          forum: 'india',
          name: 'Legacy two-person pass',
          member_count: 2,
          redemption_limit: 162,
          requires_approval: false,
          expires_at: '2030-12-01T00:00:00Z',
        });
      assert.equal(legacy.status, 201);
      const legacyLink = new URL(legacy.body.checkoutUrl, 'https://preview.invalid');
      assert.equal(
        (
          await client
            .post('/api/public/checkout')
            .send({
              ...body('Legacy Company'),
              product_code: legacyLink.searchParams.get('pass'),
              complimentary_token: legacyLink.searchParams.get('complimentary'),
              quantity: 2,
            })
        ).status,
        409,
      );
      const input = body('Preview Jewellery Pvt Ltd');
      assert.equal((await client.post('/api/public/checkout').send({ ...input, quantity: 3 })).status, 409);
      assert.equal((await client.post('/api/public/checkout').send({ ...input, attendees: [] })).status, 422);
      const pending = await client.post('/api/public/checkout').send(input);
      assert.equal(pending.status, 201, JSON.stringify(pending.body));
      assert.equal(pending.body.status, 'awaiting_approval');
      assert.equal((await client.post('/api/public/checkout').send(input)).body.status, 'awaiting_approval');
      const [[order]] = await pool.execute('SELECT * FROM commerce_orders WHERE public_id=?', [
        pending.body.orderId,
      ]);
      assert.equal(order.status, 'pending');
      assert.equal(order.paid_at, null);
      assert.deepEqual(await issuePassesForOrder(order.id), []);
      assert.equal((await queuePassEmail(order.id)).queued, false);
      const [[early]] = await pool.execute('SELECT COUNT(*) AS total FROM email_jobs WHERE order_id=?', [
        order.id,
      ]);
      assert.equal(early.total, 0);
      assert.equal(
        (await client.post('/api/public/checkout').send(body('PREVIEW JEWELLERY PVT. LTD.'))).status,
        409,
      );
      const review = `/api/admin/registrations/${order.id}/complimentary/approve`;
      assert.equal((await client.post(review).send({})).status, 401);
      assert.equal((await admin.post(review).send({})).status, 403);
      assert.equal(
        (
          await admin
            .post(`/api/admin/registrations/${order.id}/mark-paid`)
            .set('X-CSRF-Token', csrf)
            .send({})
        ).status,
        409,
      );
      const filtered = await admin.get('/api/admin/registrations?registration_type=pending_approval');
      assert.ok(filtered.body.some((row) => row.id === order.id));
      const approved = await admin.post(review).set('X-CSRF-Token', csrf).send({});
      assert.equal(approved.status, 200, JSON.stringify(approved.body));
      assert.equal((await admin.post(review).set('X-CSRF-Token', csrf).send({})).status, 200);
      const [[counts]] = await pool.execute(
        'SELECT (SELECT COUNT(*) FROM digital_passes WHERE order_id=?) AS passes,(SELECT COUNT(*) FROM email_jobs WHERE order_id=?) AS emails',
        [order.id, order.id],
      );
      assert.equal(counts.passes, 2);
      assert.equal(counts.emails, 1);
      assert.ok(
        (await admin.get('/api/admin/registrations?registration_type=approved')).body.some(
          (row) => row.id === order.id,
        ),
      );
      const rejected = await client.post('/api/public/checkout').send(body('Second Preview Company'));
      assert.equal(rejected.status, 201);
      const [[second]] = await pool.execute('SELECT id FROM commerce_orders WHERE public_id=?', [
        rejected.body.orderId,
      ]);
      assert.equal(
        (
          await admin
            .post(`/api/admin/registrations/${second.id}/complimentary/reject`)
            .set('X-CSRF-Token', csrf)
            .send({})
        ).status,
        200,
      );
      assert.equal(
        (
          await admin
            .post(`/api/admin/registrations/${second.id}/complimentary/approve`)
            .set('X-CSRF-Token', csrf)
            .send({})
        ).status,
        409,
      );
      const race = await Promise.all(
        [1, 2].map(() => client.post('/api/public/checkout').send(body('Race Preview Company'))),
      );
      assert.deepEqual(race.map((r) => r.status).sort(), [201, 409]);
      const configurable = await admin
        .post('/api/admin/products')
        .set('X-CSRF-Token', csrf)
        .send({
          code: 'configurable-' + unique,
          forum: 'india',
          name: 'Configurable company limit',
          member_count: 1,
          redemption_limit: 162,
          requires_approval: true,
          company_pass_limit: 3,
          expires_at: '2030-12-01T00:00:00Z',
        });
      assert.equal(configurable.status, 201);
      const customLink = new URL(configurable.body.checkoutUrl, 'https://preview.invalid');
      const customBody = {
        ...body('Three Preview Company'),
        product_code: customLink.searchParams.get('pass'),
        complimentary_token: customLink.searchParams.get('complimentary'),
        quantity: 3,
      };
      customBody.attendees.push({
        full_name: 'Person Three',
        email: 'three@approval.invalid',
        phone: '9876543212',
      });
      const three = await client.post('/api/public/checkout').send(customBody);
      assert.equal(three.status, 201, JSON.stringify(three.body));
      const [[threeOrder]] = await pool.execute('SELECT id FROM commerce_orders WHERE public_id=?', [
        three.body.orderId,
      ]);
      const rows = (await admin.get('/api/admin/products')).body;
      const product = rows.find((row) => row.id === configurable.body.id);
      assert.equal(product.company_pass_limit, 3);
      assert.equal((await admin.put(`/api/admin/products/${product.id}`).set('X-CSRF-Token',csrf).send({...product,inventory_limit:''})).status,200);
      const cleared=(await admin.get('/api/admin/products')).body.find(row=>row.id===product.id);
      assert.equal(cleared.inventory_limit,null);
      assert.equal((await admin.put(`/api/admin/products/${product.id}`).set('X-CSRF-Token',csrf).send({...product,inventory_limit:0})).status,422);

      assert.equal(
        (
          await admin
            .put(`/api/admin/products/${product.id}`)
            .set('X-CSRF-Token', csrf)
            .send({ ...product, company_pass_limit: 1 })
        ).status,
        200,
      );
      assert.equal(
        (
          await admin
            .post(`/api/admin/registrations/${threeOrder.id}/complimentary/approve`)
            .set('X-CSRF-Token', csrf)
            .send({})
        ).status,
        409,
      );
      assert.equal(
        (
          await client
            .post('/api/public/checkout')
            .send({
              ...customBody,
              idempotency_key: crypto.randomUUID(),
              company: 'Over One Preview',
              quantity: 2,
            })
        ).status,
        409,
      );
      const one = await client
        .post('/api/public/checkout')
        .send({
          ...customBody,
          idempotency_key: crypto.randomUUID(),
          company: 'One Preview Company',
          quantity: 1,
          attendees: customBody.attendees.slice(0, 1),
        });
      assert.equal(one.status, 201, JSON.stringify(one.body));
      assert.equal(
        (
          await admin
            .put(`/api/admin/products/${product.id}`)
            .set('X-CSRF-Token', csrf)
            .send({ ...product, company_pass_limit: 3 })
        ).status,
        200,
      );
      assert.equal(
        (
          await admin
            .post(`/api/admin/registrations/${threeOrder.id}/complimentary/approve`)
            .set('X-CSRF-Token', csrf)
            .send({})
        ).status,
        200,
      );
    } finally {
      global.fetch = nativeFetch;
      await pool.end();
    }
  },
);

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { config } from '../src/config.js';
import { createApp } from '../src/app.js';
import { pool, query } from '../src/db.js';
const uuid = () => crypto.randomUUID();
test(
  'registration search finds older orders and attendee/pass details while combining payment filters and literal wildcard text',
  { skip: process.env.RJIF_OPERATIONS_INTEGRATION !== '1' },
  async () => {
    assert.equal(config.env, 'test');
    assert.equal(config.db.database, 'rjif_operations_test');
    assert.equal(Number(config.db.port), 3313);
    const suffix = uuid().slice(0, 8);
    let userId, productId, orderId;
    try {
      const password = 'Local-registration-search-test!';
      const user = await query(
        "INSERT INTO admin_users(email,password_hash,role,is_active) VALUES (?,?,'administrator',1)",
        [`search-${suffix}@example.invalid`, await bcrypt.hash(password, 4)],
      );
      userId = user.insertId;
      const app = createApp(),
        admin = request.agent(app);
      await admin.post('/api/admin/login').send({ email: `search-${suffix}@example.invalid`, password });
      const product = await query(
        "INSERT INTO commerce_products(code,kind,forum,name,sale_price_paise) VALUES (?,'delegate_pass','india','Synthetic search pass',10000)",
        [`search-${suffix}`],
      );
      productId = product.insertId;
      const old = await query(
        "INSERT INTO commerce_orders(public_id,product_id,subtotal_paise,total_paise,customer_name,company,email,phone,billing_address,status,consented_at,created_at) VALUES (?,?,10000,11800,?,?,?,'9876543210','Synthetic address','paid',UTC_TIMESTAMP(),'2020-01-01 00:00:00')",
        [
          uuid(),
          productId,
          `Older delegate ${suffix}`,
          `100%_Jewels${suffix}`,
          `old-${suffix}@example.invalid`,
        ],
      );
      orderId = old.insertId;
      const fillerValues = [];
      for (let n = 0; n < 200; n++) fillerValues.push(uuid(), productId);
      await query(
        'INSERT INTO commerce_orders(public_id,product_id,subtotal_paise,total_paise,customer_name,company,email,phone,billing_address,status,consented_at) VALUES ' +
          Array(200)
            .fill(
              "(?,?,10000,11800,'Synthetic filler','Filler company','filler@example.invalid','9000000000','Test address','pending',UTC_TIMESTAMP())",
            )
            .join(','),
        fillerValues,
      );
      const attendee = await query(
        'INSERT INTO order_attendees(order_id,attendee_number,full_name,email,phone) VALUES (?,1,?,?,?)',
        [orderId, `Guest ${suffix}`, `guest-${suffix}@example.invalid`, '9000000123'],
      );
      const pass = `RJIF-2044-SEARCH-${suffix}`;
      await query(
        'INSERT INTO digital_passes(order_id,attendee_id,pass_number,qr_token_hash) VALUES (?,?,?,?)',
        [orderId, attendee.insertId, pass, '0'.repeat(64)],
      );
      assert.ok(!(await admin.get('/api/admin/registrations')).body.some((r) => r.id === orderId));
      for (const term of [
        `Older delegate ${suffix}`,
        `100%_Jewels${suffix}`,
        `old-${suffix}@example.invalid`,
        `Guest ${suffix}`,
        `guest-${suffix}@example.invalid`,
        pass,
      ]) {
        const result = await admin.get('/api/admin/registrations').query({ q: term });
        assert.equal(result.status, 200, JSON.stringify(result.body));
        assert.deepEqual(
          result.body.map((r) => r.id),
          [orderId],
        );
      }
      assert.equal(
        (await admin.get('/api/admin/registrations').query({ q: pass, payment_status: 'paid' })).body.length,
        1,
      );
      assert.equal(
        (await admin.get('/api/admin/registrations').query({ q: pass, payment_status: 'failed' })).body
          .length,
        0,
      );
      assert.equal(
        (await admin.get('/api/admin/registrations').query({ q: pass, registration_type: 'complimentary' }))
          .body.length,
        0,
      );
      assert.equal((await admin.get('/api/admin/registrations').query({ q: 'x'.repeat(121) })).status, 422);
      await query('UPDATE commerce_orders SET archived_at=UTC_TIMESTAMP() WHERE id=?', [orderId]);
      assert.deepEqual((await admin.get('/api/admin/registrations').query({ q: pass })).body, []);
    } finally {
      if (orderId) {
        await query('DELETE FROM digital_passes WHERE order_id=?', [orderId]);
        await query('DELETE FROM order_attendees WHERE order_id=?', [orderId]);
      }
      if (productId) {
        await query('DELETE FROM commerce_orders WHERE product_id=?', [productId]);
        await query('DELETE FROM commerce_products WHERE id=?', [productId]);
      }
      if (userId) await query('DELETE FROM admin_users WHERE id=?', [userId]);
      await pool.end();
    }
  },
);

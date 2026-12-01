import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { pool } from '../src/db.js';
test(
  'South Forum can be hidden and reopened without removing content or disabling admin access',
  { skip: process.env.RJIF_VISIBILITY_INTEGRATION !== '1' },
  async () => {
    assert.equal(config.db.database, 'rjif_approval_test');
    assert.equal(Number(config.db.port), 3308);
    assert.equal(config.env, 'test');
    const app = createApp(),
      client = request(app),
      admin = request.agent(app),
      id = crypto.randomUUID(),
      email = `visibility-${id}@preview.invalid`;
    try {
      await pool.execute(
        "INSERT INTO admin_users (email,password_hash,role,is_active) VALUES (?,?,'administrator',1)",
        [email, await bcrypt.hash('Visibility-preview-password!2027', 10)],
      );
      assert.equal(
        (await admin.post('/api/admin/login').send({ email, password: 'Visibility-preview-password!2027' }))
          .status,
        200,
      );
      const csrf = (await admin.get('/api/admin/session')).body.csrfToken;
      await pool.execute(
        "INSERT INTO pages (path,title,is_published) VALUES ('/conference-south/','South Forum',1) ON DUPLICATE KEY UPDATE is_published=1",
      );
      await pool.execute(
        "INSERT INTO commerce_products (code,kind,forum,name,sale_price_paise,member_count,is_active) VALUES (?,'delegate_pass','south','South preview',10000,1,1)",
        ['south-visibility-' + id],
      );
      assert.equal(
        (await client.put('/api/admin/forum-visibility').send({ south_forum_visible: true })).status,
        401,
      );
      assert.equal(
        (await admin.put('/api/admin/forum-visibility').send({ south_forum_visible: true })).status,
        403,
      );
      assert.equal(
        (
          await admin
            .put('/api/admin/forum-visibility')
            .set('X-CSRF-Token', csrf)
            .send({ south_forum_visible: 'false' })
        ).status,
        422,
      );
      for (const visible of [false, true, false]) {
        assert.equal(
          (
            await admin
              .put('/api/admin/forum-visibility')
              .set('X-CSRF-Token', csrf)
              .send({ south_forum_visible: visible })
          ).status,
          200,
        );
        assert.equal((await client.get('/api/public/forum-visibility')).body.south_forum_visible, visible);
        const page = await client.get('/conference-south/');
        assert.equal(page.status, visible ? 200 : 302);
        if (!visible) assert.equal(page.headers.location, '/');
        const sitemap = await client.get('/sitemap.xml');
        assert.equal(sitemap.text.includes('/conference-south/'), visible);
        assert.equal((await client.get('/api/public/forum/south')).status, visible ? 200 : 404);
        assert.equal((await admin.get('/api/admin/forums/south')).status, 200);
        const products = await client.get('/api/public/products?forum=south');
        assert.equal(
          products.body.some((row) => row.code === 'south-visibility-' + id),
          visible,
        );
      }
      const booking = await client
        .post('/api/public/checkout')
        .send({
          product_code: 'south-visibility-' + id,
          quantity: 1,
          idempotency_key: crypto.randomUUID(),
          customer_name: 'Preview Person',
          company: 'Preview Company',
          email: 'contact@visibility.invalid',
          phone: '9876543210',
          billing_address: 'Preview address',
          consent: true,
        });
      assert.equal(booking.status, 409);
      assert.equal((await client.get('/api/public/page?path=/conference-south/')).status, 404);
    } finally {
      await pool.end();
    }
  },
);

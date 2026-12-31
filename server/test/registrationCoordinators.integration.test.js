import readExcelFile from 'read-excel-file/node';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { config } from '../src/config.js';
import { createApp } from '../src/app.js';
import { pool, query } from '../src/db.js';
import { operationsPool } from '../src/operations/db.js';
const uuid = () => crypto.randomUUID();
const binary = (res, done) => {
  const chunks = [];
  res.on('data', (chunk) => chunks.push(chunk));
  res.on('end', () => done(null, Buffer.concat(chunks)));
};

test(
  'registration coordinators can be created, assigned, changed and cleared with admin-only access, persistence and audit while preserving payments and passes',
  { skip: process.env.RJIF_OPERATIONS_INTEGRATION !== '1' },
  async () => {
    assert.equal(config.env, 'test');
    assert.equal(config.db.database, 'rjif_operations_test');
    assert.equal(Number(config.db.port), 3313);
    const suffix = uuid().slice(0, 8),
      users = [],
      people = [];
    let productId, orderId;
    try {
      const app = createApp(),
        admin = request.agent(app),
        publisher = request.agent(app),
        password = 'Synthetic-coordination-password!';
      for (const [role, agent] of [
        ['administrator', admin],
        ['article_publisher', publisher],
      ]) {
        const email = `coord-${role}-${suffix}@example.invalid`,
          user = await query('INSERT INTO admin_users(email,password_hash,role,is_active) VALUES (?,?,?,1)', [
            email,
            await bcrypt.hash(password, 4),
            role,
          ]);
        users.push(user.insertId);
        assert.equal((await agent.post('/api/admin/login').send({ email, password })).status, 200);
      }
      const csrf = (await admin.get('/api/admin/session')).body.csrfToken;
      const made = await query(
        "INSERT INTO commerce_products(code,kind,forum,name,sale_price_paise) VALUES (?,'delegate_pass','india','Synthetic coordinated pass',10000)",
        [`coord-${suffix}`],
      );
      productId = made.insertId;
      const order = await query(
        "INSERT INTO commerce_orders(public_id,product_id,subtotal_paise,total_paise,customer_name,company,email,phone,billing_address,status,consented_at) VALUES (?,?,10000,11800,?,'Synthetic company','coord@example.invalid','9000000000','Synthetic address','paid',UTC_TIMESTAMP())",
        [uuid(), productId, `Coordinator billing ${suffix}`],
      );
      orderId = order.insertId;
      const attendee = await query(
        "INSERT INTO order_attendees(order_id,attendee_number,full_name,email,phone) VALUES (?,1,'Synthetic delegate','guest@example.invalid','9000000001')",
        [orderId],
      );
      await query(
        'INSERT INTO digital_passes(order_id,attendee_id,pass_number,qr_token_hash) VALUES (?,?,?,?)',
        [orderId, attendee.insertId, `RJIF-2037-COORD-${suffix}`, crypto.randomBytes(32).toString('hex')],
      );
      const originalOrder = (await query('SELECT * FROM commerce_orders WHERE id=?', [orderId]))[0],
        originalPasses = await query('SELECT * FROM digital_passes WHERE order_id=?', [orderId]);
      const url = '/api/admin/registration-coordinators',
        assignUrl = `/api/admin/registrations/${orderId}/coordinator`,
        create = (body) => admin.post(url).set('X-CSRF-Token', csrf).send(body),
        assign = (coordinator_id) => admin.put(assignUrl).set('X-CSRF-Token', csrf).send({ coordinator_id });
      assert.equal((await request(app).get(url)).status, 401);
      assert.equal((await publisher.get(url)).status, 403);
      assert.equal((await admin.post(url).send({ name: 'No csrf' })).status, 403);
      assert.equal((await create({ name: '   ' })).status, 422);
      assert.equal((await create({ name: 'Invalid\nName' })).status, 422);
      const name = `Coordinator ${suffix}`;
      const created = await create({ name: `  Coordinator   ${suffix}  `, order_id: orderId });
      assert.equal(created.status, 201, JSON.stringify(created.body));
      people.push(created.body.person.id);
      assert.equal(created.body.person.name, name);
      assert.equal(created.body.coordinator_id, people[0]);
      assert.equal((await create({ name: name.toUpperCase() })).status, 409);
      assert.ok((await admin.get(url)).body.some((p) => p.id === people[0] && p.name === name));
      const list = await admin.get('/api/admin/registrations').query({ q: String(orderId) });
      assert.equal(list.status, 200, JSON.stringify(list.body));
      const row = list.body.find((r) => r.id === orderId);
      assert.equal(row.coordinator_id, people[0]);
      assert.equal(row.coordinator_name, name);
      async function exportedCoordinator() {
        const response = await admin.get('/api/admin/exports/registrations.xlsx').buffer(true).parse(binary);
        assert.equal(response.status, 200);
        const sheets = await readExcelFile(response.body);
        for (const sheet of sheets) {
          const headers = sheet.data[0],
            reference = headers.indexOf('Order reference'),
            coordinator = headers.indexOf('Coordinated by');
          assert.ok(coordinator >= 0);
          const exported = sheet.data.find(
            (item, index) => index > 0 && item[reference] === originalOrder.public_id,
          );
          assert.ok(exported);
          const expected =
            (
              await query(
                'SELECT c.name FROM registration_coordination r JOIN registration_coordinators c ON c.id=r.coordinator_id WHERE r.order_id=?',
                [orderId],
              )
            )[0]?.name || null;
          assert.equal(exported[coordinator] ?? null, expected);
        }
      }
      await exportedCoordinator();

      const other = await create({ name: `Another coordinator ${suffix}` });
      assert.equal(other.status, 201);
      people.push(other.body.person.id);
      assert.equal((await assign(people[1])).status, 200);
      await exportedCoordinator();
      assert.equal(
        (await query('SELECT coordinator_id FROM registration_coordination WHERE order_id=?', [orderId]))[0]
          .coordinator_id,
        people[1],
      );
      assert.equal((await publisher.put(assignUrl).send({ coordinator_id: people[0] })).status, 403);
      assert.equal((await assign(999999999)).status, 422);
      assert.equal(
        (await query('SELECT coordinator_id FROM registration_coordination WHERE order_id=?', [orderId]))[0]
          .coordinator_id,
        people[1],
      );
      assert.equal((await assign(null)).status, 200);
      await exportedCoordinator();
      assert.equal(
        (await query('SELECT * FROM registration_coordination WHERE order_id=?', [orderId])).length,
        0,
      );
      assert.equal(
        (
          await admin
            .put('/api/admin/registrations/999999999/coordinator')
            .set('X-CSRF-Token', csrf)
            .send({ coordinator_id: people[0] })
        ).status,
        404,
      );
      assert.deepEqual(
        (await query('SELECT * FROM commerce_orders WHERE id=?', [orderId]))[0],
        originalOrder,
      );
      assert.deepEqual(
        await query('SELECT * FROM digital_passes WHERE order_id=?', [orderId]),
        originalPasses,
      );
      assert.equal(
        (
          await query(
            "SELECT COUNT(*) n FROM admin_audit_log WHERE action='registration_coordinator_assigned' AND entity_id=? AND admin_user_id=?",
            [String(orderId), users[0]],
          )
        )[0].n,
        3,
      );
      await query('UPDATE commerce_orders SET archived_at=UTC_TIMESTAMP() WHERE id=?', [orderId]);
      assert.equal((await assign(people[0])).status, 404);
      const invalidCreate = await create({ name: `Not created ${suffix}`, order_id: orderId });
      assert.equal(invalidCreate.status, 404);
      assert.equal(
        (await query('SELECT id FROM registration_coordinators WHERE name=?', [`Not created ${suffix}`]))
          .length,
        0,
      );
    } finally {
      if (orderId) {
        await query('DELETE FROM digital_passes WHERE order_id=?', [orderId]);
        await query('DELETE FROM commerce_orders WHERE id=?', [orderId]);
      }
      if (productId) await query('DELETE FROM commerce_products WHERE id=?', [productId]);
      for (const id of people) await query('DELETE FROM registration_coordinators WHERE id=?', [id]);
      for (const id of users) {
        await query('DELETE FROM admin_audit_log WHERE admin_user_id=?', [id]);
        await query('DELETE FROM admin_users WHERE id=?', [id]);
      }
      await operationsPool.end();
      await pool.end();
    }
  },
);

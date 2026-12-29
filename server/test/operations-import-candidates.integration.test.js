import { passToken, sha256 } from '../src/passService.js';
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
  'registration picker searches contacts and passes, filters import progress/type/payment, scopes editions and safely selects all pages',
  { skip: process.env.RJIF_OPERATIONS_INTEGRATION !== '1' },
  async () => {
    assert.equal(config.env, 'test');
    assert.equal(config.db.database, 'rjif_operations_test');
    assert.equal(Number(config.db.port), 3313);
    const suffix = uuid().slice(0, 8),
      users = [],
      products = [],
      orders = [];
    let eventId;
    const before = config.eventOperationsEnabled;
    try {
      config.eventOperationsEnabled = true;
      const app = createApp(),
        admin = request.agent(app),
        rm = request.agent(app);
      for (const [role, agent] of [
        ['administrator', admin],
        ['relationship_manager', rm],
      ]) {
        const email = `picker-${role}-${suffix}@example.invalid`,
          password = 'Picker-local-test-only!';
        const made = await query(
          'INSERT INTO admin_users(email,password_hash,role,is_active) VALUES (?,?,?,1)',
          [email, await bcrypt.hash(password, 4), role],
        );
        users.push(made.insertId);
        assert.equal((await agent.post('/api/admin/login').send({ email, password })).status, 200);
      }
      const csrf = (await admin.get('/api/ops/session')).body.csrfToken;
      const created = await admin
        .post('/api/ops/admin/editions')
        .set('X-CSRF-Token', csrf)
        .send({
          forum: 'india',
          edition_key: `picker-${suffix}`,
          name: 'Synthetic picker edition',
          starts_at: '2037-01-06T08:00:00+05:30',
          ends_at: '2037-01-06T22:00:00+05:30',
          timezone: 'Asia/Kolkata',
          venue: 'Synthetic',
        });
      assert.equal(created.status, 201, JSON.stringify(created.body));
      eventId = created.body.id;
      for (const forum of ['india', 'south']) {
        const product = await query(
          "INSERT INTO commerce_products(code,kind,forum,name,sale_price_paise) VALUES (?,'delegate_pass',?,'Synthetic picker pass',10000)",
          [`picker-${forum}-${suffix}`, forum],
        );
        products.push(product.insertId);
      }
      async function order(
        index,
        {
          type = 'paid',
          status = 'paid',
          year = 2037,
          forum = 'india',
          archived = false,
          noPass = false,
          orphan = false,
          mixed = false,
          company = `Picker ${suffix}`,
        } = {},
      ) {
        const total = type === 'complimentary' ? 0 : 11800;
        const made = await query(
          'INSERT INTO commerce_orders(public_id,product_id,subtotal_paise,total_paise,customer_name,company,email,phone,billing_address,status,consented_at,payment_method,complimentary_approval) VALUES (?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(),?,?)',
          [
            uuid(),
            products[forum === 'india' ? 0 : 1],
            total,
            total,
            `Billing ${suffix} ${index}`,
            company,
            `billing-${suffix}-${index}@example.invalid`,
            `9000${String(index).padStart(6, '0')}`,
            'Synthetic address',
            status,
            type === 'manual' ? 'neft' : type === 'complimentary' ? 'complimentary' : 'razorpay',
            type === 'complimentary' ? 'approved' : null,
          ],
        );
        const id = made.insertId;
        orders.push(id);
        const attendee = await query(
          'INSERT INTO order_attendees(order_id,attendee_number,full_name,email,phone) VALUES (?,1,?,?,?)',
          [id, `Guest ${suffix} ${index}`, `guest-${suffix}-${index}@example.invalid`, '9123456789'],
        );
        if (!noPass)
          await query(
            'INSERT INTO digital_passes(order_id,attendee_id,pass_number,qr_token_hash) VALUES (?,?,?,?)',
            [
              id,
              orphan ? null : attendee.insertId,
              `${forum === 'india' ? 'RJIF' : 'RJSF'}-${year}-PICKER-${suffix}-${index}`,
              sha256(passToken(`${forum === 'india' ? 'RJIF' : 'RJSF'}-${year}-PICKER-${suffix}-${index}`)),
            ],
          );
        if (mixed)
          await query(
            'INSERT INTO digital_passes(order_id,attendee_id,pass_number,qr_token_hash) VALUES (?,?,?,?)',
            [
              id,
              attendee.insertId,
              `RJIF-2036-MIX-${suffix}-${index}`,
              crypto.randomBytes(32).toString('hex'),
            ],
          );
        if (archived) await query('UPDATE commerce_orders SET archived_at=UTC_TIMESTAMP() WHERE id=?', [id]);
        return id;
      }
      const first = await order(1, { company: `100%_Jewels ${suffix}` });
      await query(
        'INSERT INTO order_attendees(order_id,attendee_number,full_name,email,phone) VALUES (?,2,?,?,?)',
        [first, `Second guest ${suffix}`, `second-${suffix}@example.invalid`, '9988776655'],
      );
      for (let n = 2; n <= 28; n++) await order(n);
      const manual = await order(29, { type: 'manual' }),
        free = await order(30, { type: 'complimentary' }),
        unpaid = await order(31, { status: 'payment_created' }),
        blocked = await order(32, { orphan: true });
      const hidden = [];
      hidden.push(
        await order(33, { year: 2036 }),
        await order(34, { forum: 'south' }),
        await order(35, { archived: true }),
        await order(36, { noPass: true }),
        await order(37, { mixed: true }),
      );
      const url = `/api/ops/admin/editions/${eventId}/import`,
        find = async (params = {}) => {
          const r = await admin.get(`${url}/candidates`).query({ q: suffix, ...params });
          assert.equal(r.status, 200, JSON.stringify(r.body));
          return r.body;
        };
      assert.equal((await request(app).get(`${url}/candidates`)).status, 401);
      assert.equal((await rm.get(`${url}/candidates`)).status, 403);
      assert.equal((await admin.get(`${url}/candidates`).query({ type: 'tampered' })).status, 422);
      assert.equal((await admin.get(`${url}/candidates`).query({ page: '1.5' })).status, 422);
      assert.equal((await admin.get('/api/ops/admin/editions/999999999/import/candidates')).status, 404);
      const initial = await find();
      assert.equal(initial.total, 31);
      assert.equal(initial.items.length, 25);
      const all = await find({ selection: 'all' });
      assert.equal(all.ids.length, 30);
      assert.ok(all.ids.includes(first));
      assert.ok(!all.ids.includes(blocked));
      for (const id of hidden) assert.ok(!all.ids.includes(id));
      const page2 = await find({ page: 2 });
      assert.equal(page2.items.length, 6);
      assert.equal(new Set([...initial.items, ...page2.items].map((r) => r.id)).size, 31);
      for (const q of [
        `100%_Jewels ${suffix}`,
        `Second guest ${suffix}`,
        `second-${suffix}@example.invalid`,
        `billing-${suffix}-1@example.invalid`,
        `RJIF-2037-PICKER-${suffix}-1`,
      ]) {
        const found = await find({ q });
        assert.ok(
          found.items.some((r) => r.id === first),
          q,
        );
      }
      const exact = await find({ q: `100%_Jewels ${suffix}` });
      assert.equal(exact.total, 1);
      assert.equal(exact.items[0].attendee_names.length, 2);
      assert.equal((await find({ type: 'manual' })).items[0].id, manual);
      assert.equal((await find({ type: 'complimentary' })).items[0].id, free);
      assert.equal((await find({ status: 'payment_created' })).items[0].id, unpaid);
      assert.equal((await find({ status: 'all' })).total, 32);
      assert.equal(
        (await sql('SELECT COUNT(*) n FROM ops_participants WHERE event_id=?', [eventId]))[0].n,
        0,
      );
      const imported = await admin
        .post(`${url}/confirm`)
        .set('X-CSRF-Token', csrf)
        .send({ source_order_ids: [first] });
      assert.equal(imported.status, 200, JSON.stringify(imported.body));
      assert.equal(imported.body.imported, 2);
      assert.equal((await find({ progress: 'imported' })).total, 1);
      assert.ok(!(await find({ selection: 'all' })).ids.includes(first));
      assert.equal((await find({ q: String(first), progress: 'all' })).items[0].needs_import, false);
      const again = await admin
        .post(`${url}/confirm`)
        .set('X-CSRF-Token', csrf)
        .send({ source_order_ids: [first] });
      assert.equal(again.status, 200);
      assert.equal(again.body.imported, 0);
      assert.equal(again.body.existing, 2);
      const [[attendee]] = await pool.execute(
        'SELECT id FROM order_attendees WHERE order_id=? ORDER BY attendee_number DESC LIMIT 1',
        [first],
      );
      await query(
        'INSERT INTO digital_passes(order_id,attendee_id,pass_number,qr_token_hash) VALUES (?,?,?,?)',
        [first, attendee.id, `RJIF-2037-NEW-${suffix}`, crypto.randomBytes(32).toString('hex')],
      );
      assert.equal((await find({ q: String(first) })).items[0].needs_import, true);

      const nameUrl = `/api/admin/registrations/${first}/delegate-names`;
      assert.equal((await rm.get(nameUrl)).status, 403);
      const names = (await admin.get(nameUrl)).body.attendees;
      assert.equal(names.length, 2);
      const edits = names.map((row, index) => ({
        id: row.id,
        original_name: row.full_name,
        full_name: `Corrected ${suffix} ${index + 1}`,
      }));
      const saveNames = (attendees, token = csrf) =>
        admin
          .put(nameUrl)
          .set('X-CSRF-Token', token)
          .send({ attendees, reason: 'Synthetic spelling correction', status: 'refunded' });
      assert.equal((await saveNames(edits, 'invalid')).status, 403);
      assert.equal((await saveNames([{ ...edits[0], full_name: '' }])).status, 422);
      assert.equal((await saveNames([{ ...edits[0], full_name: 'Wrong\nName' }])).status, 422);
      const [foreignGuest] = await query('SELECT id FROM order_attendees WHERE order_id=?', [manual]);
      assert.equal((await saveNames([edits[0], { ...edits[1], id: foreignGuest.id }])).status, 422);
      assert.equal((await admin.get(nameUrl)).body.attendees[0].full_name, names[0].full_name);
      const [beforeMoney] = await query('SELECT * FROM commerce_orders WHERE id=?', [first]);
      const beforeQr = await query(
        'SELECT id,pass_number,qr_token_hash,status FROM digital_passes WHERE order_id=? ORDER BY id',
        [first],
      );
      const saved = await saveNames(edits);
      assert.equal(saved.status, 200, JSON.stringify(saved.body));
      assert.equal(saved.body.updated, 2);
      assert.equal((await admin.get(nameUrl)).body.attendees[0].full_name, edits[0].full_name);
      assert.equal(
        (
          await sql('SELECT full_name FROM ops_participants WHERE event_id=? AND legacy_attendee_id=?', [
            eventId,
            names[0].id,
          ])
        )[0].full_name,
        edits[0].full_name,
      );
      const publicPass = await request(app).get(
        `/api/public/passes/${encodeURIComponent(passToken(beforeQr[0].pass_number))}`,
      );
      assert.equal(publicPass.status, 200, JSON.stringify(publicPass.body));
      assert.equal(publicPass.body.full_name, edits[0].full_name);
      assert.deepEqual((await query('SELECT * FROM commerce_orders WHERE id=?', [first]))[0], beforeMoney);
      assert.deepEqual(
        await query(
          'SELECT id,pass_number,qr_token_hash,status FROM digital_passes WHERE order_id=? ORDER BY id',
          [first],
        ),
        beforeQr,
      );
      assert.equal((await saveNames(edits)).status, 409);
      const [nameAudit] = await query(
        "SELECT metadata FROM admin_audit_log WHERE action='correct_delegate_names' AND entity_id=? AND admin_user_id=?",
        [String(first), users[0]],
      );
      assert.ok(nameAudit);
      // An unimported registration can also be corrected directly in Registrations.
      const manualUrl = `/api/admin/registrations/${manual}/delegate-names`;
      const manualGuest = (await admin.get(manualUrl)).body.attendees[0];
      assert.equal(
        (
          await admin
            .put(manualUrl)
            .set('X-CSRF-Token', csrf)
            .send({
              reason: 'Synthetic correction before import',
              attendees: [
                {
                  id: manualGuest.id,
                  original_name: manualGuest.full_name,
                  full_name: 'Corrected offline delegate',
                },
              ],
            })
        ).status,
        200,
      );

      // A matched set larger than the confirm endpoint's limit must never be silently truncated.
      const bulkCompany = `Bulk picker ${suffix}`;
      const bulkValues = [];
      for (let n = 0; n < 501; n++) bulkValues.push(uuid(), products[0], bulkCompany);
      await query(
        'INSERT INTO commerce_orders(public_id,product_id,company,subtotal_paise,total_paise,customer_name,email,phone,billing_address,status,consented_at) VALUES ' +
          Array(501)
            .fill(
              "(?,?,?,10000,11800,'Synthetic bulk','bulk@example.invalid','9000000000','Synthetic','paid',UTC_TIMESTAMP())",
            )
            .join(','),
        bulkValues,
      );
      const bulkOrders = await query('SELECT id FROM commerce_orders WHERE company=?', [bulkCompany]);
      orders.push(...bulkOrders.map((row) => row.id));
      await query(
        "INSERT INTO order_attendees(order_id,attendee_number,full_name,email,phone) SELECT id,1,'Synthetic bulk','bulk@example.invalid','9000000000' FROM commerce_orders WHERE company=?",
        [bulkCompany],
      );
      await query(
        "INSERT INTO digital_passes(order_id,attendee_id,pass_number,qr_token_hash) SELECT o.id,a.id,CONCAT('RJIF-2037-BULK-',o.id),SHA2(CONCAT('synthetic-',o.id),256) FROM commerce_orders o JOIN order_attendees a ON a.order_id=o.id WHERE o.company=?",
        [bulkCompany],
      );
      const tooMany = await admin.get(`${url}/candidates`).query({ q: bulkCompany, selection: 'all' });
      assert.equal(tooMany.status, 422);
      assert.match(tooMany.body.error, /500/);
      assert.equal((await find({ q: bulkCompany })).total, 501);
    } finally {
      if (eventId) {
        await sql('DELETE FROM ops_passes WHERE event_id=?', [eventId]);
        await sql('DELETE FROM ops_participants WHERE event_id=?', [eventId]);
        await sql('DELETE FROM ops_audit_log WHERE event_id=?', [eventId]);
        await sql('DELETE FROM ops_event_editions WHERE id=?', [eventId]);
      }
      for (const id of orders) {
        await query('DELETE FROM digital_passes WHERE order_id=?', [id]);
        await query('DELETE FROM commerce_orders WHERE id=?', [id]);
      }
      for (const id of products) await query('DELETE FROM commerce_products WHERE id=?', [id]);
      for (const id of users) {
        await query('DELETE FROM admin_audit_log WHERE admin_user_id=?', [id]);
        await query('DELETE FROM admin_users WHERE id=?', [id]);
      }
      config.eventOperationsEnabled = before;
      await operationsPool.end();
      await pool.end();
    }
  },
);

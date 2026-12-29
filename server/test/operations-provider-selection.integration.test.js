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
  'assigned provider selection uses canonical booth/company, preserves paid booking and rejects stale or duplicate allocations',
  { skip: process.env.RJIF_OPERATIONS_INTEGRATION !== '1' },
  async () => {
    assert.equal(config.env, 'test');
    assert.equal(config.db.database, 'rjif_operations_test');
    assert.equal(Number(config.db.port), 3313);
    const original = config.eventOperationsEnabled,
      suffix = uuid().slice(0, 8),
      events = [],
      booths = [`SEL-${suffix}`, `FREE-${suffix}`, `YEAR-${suffix}`],
      organisations = [];
    let userId, bookingId;
    try {
      config.eventOperationsEnabled = true;
      const password = 'Local-provider-selection-test!';
      const u = await query(
        "INSERT INTO admin_users(email,password_hash,role,is_active) VALUES (?,?,'administrator',1)",
        [`selection-${suffix}@example.invalid`, await bcrypt.hash(password, 4)],
      );
      userId = u.insertId;
      const app = createApp(),
        admin = request.agent(app);
      assert.equal(
        (
          await admin
            .post('/api/admin/login')
            .send({ email: `selection-${suffix}@example.invalid`, password })
        ).status,
        200,
      );
      const csrf = (await admin.get('/api/ops/session')).body.csrfToken;
      const post = (url, body) => admin.post(url).set('X-CSRF-Token', csrf).send(body);
      for (const [forum, year] of [
        ['india', 2041],
        ['south', 2041],
        ['india', 2042],
      ]) {
        const made = await post('/api/ops/admin/editions', {
          forum,
          edition_key: `selection-${year}-${suffix}`,
          name: 'Synthetic provider selection',
          venue: 'Synthetic test venue',
          timezone: 'Asia/Kolkata',
          starts_at: `${year}-01-06T09:00:00+05:30`,
          ends_at: `${year}-01-06T19:00:00+05:30`,
        });
        assert.equal(made.status, 201);
        events.push(made.body.id);
      }
      for (let n = 0; n < 3; n++)
        await query(
          'INSERT INTO service_booths(code,event_year,tier,allocation_name,status) VALUES (?,?,?,?,?)',
          [
            booths[n],
            n === 2 ? 2042 : 2041,
            'blue',
            n === 1 ? '' : `Canonical company ${n}`,
            n === 1 ? 'available' : 'booked',
          ],
        );
      const booking = await query(
        "INSERT INTO service_bookings(public_id,idempotency_key,request_hash,booth_code,event_year,company,full_name,email,phone,gstin,addons,subtotal_paise,tax_paise,total_paise,payment_method,status) VALUES (?,?,?,?,2041,'Canonical company 0','Synthetic contact','selection@example.invalid','9876543210','','[]',100,18,118,'bank_transfer','paid')",
        [uuid(), uuid(), '0'.repeat(64), booths[0]],
      );
      bookingId = booking.insertId;
      await query('UPDATE service_booths SET active_booking_id=? WHERE code=?', [bookingId, booths[0]]);
      const base = `/api/ops/admin/editions/${events[0]}`;
      const options = await admin.get(`${base}/provider-options`);
      assert.equal(options.status, 200);
      assert.deepEqual(options.body, [{ booth_code: booths[0], company_name: 'Canonical company 0' }]);
      assert.deepEqual((await admin.get(`/api/ops/admin/editions/${events[1]}/provider-options`)).body, []);
      assert.equal(
        (await admin.get(`/api/ops/admin/editions/${events[2]}/provider-options`)).body[0].booth_code,
        booths[2],
      );
      for (const code of [booths[1], booths[2], 'MISSING'])
        assert.equal((await post(`${base}/providers`, { source_booth_code: code, capacity: 2 })).status, 422);
      assert.equal(
        (
          await post(`/api/ops/admin/editions/${events[1]}/providers`, {
            source_booth_code: booths[0],
            capacity: 2,
          })
        ).status,
        422,
      );
      const payload = {
        source_booth_code: booths[0],
        company_name: 'Tampered company',
        booth_code: 'WRONG-BOOTH',
        legacy_booking_id: 999999,
        description: 'Admin supplied description',
        contact_person: 'Admin supplied contact',
        capacity: 3,
      };
      const results = await Promise.all([
        post(`${base}/providers`, payload),
        post(`${base}/providers`, payload),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
      for (const r of results) if (r.status === 201) organisations.push(r.body.organisation_id);
      const profiles = (await admin.get(`${base}/providers`)).body;
      assert.equal(profiles.length, 1);
      assert.equal(profiles[0].name, 'Canonical company 0');
      assert.equal(profiles[0].booth_code, booths[0]);
      assert.equal(profiles[0].capacity, 3);
      assert.equal(Number(profiles[0].legacy_booking_id), Number(bookingId));
      const details =
        typeof profiles[0].details === 'string' ? JSON.parse(profiles[0].details) : profiles[0].details;
      assert.equal(details.description, payload.description);
      assert.equal(details.contact_person, payload.contact_person);
      assert.deepEqual((await admin.get(`${base}/provider-options`)).body, []);
      assert.equal(
        (await query('SELECT status FROM service_bookings WHERE id=?', [bookingId]))[0].status,
        'paid',
      );
    } finally {
      for (const eventId of events) {
        for (const table of ['ops_booth_allocations', 'ops_provider_profiles', 'ops_audit_log'])
          await sql(`DELETE FROM ${table} WHERE event_id=?`, [eventId]);
        await sql('DELETE FROM ops_event_editions WHERE id=?', [eventId]);
      }
      for (const org of organisations) await sql('DELETE FROM ops_provider_organisations WHERE id=?', [org]);
      if (bookingId) {
        await query('UPDATE service_booths SET active_booking_id=NULL WHERE code=?', [booths[0]]);
        await query('DELETE FROM service_bookings WHERE id=?', [bookingId]);
      }
      for (const booth of booths) await query('DELETE FROM service_booths WHERE code=?', [booth]);
      if (userId) await query('DELETE FROM admin_users WHERE id=?', [userId]);
      config.eventOperationsEnabled = original;
      await operationsPool.end();
      await pool.end();
    }
  },
);

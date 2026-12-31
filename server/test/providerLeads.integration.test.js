import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import readExcelFile from 'read-excel-file/node';
import { config } from '../src/config.js';
import { pool, query } from '../src/db.js';
import { createApp } from '../src/app.js';
import { passToken, sha256 } from '../src/passService.js';
test(
  'provider accounts, consent scans, isolation, notes, export and revocation end to end',
  { skip: process.env.RJIF_PROVIDER_INTEGRATION !== '1' },
  async () => {
    assert.equal(config.db.database, 'rjif_provider_test');
    assert.notEqual(config.env, 'production');
    const suffix = crypto.randomBytes(5).toString('hex'),
      password = 'Provider-test-password-2027';
    const ids = {};
    const app = createApp(),
      admin = request.agent(app),
      a = request.agent(app),
      b = request.agent(app),
      publicClient = request(app);
    try {
      const result = await query(
        "INSERT INTO admin_users (email,password_hash,role,is_active) VALUES (?,?,'administrator',1)",
        [`admin-${suffix}@example.invalid`, await bcrypt.hash(password, 4)],
      );
      ids.admin = result.insertId;
      const login = await admin
        .post('/api/admin/login')
        .send({ email: `admin-${suffix}@example.invalid`, password });
      assert.equal(login.status, 200);
      const csrf = login.body.csrfToken;
      const account = (email, code) =>
        admin
          .post('/api/admin/service-provider/accounts')
          .set('X-CSRF-Token', csrf)
          .send({ email, password, booth_code: code });
      assert.equal((await account(`a-${suffix}@example.invalid`, 'BR-1')).status, 201);
      assert.equal((await account(`b-${suffix}@example.invalid`, 'BR-2')).status, 201);
      const accounts = (await admin.get('/api/admin/service-provider/accounts')).body;
      ids.accounts = accounts.filter((r) => r.email.includes(suffix)).map((r) => r.id);
      assert.equal((await publicClient.get('/api/provider/leads')).status, 401);
      await a.post('/api/provider/login').send({ email: `a-${suffix}@example.invalid`, password });
      await b.post('/api/provider/login').send({ email: `b-${suffix}@example.invalid`, password });
      const ac = (await a.get('/api/provider/session')).body.csrfToken,
        bc = (await b.get('/api/provider/session')).body.csrfToken;
      assert.equal((await a.get('/api/admin/registrations')).status, 401);
      const product = await query(
        "INSERT INTO commerce_products (code,kind,forum,name,sale_price_paise) VALUES (?,'delegate_pass','india','Test pass',100)",
        [`provider-${suffix}`],
      );
      ids.product = product.insertId;
      const order = await query(
        "INSERT INTO commerce_orders (public_id,product_id,subtotal_paise,total_paise,customer_name,company,email,phone,billing_address,status,consented_at) VALUES (?,?,100,100,'Billing','Retailer','billing@example.invalid','111','City','paid',NOW())",
        [crypto.randomUUID(), ids.product],
      );
      ids.order = order.insertId;
      const attendee = await query(
        "INSERT INTO order_attendees (order_id,attendee_number,full_name,email,phone) VALUES (?,1,'Visitor','visitor@example.invalid','00910000000000')",
        [ids.order],
      );
      const number = `RJIF-2027-${suffix.toUpperCase()}`,
        token = passToken(number);
      const pass = await query(
        'INSERT INTO digital_passes (order_id,attendee_id,pass_number,qr_token_hash) VALUES (?,?,?,?)',
        [ids.order, attendee.insertId, number, sha256(token)],
      );
      ids.pass = pass.insertId;
      const scan = (agent, csrf, consent = true) =>
        agent
          .post('/api/provider/scan')
          .set('X-CSRF-Token', csrf)
          .send({
            value: `https://retailjewellerindiaforum.com/delegate-pass/?token=${encodeURIComponent(token)}`,
            consent,
            request_id: crypto.randomUUID(),
          });
      assert.equal((await a.post('/api/provider/scan').send({ value: token, consent: true })).status, 403);
      assert.equal((await scan(a, ac, false)).status, 422);
      const capture = await scan(a, ac);
      assert.equal(capture.status, 200);
      assert.equal(capture.body.email, 'visitor@example.invalid');
      assert.equal((await scan(a, ac)).body.id, capture.body.id);
      const manualScan = (id, consent = true) =>
        a
          .post('/api/provider/scan')
          .set('X-CSRF-Token', ac)
          .send({ pass_number: id, consent, request_id: crypto.randomUUID() });
      assert.equal((await manualScan(number.toLowerCase())).body.id, capture.body.id);
      assert.equal((await manualScan(number, false)).status, 422);
      assert.equal((await manualScan('RJIF-2027-UNKNOWN')).status, 422);
      assert.equal((await manualScan('RJIF-2027-0000000000')).status, 422);

      assert.equal((await a.get('/api/provider/leads')).body.length, 1);
      assert.equal((await b.get('/api/provider/leads')).body.length, 0);
      assert.equal(
        (
          await b
            .put(`/api/provider/leads/${capture.body.id}`)
            .set('X-CSRF-Token', bc)
            .send({ notes: 'forbidden' })
        ).status,
        404,
      );
      assert.equal(
        (
          await a
            .put(`/api/provider/leads/${capture.body.id}`)
            .set('X-CSRF-Token', ac)
            .send({ notes: 'Follow up' })
        ).status,
        200,
      );
      const file = await a
        .get('/api/provider/leads.xlsx')
        .buffer(true)
        .parse((res, cb) => {
          const chunks = [];
          res.on('data', (x) => chunks.push(x));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        });
      assert.equal(file.status, 200);
      const workbook = await readExcelFile(file.body);
      assert.equal(workbook[0].data[1][3], '00910000000000');
      assert.equal(workbook[0].data[1][4], 'Follow up');
      assert.equal((await scan(b, bc)).status, 200);
      const overview = (await admin.get('/api/admin/service-provider/accounts')).body;
      assert.equal(Number(overview.find((r) => r.email === `a-${suffix}@example.invalid`).lead_count), 1);
      const adminLeads = await admin.get(`/api/admin/service-provider/accounts/${ids.accounts[0]}/leads`);
      assert.equal(adminLeads.status, 200);
      assert.equal(adminLeads.body[0].notes, 'Follow up');
      assert.equal(
        (await a.get(`/api/admin/service-provider/accounts/${ids.accounts[1]}/leads`)).status,
        401,
      );
      const adminExport = await admin.get(
        `/api/admin/service-provider/accounts/${ids.accounts[0]}/leads.xlsx`,
      );
      assert.equal(adminExport.status, 200);

      // Two browsers using the same account remain logged in and share meetings without a concurrency limit.
      const device2 = request.agent(app);
      assert.equal(
        (await device2.post('/api/provider/login').send({ email: `a-${suffix}@example.invalid`, password }))
          .status,
        200,
      );
      const dcsrf = (await device2.get('/api/provider/session')).body.csrfToken;
      assert.equal((await a.get('/api/provider/session')).status, 200);
      const originalMeetings = (await a.get('/api/provider/meetings')).body;
      const open = originalMeetings.find((m) => !m.ended_at);
      if (open)
        assert.equal(
          (
            await a
              .post(`/api/provider/meetings/${open.id}/end`)
              .set('X-CSRF-Token', ac)
              .send({ request_id: crypto.randomUUID() })
          ).status,
          200,
        );
      const extraPasses = [];
      for (let n = 2; n <= 4; n++) {
        const newNumber = `RJIF-2027-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
        const at = await query(
          'INSERT INTO order_attendees (order_id,attendee_number,full_name,email,phone) VALUES (?,?,?,?,?)',
          [ids.order, n, `Retailer ${n}`, 'retailer@example.invalid', '111'],
        );
        await query(
          'INSERT INTO digital_passes (order_id,attendee_id,pass_number,qr_token_hash) VALUES (?,?,?,?)',
          [ids.order, at.insertId, newNumber, sha256(passToken(newNumber))],
        );
        extraPasses.push(newNumber);
      }
      const scanDevice = (agent, csrf, pass_number, request_id = crypto.randomUUID()) =>
        agent
          .post('/api/provider/scan')
          .set('X-CSRF-Token', csrf)
          .send({ pass_number, consent: true, request_id });
      const concurrent = await Promise.all(
        extraPasses.map((pass_number, index) =>
          scanDevice(index % 2 ? device2 : a, index % 2 ? dcsrf : ac, pass_number),
        ),
      );
      assert.deepEqual(concurrent.map((r) => r.status).sort(), [200, 200, 200]);
      const shared = (await device2.get('/api/provider/meetings')).body.filter((m) => !m.ended_at);
      assert.equal(shared.length, 3);
      assert.equal((await a.get('/api/provider/meetings')).body.filter((m) => !m.ended_at).length, 3);
      const first = concurrent.find((r) => r.status === 200);
      const firstPass = extraPasses[concurrent.indexOf(first)];
      const activeFeedback = await a
        .put(`/api/provider/meetings/${first.body.meeting.id}/feedback`)
        .set('X-CSRF-Token', ac)
        .send({ feedback: 'Too soon', rating: 4 });
      assert.equal(activeFeedback.status, 409);
      const key = crypto.randomUUID();
      const ending = await scanDevice(device2, dcsrf, firstPass, key);
      assert.equal(ending.body.meetingAction, 'ended');
      assert.ok(ending.body.meeting.ended_at);
      const retry = await scanDevice(device2, dcsrf, firstPass, key);
      assert.equal(retry.body.meeting.id, ending.body.meeting.id);
      assert.equal(retry.body.meetingAction, 'ended');
      assert.equal((await a.get('/api/provider/meetings')).body.filter((m) => !m.ended_at).length, 2);
      assert.equal(
        (
          await b
            .post(`/api/provider/meetings/${ending.body.meeting.id}/end`)
            .set('X-CSRF-Token', bc)
            .send({ request_id: crypto.randomUUID() })
        ).status,
        404,
      );
      assert.equal(
        (
          await b
            .put(`/api/provider/meetings/${ending.body.meeting.id}/feedback`)
            .set('X-CSRF-Token', bc)
            .send({ feedback: 'Not mine', rating: 4 })
        ).status,
        404,
      );
      assert.equal(
        (
          await a
            .put(`/api/provider/meetings/${ending.body.meeting.id}/feedback`)
            .set('X-CSRF-Token', ac)
            .send({ feedback: 'Interested in CRM; follow up next week.', rating: 5 })
        ).status,
        200,
      );
      assert.equal(
        (
          await a
            .put(`/api/provider/meetings/${ending.body.meeting.id}/notes`)
            .set('X-CSRF-Token', ac)
            .send({ notes: 'Interested in CRM; follow up next week.' })
        ).status,
        200,
      );
      assert.equal(
        (
          await b
            .put(`/api/provider/meetings/${ending.body.meeting.id}/notes`)
            .set('X-CSRF-Token', (await b.get('/api/provider/session')).body.csrfToken)
            .send({ notes: 'Not my meeting' })
        ).status,
        404,
      );
      for (const rating of [null, 0, 6, 2.5, '5']) {
        assert.equal(
          (
            await a
              .put(`/api/provider/meetings/${ending.body.meeting.id}/feedback`)
              .set('X-CSRF-Token', ac)
              .send({ feedback: 'Invalid rating', rating })
          ).status,
          422,
        );
      }
      const retryStartKey = crypto.randomUUID();
      const revisited = await scanDevice(a, ac, firstPass, retryStartKey);
      assert.equal(revisited.body.meetingAction, 'started');
      assert.notEqual(revisited.body.meeting.id, ending.body.meeting.id);
      assert.equal((await scanDevice(a, ac, firstPass, retryStartKey)).body.meetingAction, 'started');
      assert.equal((await a.get('/api/provider/meetings')).body.filter((m) => !m.ended_at).length, 3);
      const endButton = await device2
        .post(`/api/provider/meetings/${revisited.body.meeting.id}/end`)
        .set('X-CSRF-Token', dcsrf)
        .send({ request_id: crypto.randomUUID() });
      assert.equal(endButton.body.meetingAction, 'ended');
      assert.equal(
        (
          await device2
            .post(`/api/provider/meetings/${revisited.body.meeting.id}/end`)
            .set('X-CSRF-Token', dcsrf)
            .send({ request_id: crypto.randomUUID() })
        ).body.meeting.ended_at,
        endButton.body.meeting.ended_at,
      );
      const adminMeetings = await admin.get(
        `/api/admin/service-provider/accounts/${ids.accounts[0]}/meetings`,
      );
      assert.equal(adminMeetings.status, 200);
      assert.equal(
        adminMeetings.body.find((m) => m.id === ending.body.meeting.id).feedback,
        'Interested in CRM; follow up next week.',
      );
      assert.ok(adminMeetings.body.find((m) => m.id === ending.body.meeting.id).duration_seconds >= 0);
      assert.equal(adminMeetings.body.find((m) => m.id === ending.body.meeting.id).rating, 5);
      assert.equal(
        (await admin.get(`/api/admin/service-provider/accounts/${ids.accounts[0]}/meetings.xlsx`)).status,
        200,
      );
      assert.equal((await a.get('/api/provider/meetings.xlsx')).status, 200);

      const visitsBefore = (await a.get('/api/provider/meetings')).body.length;
      const once = () =>
        a
          .post('/api/provider/scan')
          .set('X-CSRF-Token', ac)
          .send({
            pass_number: firstPass,
            consent: true,
            capture_only: true,
            request_id: crypto.randomUUID(),
          });
      const oneScan = await once(),
        reScan = await once();
      assert.equal(oneScan.status, 200);
      assert.equal(reScan.status, 200);
      assert.equal(oneScan.body.meeting.id, reScan.body.meeting.id);
      assert.ok(oneScan.body.meeting.ended_at);
      assert.equal((await a.get('/api/provider/meetings')).body.length, visitsBefore);
      // Reassigning the same booth cannot expose a former company's leads.
      await query("UPDATE service_booths SET allocation_name='New fixture company' WHERE code='BR-1'");
      const thirdEmail = `c-${suffix}@example.invalid`;
      assert.equal((await account(thirdEmail, 'BR-1')).status, 201);
      const [third] = await query('SELECT id FROM provider_accounts WHERE email=?', [thirdEmail]);
      ids.accounts.push(third.id);
      const c = request.agent(app);
      await c.post('/api/provider/login').send({ email: thirdEmail, password });
      assert.equal((await c.get('/api/provider/leads')).body.length, 0);
      assert.equal((await scan(a, ac)).status, 403);
      await query("UPDATE service_booths SET allocation_name='Inverness' WHERE code='BR-1'");

      await query("UPDATE digital_passes SET status='cancelled' WHERE id=?", [ids.pass]);
      assert.equal((await scan(a, ac)).status, 422);
      assert.equal((await manualScan(number)).status, 422);
      const [unchanged] = await query('SELECT checked_in_at FROM digital_passes WHERE id=?', [ids.pass]);
      assert.equal(unchanged.checked_in_at, null);
      const [events] = await query('SELECT COUNT(*) AS n FROM pass_checkin_events WHERE pass_id=?', [
        ids.pass,
      ]);
      assert.equal(Number(events.n), 0);
      const newPassword = 'New-provider-password-2027';
      const changePassword = (body) => c.post('/api/provider/password').set('X-CSRF-Token', cc).send(body);
      const cc = (await c.get('/api/provider/session')).body.csrfToken;
      assert.equal(
        (
          await changePassword({
            current_password: 'wrong',
            new_password: newPassword,
            confirm_password: newPassword,
          })
        ).status,
        422,
      );
      assert.equal(
        (
          await changePassword({
            current_password: password,
            new_password: newPassword,
            confirm_password: 'different',
          })
        ).status,
        422,
      );
      assert.equal((await c.post('/api/provider/password').send({})).status, 403);
      assert.equal(
        (
          await changePassword({
            current_password: password,
            new_password: newPassword,
            confirm_password: newPassword,
          })
        ).status,
        200,
      );
      assert.equal((await c.get('/api/provider/session')).status, 401);
      assert.equal((await c.post('/api/provider/login').send({ email: thirdEmail, password })).status, 401);
      assert.equal(
        (await c.post('/api/provider/login').send({ email: thirdEmail, password: newPassword })).status,
        200,
      );

      const editedEmail = `edited-${suffix}@example.invalid`;
      assert.equal(
        (
          await admin
            .put(`/api/admin/service-provider/accounts/${ids.accounts[2]}/details`)
            .set('X-CSRF-Token', csrf)
            .send({ email: editedEmail, company_name: 'New fixture company' })
        ).status,
        200,
      );
      assert.equal((await c.get('/api/provider/session')).status, 401);
      assert.equal(
        (await c.post('/api/provider/login').send({ email: editedEmail, password: newPassword })).status,
        200,
      );
      assert.equal(
        (
          await admin
            .put(`/api/admin/service-provider/accounts/${ids.accounts[2]}/details`)
            .set('X-CSRF-Token', csrf)
            .send({ email: `a-${suffix}@example.invalid`, company_name: 'New fixture company' })
        ).status,
        409,
      );
      assert.equal(
        (
          await admin
            .put(`/api/admin/service-provider/accounts/${ids.accounts[1]}/details`)
            .set('X-CSRF-Token', csrf)
            .send({ email: `b-${suffix}@example.invalid`, company_name: 'Renamed IRYS fixture' })
        ).status,
        200,
      );
      const [renamedBooth] = await query("SELECT allocation_name FROM service_booths WHERE code='BR-2'");
      assert.equal(renamedBooth.allocation_name, 'Renamed IRYS fixture');
      const afterRename = (await admin.get('/api/admin/service-provider/accounts')).body;
      assert.equal(Number(afterRename.find((r) => r.id === ids.accounts[1]).lead_count), 1);
      assert.equal(
        (await admin.get(`/api/admin/service-provider/accounts/${ids.accounts[1]}/leads`)).body[0].email,
        'visitor@example.invalid',
      );
      await admin
        .put(`/api/admin/service-provider/accounts/${ids.accounts[0]}`)
        .set('X-CSRF-Token', csrf)
        .send({ is_active: false });
      assert.equal((await a.get('/api/provider/leads')).status, 401);
      await admin
        .put(`/api/admin/service-provider/accounts/${ids.accounts[1]}`)
        .set('X-CSRF-Token', csrf)
        .send({ password: 'Changed-provider-password' });
      assert.equal((await b.get('/api/provider/leads')).status, 401);
    } finally {
      await query("UPDATE service_booths SET allocation_name='Inverness' WHERE code='BR-1'");
      if (ids.order) {
        await query(
          'DELETE r FROM provider_meeting_requests r JOIN provider_meetings m ON m.id=r.meeting_id JOIN provider_leads l ON l.id=m.lead_id JOIN digital_passes p ON p.id=l.pass_id WHERE p.order_id=?',
          [ids.order],
        );
        await query(
          'DELETE m FROM provider_meetings m JOIN provider_leads l ON l.id=m.lead_id JOIN digital_passes p ON p.id=l.pass_id WHERE p.order_id=?',
          [ids.order],
        );
        await query(
          'DELETE l FROM provider_leads l JOIN digital_passes p ON p.id=l.pass_id WHERE p.order_id=?',
          [ids.order],
        );
        await query('DELETE FROM digital_passes WHERE order_id=?', [ids.order]);
      }
      if (ids.accounts?.length)
        for (const id of ids.accounts) await query('DELETE FROM provider_accounts WHERE id=?', [id]);
      if (ids.pass) await query('DELETE FROM digital_passes WHERE id=?', [ids.pass]);
      if (ids.order) await query('DELETE FROM order_attendees WHERE order_id=?', [ids.order]);
      if (ids.order) await query('DELETE FROM commerce_orders WHERE id=?', [ids.order]);
      if (ids.product) await query('DELETE FROM commerce_products WHERE id=?', [ids.product]);
      if (ids.admin) {
        await query('DELETE FROM admin_audit_log WHERE admin_user_id=?', [ids.admin]);
        await query('DELETE FROM admin_users WHERE id=?', [ids.admin]);
      }
      await pool.end();
    }
  },
);

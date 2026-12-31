import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { pool, query } from '../src/db.js';
import { operationsPool, operationsQuery as sql } from '../src/operations/db.js';
import { issueIndividualPass } from '../src/operations/passes.js';
import { deliverNotification } from '../src/operations/notifications.js';
import { providerLoginEmail, delegateScanEmail } from '../src/operations/eventEmailTemplates.js';
const uuid = () => crypto.randomUUID();
test('approved email copies match single-scan flow and never include a password', () => {
  const event = { forum: 'india', starts_at: '2027-01-07T04:00:00Z', timezone: 'Asia/Kolkata' };
  const provider = providerLoginEmail({
    event,
    company: 'Example Company',
    email: 'operator@example.invalid',
    setupUrl: 'https://example.invalid/activate-account/#token=synthetic',
    origin: 'https://retailjewellerindiaforum.com',
  });
  assert.equal(provider.subject, 'RJIF 2027: Your service provider login details');
  assert.match(provider.text, /Dear Example Company Team/);
  assert.match(provider.text, /24 hours/);
  assert.match(provider.text, /used only once/);
  assert.match(provider.text, /rjsales@retailjewellerindia.com/);
  assert.doesNotMatch(provider.text, /Start Meeting|End Meeting|rating|Initial password/);
  const delegate = delegateScanEmail({ event, name: 'Asha' });
  assert.match(delegate.text, /Dear Asha/);
  assert.match(delegate.text, /When you would like to share your details/);
  assert.match(delegate.text, /shareena.khan@theretailjeweller.com/);
  assert.match(delegate.text, /One quick scan per service provider/);
});
test(
  'delegate bulk email scopes eligible registrations, deduplicates emails, guards preview and queues approved provider welcomes once',
  { skip: process.env.RJIF_OPERATIONS_INTEGRATION !== '1' },
  async () => {
    assert.equal(config.env, 'test');
    assert.equal(config.db.database, 'rjif_operations_test');
    assert.equal(Number(config.db.port), 3313);
    const suffix = uuid().slice(0, 8),
      users = [],
      events = [],
      products = [],
      orders = [],
      organisations = [],
      accounts = [];
    const previousFlag = config.eventOperationsEnabled,
      previousSMTP = { ...config.smtp };
    const app = createApp(),
      admin = request.agent(app),
      rm = request.agent(app);
    try {
      config.eventOperationsEnabled = true;
      for (const [role, agent] of [
        ['administrator', admin],
        ['relationship_manager', rm],
      ]) {
        const email = `mail-${role}-${suffix}@example.invalid`,
          password = 'Synthetic-mail-test-only!';
        const made = await query(
          'INSERT INTO admin_users(email,password_hash,role,is_active) VALUES (?,?,?,1)',
          [email, await bcrypt.hash(password, 4), role],
        );
        users.push(made.insertId);
        assert.equal((await agent.post('/api/admin/login').send({ email, password })).status, 200);
      }
      const csrf = (await admin.get('/api/ops/session')).body.csrfToken;
      const post = (url, body) => admin.post(url).set('X-CSRF-Token', csrf).send(body);
      for (const [forum, year] of [
        ['india', 2071],
        ['south', 2071],
        ['india', 2072],
      ]) {
        const made = await post('/api/ops/admin/editions', {
          forum,
          edition_key: `mail-${year}-${suffix}`,
          name: `Synthetic ${forum} ${year}`,
          starts_at: `${year}-01-07T09:00:00Z`,
          ends_at: `${year}-01-07T21:00:00Z`,
          timezone: 'UTC',
          venue: 'Synthetic',
        });
        assert.equal(made.status, 201, JSON.stringify(made.body));
        events.push(made.body.id);
        const p = await query(
          "INSERT INTO commerce_products(code,kind,forum,name,sale_price_paise) VALUES (?,'delegate_pass',?,'Synthetic email pass',10000)",
          [`mail-${forum}-${year}-${suffix}`, forum],
        );
        products.push(p.insertId);
      }
      const eventId = events[0],
        base = `/api/ops/admin/editions/${eventId}`,
        shared = `shared-${suffix}@example.invalid`;
      async function registration({
        index = 0,
        status = 'paid',
        approval = null,
        address = shared,
        attendees = 1,
        cancelled = false,
        archived = false,
      } = {}) {
        const total = approval === null ? 10000 : 0;
        const order = await query(
          "INSERT INTO commerce_orders(public_id,product_id,subtotal_paise,total_paise,customer_name,company,email,phone,billing_address,status,complimentary_approval,consented_at,archived_at) VALUES (?,?,?,?,?,'Synthetic company',?,'9000000000','Synthetic address',?,?,NOW(),?)",
          [
            uuid(),
            products[index],
            total,
            total,
            'Billing person',
            address,
            status,
            approval,
            archived ? new Date() : null,
          ],
        );
        orders.push(order.insertId);
        for (let n = 0; n < attendees; n++) {
          const a = await query(
            'INSERT INTO order_attendees(order_id,attendee_number,full_name,email,phone) VALUES (?,?,?,?,?)',
            [order.insertId, n + 1, `Delegate ${orders.length}-${n}`, address, '9000000000'],
          );
          const pass = `${index === 1 ? 'RJSF' : 'RJIF'}-${index === 2 ? 2072 : 2071}-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
          await query(
            'INSERT INTO digital_passes(order_id,attendee_id,pass_number,qr_token_hash,status) VALUES (?,?,?,?,?)',
            [
              order.insertId,
              a.insertId,
              pass,
              crypto.randomBytes(32).toString('hex'),
              cancelled ? 'cancelled' : 'active',
            ],
          );
        }
        return order.insertId;
      }
      await registration({ attendees: 2 });
      await registration({ approval: 'approved' });
      await registration({ status: 'payment_created', address: `unpaid-${suffix}@example.invalid` });
      await registration({
        status: 'pending',
        approval: 'pending',
        address: `pending-${suffix}@example.invalid`,
      });
      await registration({ cancelled: true, address: `cancelled-${suffix}@example.invalid` });
      await registration({ archived: true, address: `archived-${suffix}@example.invalid` });
      await registration({ index: 1, address: `south-${suffix}@example.invalid` });
      await registration({ index: 2, address: `future-${suffix}@example.invalid` });
      const manual = await sql(
        "INSERT INTO ops_participants(public_id,event_id,full_name,email,approval_status) VALUES (?,?,'Manual Delegate',?,'approved')",
        [uuid(), eventId, `manual-${suffix}@example.invalid`],
      );
      const pass = await issueIndividualPass(eventId, manual.insertId, {
        id: users[0],
        role: 'administrator',
      });
      assert.ok(pass.id);
      let preview = await admin.get(`${base}/delegate-email`);
      assert.equal(preview.status, 200, JSON.stringify(preview.body));
      assert.equal(preview.body.eligible_delegates, 4);
      assert.equal(preview.body.unique_emails, 2);
      assert.equal(preview.body.remaining, 2);
      assert.equal((await request(app).get(`${base}/delegate-email`)).status, 401);
      assert.equal((await rm.get(`${base}/delegate-email`)).status, 403);
      config.smtp.host = '';
      assert.equal((await post(`${base}/delegate-email`, { digest: preview.body.digest })).status, 422);
      config.smtp.host = 'smtp.example.invalid';
      config.smtp.from = 'organiser@example.invalid';
      await registration({ address: `late-${suffix}@example.invalid` });
      assert.equal((await post(`${base}/delegate-email`, { digest: preview.body.digest })).status, 409);
      preview = await admin.get(`${base}/delegate-email`);
      assert.equal(preview.body.remaining, 3);
      assert.equal(preview.body.email_ready, true);
      const sent = await Promise.all([
        post(`${base}/delegate-email`, { digest: preview.body.digest }),
        post(`${base}/delegate-email`, { digest: preview.body.digest }),
      ]);
      assert.deepEqual(sent.map((r) => r.status).sort(), [201, 409]);
      let jobs = await sql("SELECT * FROM ops_notification_jobs WHERE event_id=? AND kind='announcement'", [
        eventId,
      ]);
      assert.equal(jobs.length, 3);
      assert.equal(new Set(jobs.map((j) => j.recipient)).size, 3);
      const messages = [];
      await deliverNotification(
        jobs.find((j) => j.recipient === shared),
        {
          sendEmail: async (m) => {
            messages.push(m);
            return { sent: true };
          },
        },
      );
      assert.equal(messages.length, 1);
      assert.equal(messages[0].to, shared);
      assert.match(messages[0].text, /Delegate 1-0, Delegate 1-1, Delegate 2-0/);
      assert.match(messages[0].subject, /RJIF 2071/);
      await sql("UPDATE ops_passes SET status='revoked' WHERE id=?", [pass.id]);
      await assert.rejects(
        deliverNotification(
          jobs.find((j) => j.recipient.startsWith('manual-')),
          {
            sendEmail: async () => {
              throw Error('Must not send');
            },
          },
        ),
        (e) => e.deliveryCode === 'delegate_no_longer_eligible',
      );
      const after = await admin.get(`${base}/delegate-email`);
      assert.equal(after.body.remaining, 0);
      const account = await query(
        "INSERT INTO provider_accounts(email,password_hash,company_name,company_key,booth_code,event_year,is_active) VALUES (?,?,?,?,'BR-1',2071,1)",
        [
          `provider-mail-${suffix}@example.invalid`,
          await bcrypt.hash('Synthetic-provider-test!', 4),
          'Mail Company',
          uuid(),
        ],
      );
      accounts.push(account.insertId);
      const org = await sql('INSERT INTO ops_provider_organisations(public_id,name) VALUES (?,?)', [
        uuid(),
        'Mail Company',
      ]);
      organisations.push(org.insertId);
      await sql(
        "INSERT INTO ops_provider_profiles(event_id,organisation_id,details,approval_status) VALUES (?,?,?,'pending')",
        [eventId, org.insertId, JSON.stringify({ company_name: 'Mail Company' })],
      );
      const allocation = await sql(
        'INSERT INTO ops_booth_allocations(event_id,organisation_id,booth_code) VALUES (?,?,?)',
        [eventId, org.insertId, `MAIL-${suffix}`],
      );
      const assigned = await post(`${base}/operators`, {
        account_id: account.insertId,
        allocation_id: allocation.insertId,
        capacity: null,
      });
      assert.equal(assigned.status, 201, JSON.stringify(assigned.body));
      assert.equal(assigned.body.email_queued, false);
      assert.equal(
        (
          await sql(
            "SELECT COUNT(*) AS n FROM ops_notification_jobs WHERE event_id=? AND kind='account_access'",
            [eventId],
          )
        )[0].n,
        0,
      );
      for (let n = 0; n < 2; n++)
        assert.equal(
          (
            await admin
              .put(`${base}/providers/${org.insertId}`)
              .set('X-CSRF-Token', csrf)
              .send({ company_name: 'Mail Company', approval_status: 'approved' })
          ).status,
          200,
        );
      const providerJobs = await sql(
        "SELECT * FROM ops_notification_jobs WHERE event_id=? AND kind='account_access'",
        [eventId],
      );
      assert.equal(providerJobs.length, 1);
      await deliverNotification(providerJobs[0], {
        sendEmail: async (m) => {
          messages.push(m);
          return { sent: true };
        },
      });
      const welcome = messages.at(-1);
      assert.match(welcome.text, /Dear Mail Company Team/);
      assert.match(welcome.text, /activate-account\/#token=/);
      assert.match(welcome.text, /24 hours/);
      assert.doesNotMatch(welcome.text, /Synthetic-provider-test/);
      assert.equal((await admin.get(`${base}/provider-login-email-preview`)).status, 200);
    } finally {
      for (const event of events) {
        await sql(
          'DELETE a FROM ops_notification_attempts a JOIN ops_notification_jobs j ON j.id=a.job_id WHERE j.event_id=?',
          [event],
        );
        for (const table of [
          'ops_notification_jobs',
          'ops_account_grants',
          'ops_request_results',
          'ops_passes',
          'ops_participants',
          'ops_operator_memberships',
          'ops_booth_allocations',
          'ops_provider_profiles',
          'ops_audit_log',
          'ops_event_days',
        ])
          await sql(`DELETE FROM ${table} WHERE event_id=?`, [event]);
        await sql('DELETE FROM ops_event_editions WHERE id=?', [event]);
      }
      for (const id of organisations) await sql('DELETE FROM ops_provider_organisations WHERE id=?', [id]);
      for (const id of accounts) await query('DELETE FROM provider_accounts WHERE id=?', [id]);
      for (const id of orders) {
        await query('DELETE FROM digital_passes WHERE order_id=?', [id]);
        await query('DELETE FROM order_attendees WHERE order_id=?', [id]);
        await query('DELETE FROM commerce_orders WHERE id=?', [id]);
      }
      for (const id of products) await query('DELETE FROM commerce_products WHERE id=?', [id]);
      for (const id of users) await query('DELETE FROM admin_users WHERE id=?', [id]);
      config.eventOperationsEnabled = previousFlag;
      Object.assign(config.smtp, previousSMTP);
      await operationsPool.end();
      await pool.end();
    }
  },
);

import sharp from 'sharp';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { config } from '../src/config.js';
import { createApp } from '../src/app.js';
import { pool, query } from '../src/db.js';
import { operationsPool, operationsQuery as sql } from '../src/operations/db.js';
import { deliverNotification, processOperationsNotificationOnce } from '../src/operations/notifications.js';
const uuid = () => crypto.randomUUID();
test(
  'admin/provider HTTP onboarding, approval, private assets, photo passes, reports and single-use account activation work together',
  { skip: process.env.RJIF_OPERATIONS_INTEGRATION !== '1' },
  async () => {
    assert.equal(config.env, 'test');
    assert.equal(config.db.database, 'rjif_operations_test');
    assert.equal(Number(config.db.port), 3313);
    const suffix = uuid().slice(0, 8),
      app = createApp(),
      admin = request.agent(app),
      provider = request.agent(app),
      rm = request.agent(app),
      users = [],
      accounts = [],
      files = [];
    const oldFlag = config.eventOperationsEnabled;
    let eventId, organisationId;
    try {
      config.eventOperationsEnabled = true;
      const email = `admin-http-${suffix}@example.invalid`,
        password = 'Operations-local-test-password!';
      const made = await query(
        "INSERT INTO admin_users(email,password_hash,role,is_active) VALUES (?,?,'administrator',1)",
        [email, await bcrypt.hash(password, 4)],
      );
      users.push(made.insertId);
      assert.equal((await admin.post('/api/admin/login').send({ email, password })).status, 200);
      const csrf = (await admin.get('/api/ops/session')).body.csrfToken;
      const post = (url, body) => admin.post(url).set('X-CSRF-Token', csrf).send(body),
        put = (url, body) => admin.put(url).set('X-CSRF-Token', csrf).send(body);
      const starts = new Date(Date.now() - 3600000).toISOString(),
        ends = new Date(Date.now() + 3600000).toISOString();
      const edition = await post('/api/ops/admin/editions', {
        forum: 'india',
        edition_key: `http-${suffix}`,
        name: 'HTTP workflow test',
        venue: 'Test only',
        timezone: 'UTC',
        starts_at: starts,
        ends_at: ends,
      });
      assert.equal(edition.status, 201);
      eventId = edition.body.id;
      const base = `/api/ops/admin/editions/${eventId}`;
      assert.equal(
        (
          await put(`${base}/settings`, {
            name: 'HTTP workflow test',
            venue: 'Updated venue',
            timezone: 'UTC',
            starts_at: starts,
            ends_at: ends,
          })
        ).status,
        200,
      );
      assert.equal(
        (await put(`${base}/days`, { days: [{ opens_at: starts, closes_at: ends }] })).status,
        200,
      );
      assert.equal((await post(`${base}/gates`, { name: 'Test entrance' })).status, 201);
      const newProvider = await post(`${base}/providers`, {
        company_name: 'Synthetic service provider',
        description: 'Private onboarding test',
        booth_code: 'HTTP-1',
        capacity: 2,
      });
      assert.equal(newProvider.status, 201, JSON.stringify(newProvider.body));
      organisationId = newProvider.body.organisation_id;
      assert.equal(
        (
          await put(`${base}/providers/${organisationId}`, {
            company_name: 'Synthetic service provider',
            description: 'Approved edition-specific profile',
            approval_status: 'approved',
          })
        ).status,
        200,
      );
      const account = await query(
        "INSERT INTO provider_accounts(email,password_hash,company_name,company_key,booth_code,event_year) VALUES (?,?,'Synthetic service provider',?,'BR-1',2027)",
        [
          `provider-http-${suffix}@example.invalid`,
          await bcrypt.hash(password, 4),
          crypto.randomBytes(32).toString('hex'),
        ],
      );
      accounts.push(account.insertId);
      assert.equal(
        (
          await post(`${base}/operators`, {
            account_id: account.insertId,
            allocation_id: newProvider.body.allocation_id,
            capacity: 1,
          })
        ).status,
        201,
      );
      assert.equal(
        (
          await provider
            .post('/api/provider/login')
            .send({ email: `provider-http-${suffix}@example.invalid`, password })
        ).status,
        200,
      );
      const pCsrf = (await provider.get('/api/ops/provider/session')).body.csrfToken;
      const pBase = `/api/ops/provider/editions/${eventId}/companies/${organisationId}`,
        pPost = (url, body) => provider.post(url).set('X-CSRF-Token', pCsrf).send(body);
      assert.equal(
        (
          await provider
            .put(`${pBase}/profile`)
            .set('X-CSRF-Token', pCsrf)
            .send({ company_name: 'Pending revision', description: 'Do not publish yet' })
        ).status,
        200,
      );
      const directory = (await admin.get(`${base}/provider-directory`)).body;
      assert.equal(directory[0].details.company_name, 'Synthetic service provider');
      const representative = await pPost(`${pBase}/representatives`, {
        full_name: 'Synthetic representative',
        company: 'Synthetic service provider',
        email: 'representative@example.invalid',
        mobile: '+919876543210',
        approval_status: 'approved',
      });
      assert.equal(representative.status, 201);
      const repId = representative.body.id;
      assert.equal((await post(`/api/ops/admin/participants/${repId}/pass`, {})).status, 403);
      const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#c91622' } })
        .png()
        .toBuffer();
      const photo = await provider
        .post(`/api/ops/provider/editions/${eventId}/representatives/${repId}/photo`)
        .set('X-CSRF-Token', pCsrf)
        .attach('file', png, { filename: 'portrait.png', contentType: 'image/png' });
      assert.equal(photo.status, 201, JSON.stringify(photo.body));
      files.push(
        ...(await sql('SELECT storage_key FROM ops_assets WHERE participant_id=?', [repId])).map(
          (r) => r.storage_key,
        ),
      );
      assert.equal(
        (
          await post(`/api/ops/admin/participants/${repId}/approval`, {
            approval_status: 'approved',
            reason: 'Synthetic reviewed representative',
          })
        ).status,
        200,
      );
      const issued = await post(`/api/ops/admin/participants/${repId}/pass`, {});
      assert.equal(issued.status, 201, JSON.stringify(issued.body));
      const token = new URLSearchParams(new URL(issued.body.url).hash.slice(1)).get('token');
      const viewed = await request(app).post('/api/ops/public/pass/view').send({ token });
      assert.equal(viewed.status, 200);
      assert.equal(viewed.body.has_photo, true);
      assert.equal(viewed.body.edition.venue, 'Updated venue');
      assert.equal(viewed.body.email, undefined);
      const pdf = await request(app).post('/api/ops/public/pass/pdf').send({ token });
      assert.equal(pdf.status, 200, JSON.stringify(pdf.body));
      assert.equal(pdf.headers['content-type'], 'application/pdf');
      assert.ok(pdf.body.subarray(0, 4).equals(Buffer.from('%PDF')));
      assert.equal(
        (await request(app).post('/api/ops/public/pass/view').send({ token: issued.body.pass_number }))
          .status,
        404,
      );
      const editedRep = await provider
        .put(`${pBase}/representatives/${repId}`)
        .set('X-CSRF-Token', pCsrf)
        .send({
          full_name: 'Synthetic representative updated',
          company: 'Synthetic service provider',
          designation: 'Manager',
        });
      assert.equal(editedRep.status, 200, JSON.stringify(editedRep.body));
      assert.equal((await request(app).post('/api/ops/public/pass/view').send({ token })).status, 403);
      assert.equal(
        (
          await post(`/api/ops/admin/participants/${repId}/approval`, {
            approval_status: 'approved',
            reason: 'Reviewed corrected representative',
          })
        ).status,
        200,
      );
      assert.equal((await request(app).post('/api/ops/public/pass/view').send({ token })).status, 200);
      assert.equal(
        (
          await provider
            .put(`${pBase}/representatives/999999999`)
            .set('X-CSRF-Token', pCsrf)
            .send({ full_name: 'Wrong participant' })
        ).status,
        404,
      );
      assert.equal((await provider.get(`${pBase}/reports/delegates.xlsx`)).status, 403);
      assert.equal((await provider.get(`${pBase}/reports/delegate-feedback.csv`)).status, 403);
      assert.equal((await provider.get(`${pBase}/stations`)).status, 200);
      const uploaded = await provider
        .post(`${pBase}/assets`)
        .set('X-CSRF-Token', pCsrf)
        .field('kind', 'logo')
        .attach('file', png, { filename: 'private-logo.png', contentType: 'image/png' });
      assert.equal(uploaded.status, 201);
      const [asset] = await sql('SELECT * FROM ops_provider_assets WHERE event_id=?', [eventId]);
      files.push(asset.storage_key);
      const adminUpload = await admin
        .post(`${base}/providers/${organisationId}/assets`)
        .set('X-CSRF-Token', csrf)
        .field('kind', 'company_photo')
        .attach('file', png, { filename: 'admin-company.png', contentType: 'image/png' });
      assert.equal(adminUpload.status, 201, JSON.stringify(adminUpload.body));
      const [adminAsset] = await sql(
        'SELECT * FROM ops_provider_assets WHERE event_id=? AND uploaded_by_admin=?',
        [eventId, users[0]],
      );
      assert.ok(adminAsset);
      files.push(adminAsset.storage_key);

      assert.equal((await request(app).get(`/media/${asset.storage_key}`)).status, 404);
      assert.equal(
        (await post(`/api/ops/admin/participants/${repId}/notify-pass`, { channel: 'email' })).status,
        201,
      );
      let captured = '';
      const [passJob] = await sql(
        "SELECT * FROM ops_notification_jobs WHERE event_id=? AND kind='pass_issued'",
        [eventId],
      );
      assert.equal(
        (
          await deliverNotification(passJob, {
            sendEmail: async ({ text }) => {
              captured = text;
              return { sent: true };
            },
          })
        ).status,
        'sent',
      );
      assert.ok(captured.includes('/event-pass/#token='));
      await assert.rejects(
        deliverNotification({ ...passJob, channel: 'whatsapp' }),
        (e) => e.deliveryCode === 'whatsapp_template_not_configured',
      );
      const managerEmail = `new-rm-${suffix}@example.invalid`,
        manager = await post(`${base}/managers`, {
          email: managerEmail,
          full_name: 'Synthetic manager',
          can_edit_delegates: true,
        });
      assert.equal(manager.status, 201, JSON.stringify(manager.body));
      users.push(manager.body.id);
      assert.equal(
        (await query('SELECT is_active FROM admin_users WHERE id=?', [manager.body.id]))[0].is_active,
        0,
      );
      const [grantJob] = await sql(
        "SELECT j.* FROM ops_notification_jobs j JOIN ops_account_grants g ON g.id=CAST(JSON_UNQUOTE(JSON_EXTRACT(j.payload,'$.grant_id')) AS UNSIGNED) WHERE j.event_id=? AND j.kind='account_access' AND g.staff_user_id=?",
        [eventId, manager.body.id],
      );
      let accountText = '';
      await deliverNotification(grantJob, {
        sendEmail: async ({ text }) => {
          accountText = text;
          return { sent: true };
        },
      });
      const accountUrl = accountText.split('\n').find((t) => t.includes('/activate-account/')),
        activationToken = new URLSearchParams(new URL(accountUrl).hash.slice(1)).get('token');
      const activated = await request(app)
        .post('/api/ops/public/account/redeem')
        .send({ token: activationToken, password });
      assert.equal(activated.status, 200, JSON.stringify(activated.body));
      assert.equal(
        (await request(app).post('/api/ops/public/account/redeem').send({ token: activationToken, password }))
          .status,
        422,
      );
      assert.equal((await rm.post('/api/admin/login').send({ email: managerEmail, password })).status, 200);
      await rm.get('/api/ops/session');
      assert.equal((await rm.get('/api/admin/registrations')).status, 403);
      assert.equal((await rm.get(`/api/ops/rm/editions/${eventId}/provider-assets/${asset.id}`)).status, 404);
      assert.equal(
        (await put(`/api/ops/admin/provider-assets/${asset.id}/approval`, { is_approved: true })).status,
        200,
      );
      assert.equal((await rm.get(`/api/ops/rm/editions/${eventId}/provider-assets/${asset.id}`)).status, 200);
      const exportFile = await admin
        .get(`${base}/reports/providers.xlsx`)
        .buffer(true)
        .parse((res, callback) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () => callback(null, Buffer.concat(chunks)));
        });
      assert.equal(exportFile.status, 200);
      assert.equal(exportFile.body.subarray(0, 2).toString(), 'PK');
      const overview = await admin.get(`${base}/overview`);
      assert.equal(overview.status, 200, JSON.stringify(overview.body));
      assert.equal(overview.body.participants.representatives, 1);
      const settings = await admin.get(`${base}/settings`);
      assert.equal(settings.status, 200);
      assert.equal(settings.body.operators.length, 1);
      assert.equal(
        (await post(`/api/ops/admin/passes/${issued.body.id}/revoke`, { reason: 'Test revocation' })).status,
        200,
      );
      assert.equal((await request(app).post('/api/ops/public/pass/view').send({ token })).status, 403);
      // Exercise the worker with an injected failing transport; no external email is sent.
      assert.equal(
        await processOperationsNotificationOnce({ eventId, sendEmail: async () => ({ sent: false }) }),
        true,
      );
      assert.equal(
        (
          await sql(
            'SELECT COUNT(*) AS n FROM ops_notification_attempts a JOIN ops_notification_jobs j ON j.id=a.job_id WHERE j.event_id=?',
            [eventId],
          )
        )[0].n,
        1,
      );
    } finally {
      if (eventId) {
        await sql(
          'DELETE a FROM ops_notification_attempts a JOIN ops_notification_jobs j ON j.id=a.job_id WHERE j.event_id=?',
          [eventId],
        );
        for (const t of ['ops_notification_jobs', 'ops_account_grants'])
          await sql(`DELETE FROM ${t} WHERE event_id=?`, [eventId]);
        await sql('UPDATE ops_participants SET photo_asset_id=NULL WHERE event_id=?', [eventId]);
        await sql(
          'DELETE a FROM ops_assets a JOIN ops_participants p ON p.id=a.participant_id WHERE p.event_id=?',
          [eventId],
        );
        await sql(
          'DELETE r FROM ops_representatives r JOIN ops_participants p ON p.id=r.participant_id WHERE p.event_id=?',
          [eventId],
        );
        for (const table of [
          'ops_passes',
          'ops_participants',
          'ops_provider_assets',
          'ops_operator_memberships',
          'ops_booth_allocations',
          'ops_provider_profiles',
          'ops_audit_log',
          'ops_staff_memberships',
          'ops_gates',
          'ops_event_days',
        ])
          await sql(`DELETE FROM ${table} WHERE event_id=?`, [eventId]);
        await sql('DELETE FROM ops_event_editions WHERE id=?', [eventId]);
      }
      if (organisationId) await sql('DELETE FROM ops_provider_organisations WHERE id=?', [organisationId]);
      for (const file of files)
        await fs.unlink(path.resolve(config.uploadDir, '../event-operations-private', file)).catch(() => {});
      for (const account of accounts) await query('DELETE FROM provider_accounts WHERE id=?', [account]);
      for (const user of users) await query('DELETE FROM admin_users WHERE id=?', [user]);
      config.eventOperationsEnabled = oldFlag;
      await operationsPool.end();
      await pool.end();
    }
  },
);

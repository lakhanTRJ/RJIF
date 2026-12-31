import { providerLoginEmail, delegateScanEmail } from './eventEmailTemplates.js';
import { normalizeSubscriberContact } from '../subscriberRules.js';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { passToken, sha256, sendGenericEmail } from '../passService.js';
import { requireCsrf } from '../security.js';
import { operationsQuery as sql } from './db.js';
import { transaction, wrap, fail, id, audit, json, operation } from './transactions.js';
import { validParticipant } from './passes.js';
const accessToken = (grant) =>
  `${grant.public_id}.${crypto.createHmac('sha256', config.sessionSecret).update(`ops-account:${grant.purpose}:${grant.public_id}`).digest('base64url')}`;
export async function queueNotification(db, eventId, kind, channel, recipient, payload) {
  if (!['email', 'whatsapp'].includes(channel)) fail(422, 'Choose email or WhatsApp.');
  if (channel === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient))
    fail(422, 'This participant has no valid email address.');
  if (channel === 'whatsapp' && !/^\+[1-9]\d{7,14}$/.test(recipient))
    fail(422, 'A WhatsApp number with country code is required.');
  const [job] = await db.execute(
    'INSERT INTO ops_notification_jobs(public_id,event_id,kind,channel,recipient,payload) VALUES (?,?,?,?,?,?)',
    [crypto.randomUUID(), eventId, kind, channel, recipient, JSON.stringify(payload)],
  );
  return job.insertId;
}
export async function createAccountGrant(
  db,
  eventId,
  accountKind,
  accountId,
  initiator = null,
  options = {},
) {
  const provider = accountKind === 'provider',
    table = provider ? 'provider_accounts' : 'admin_users',
    field = provider ? 'provider_account_id' : 'staff_user_id';
  const [[account]] = await db.execute(
    `SELECT id,email,is_active,auth_version FROM ${table} WHERE id=? FOR UPDATE`,
    [id(accountId)],
  );
  if (!account) fail(404, 'Account not found.');
  const grant = { public_id: crypto.randomUUID(), purpose: account.is_active ? 'reset' : 'activation' };
  await db.execute(
    `UPDATE ops_account_grants SET consumed_at=UTC_TIMESTAMP(3) WHERE ${field}=? AND consumed_at IS NULL`,
    [accountId],
  );
  const [made] = await db.execute(
    `INSERT INTO ops_account_grants(public_id,event_id,${field},auth_version,purpose,token_hash,expires_at,initiated_by) VALUES (?,?,?,?,?,?,UTC_TIMESTAMP(3)+INTERVAL 24 HOUR,?)`,
    [
      grant.public_id,
      eventId,
      accountId,
      account.auth_version,
      grant.purpose,
      sha256(accessToken(grant)),
      initiator,
    ],
  );
  const jobId = await queueNotification(db, eventId, 'account_access', 'email', account.email, {
    grant_id: made.insertId,
    ...(options.providerWelcome ? { template_key: 'provider_login_v1' } : {}),
  });
  return options.returnRecord ? { grant_id: made.insertId, job_id: jobId } : made.insertId;
}
function deliveryError(code) {
  return Object.assign(new Error('Notification delivery failed.'), { deliveryCode: code });
}
export async function deliverNotification(job, { sendEmail = sendGenericEmail, fetchImpl = fetch } = {}) {
  const payload = json(job.payload) || {};
  const [event] = await sql(
    'SELECT id,forum,name,settings,venue,starts_at,timezone FROM ops_event_editions WHERE id=?',
    [job.event_id],
  );
  if (!event) throw deliveryError('event_missing');
  let subject = event.name,
    text = '',
    name = '',
    url = '';
  if (job.kind === 'account_access') {
    const [grant] = await sql(
      'SELECT * FROM ops_account_grants WHERE id=? AND event_id=? AND consumed_at IS NULL AND expires_at>UTC_TIMESTAMP(3)',
      [payload.grant_id, job.event_id],
    );
    if (!grant) throw deliveryError('account_link_expired');
    const token = accessToken(grant);
    if (sha256(token) !== grant.token_hash) throw deliveryError('account_link_key_changed');
    url = `${config.clientOrigin.replace(/\/$/, '')}/activate-account/#token=${encodeURIComponent(token)}`;
    subject = `${event.name}: set your account password`;
    text = `Open your individual account link to ${grant.purpose === 'activation' ? 'activate your account' : 'reset your password'}:\n${url}\nThis link expires in 24 hours. If you did not request it, contact the organiser.`;
    if (grant.provider_account_id && payload.template_key === 'provider_login_v1') {
      const [account] = await sql(
        'SELECT id,email,company_name,is_active,auth_version FROM provider_accounts WHERE id=?',
        [grant.provider_account_id],
      );
      if (
        !account ||
        Number(account.auth_version) !== Number(grant.auth_version) ||
        (!account.is_active && grant.purpose !== 'activation') ||
        account.email.trim().toLowerCase() !== job.recipient.trim().toLowerCase()
      )
        throw deliveryError('provider_account_changed');
      const [membership] = await sql(
        "SELECT m.id FROM ops_operator_memberships m JOIN ops_booth_allocations b ON b.id=m.allocation_id AND b.organisation_id=m.organisation_id AND b.event_id=m.event_id JOIN ops_provider_profiles p ON p.organisation_id=m.organisation_id AND p.event_id=m.event_id WHERE m.account_id=? AND m.event_id=? AND m.is_active=1 AND b.is_active=1 AND (p.approval_status='approved' OR p.approved_details IS NOT NULL) LIMIT 1",
        [account.id, job.event_id],
      );
      if (!membership) throw deliveryError('provider_membership_inactive');
      ({ subject, text } = providerLoginEmail({
        event,
        company: account.company_name,
        email: account.email,
        setupUrl: url,
        origin: config.clientOrigin,
      }));
    }
  } else if (job.kind === 'announcement' && payload.template_key === 'delegate_scan_guide_v1') {
    const { delegateMailRecipients } = await import('./eventEmails.js');
    const recipient = await transaction(async (db) =>
      (await delegateMailRecipients(db, event, job.recipient)).items.find(
        (r) => r.email === job.recipient.trim().toLowerCase(),
      ),
    );
    if (!recipient) throw deliveryError('delegate_no_longer_eligible');
    ({ subject, text } = delegateScanEmail({ event, name: recipient.name }));
  } else if (job.kind === 'pass_issued') {
    const record = await transaction(async (db) => {
      const [[pass]] = await db.execute(
        "SELECT * FROM ops_passes WHERE id=? AND event_id=? AND status='active'",
        [payload.pass_id, job.event_id],
      );
      if (!pass) throw deliveryError('pass_inactive');
      const p = await validParticipant(db, pass.participant_id, job.event_id);
      const token = passToken(pass.pass_number);
      if (sha256(token) !== pass.credential_hash) throw deliveryError('pass_key_changed');
      return { pass, p, token };
    });
    name = record.p.full_name;
    url = `${config.clientOrigin.replace(/\/$/, '')}/event-pass/#token=${encodeURIComponent(record.token)}`;
    subject = `${event.name}: your event pass`;
    text = `Hello ${name},\nYour individual QR event pass is ready:\n${url}\nKeep this link private and present the QR code at the entrance and service provider booths.`;
  } else {
    name = String(payload.name || 'Participant').slice(0, 255);
    subject = String(payload.subject || event.name).slice(0, 255);
    text = String(payload.text || '').slice(0, 8000);
    if (!text) throw deliveryError('message_empty');
  }
  if (job.kind !== 'account_access' && payload.template_key !== 'delegate_scan_guide_v1') {
    const template = json(event.settings)?.notification_templates?.[job.kind];
    if (template) {
      subject = payload.subject || template.subject || subject;
      text = payload.text || template.text || text;
    }
    const values = {
      participant_name: name,
      event_name: event.name,
      pass_link: url,
      venue: event.venue || '',
      event_date: new Intl.DateTimeFormat('en-IN', { dateStyle: 'long', timeZone: event.timezone }).format(
        event.starts_at,
      ),
    };
    for (const [key, value] of Object.entries(values)) {
      subject = subject.replaceAll(`{${key}}`, String(value));
      text = text.replaceAll(`{${key}}`, String(value));
    }
  }
  if (job.channel === 'email') {
    const result = await sendEmail({ to: job.recipient, subject, text });
    if (!result.sent) throw deliveryError('email_not_sent');
    return { status: 'sent' };
  }
  const template =
    job.kind === 'pass_issued'
      ? process.env.DOUBLETICK_OPS_PASS_TEMPLATE
      : job.kind === 'announcement'
        ? process.env.DOUBLETICK_OPS_ANNOUNCEMENT_TEMPLATE
        : null;
  if (!template || template === config.doubletick.template)
    throw deliveryError('whatsapp_template_not_configured');
  if (!config.doubletick.apiKey || !config.doubletick.sender) throw deliveryError('whatsapp_not_configured');
  const response = await fetchImpl('https://public.doubletick.io/whatsapp/message/template', {
    method: 'POST',
    headers: { Authorization: config.doubletick.apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [
        {
          from: config.doubletick.sender,
          to: job.recipient,
          content: {
            templateName: template,
            language: process.env.DOUBLETICK_OPS_LANGUAGE || 'en',
            templateData: {
              body: { placeholders: [name, event.name, job.kind === 'pass_issued' ? url : text] },
            },
          },
        },
      ],
    }),
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json().catch(() => null);
  if (
    !response.ok ||
    !result ||
    result.error ||
    (result.status && !['SENT', 'ACCEPTED', 'SUCCESS', 'success'].includes(result.status))
  )
    throw deliveryError('whatsapp_provider_rejected');
  return { status: 'accepted' };
}
let running = false;
export async function processOperationsNotificationOnce(dependencies) {
  if (!config.eventOperationsEnabled || running) return false;
  running = true;
  let job;
  try {
    const editionScope = dependencies?.eventId ? id(dependencies.eventId) : null;
    job = await transaction(async (db) => {
      const [[job]] = await db.execute(
        "SELECT * FROM ops_notification_jobs WHERE ((status IN ('pending','failed') AND next_attempt_at<=UTC_TIMESTAMP(3)) OR (status='processing' AND claimed_at<UTC_TIMESTAMP(3)-INTERVAL 10 MINUTE)) AND attempt_count<5" +
          (editionScope ? ' AND event_id=?' : '') +
          ' ORDER BY id LIMIT 1 FOR UPDATE',
        editionScope ? [editionScope] : [],
      );
      if (!job) return null;
      await db.execute(
        "UPDATE ops_notification_jobs SET status='processing',claimed_at=UTC_TIMESTAMP(3),attempt_count=attempt_count+1 WHERE id=?",
        [job.id],
      );
      return job;
    });
    if (!job) return false;
    try {
      const result = await deliverNotification(job, dependencies);
      await transaction(async (db) => {
        await db.execute('UPDATE ops_notification_jobs SET status=?,last_error_code=NULL WHERE id=?', [
          result.status,
          job.id,
        ]);
        await db.execute('INSERT INTO ops_notification_attempts(job_id,result) VALUES (?,?)', [
          job.id,
          result.status,
        ]);
      });
    } catch (error) {
      const code = error.deliveryCode || 'delivery_unavailable',
        delay = Math.min(3600, 30 * 2 ** job.attempt_count);
      await transaction(async (db) => {
        await db.execute(
          "UPDATE ops_notification_jobs SET status='failed',next_attempt_at=TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP(3)),last_error_code=? WHERE id=?",
          [delay, code, job.id],
        );
        await db.execute(
          "INSERT INTO ops_notification_attempts(job_id,result,error_code) VALUES (?,'failed',?)",
          [job.id, code],
        );
      });
    }
    return true;
  } finally {
    running = false;
  }
}
export function startOperationsNotificationWorker() {
  let stopped = false;
  const run = async () => {
    if (stopped || !config.eventOperationsEnabled) return;
    try {
      for (let n = 0; n < 20 && !stopped; n++) {
        if (!(await processOperationsNotificationOnce())) break;
      }
    } catch {
      console.error(
        JSON.stringify({ level: 'error', type: 'operations_notification_worker', code: 'queue_unavailable' }),
      );
    }
  };
  const timer = setInterval(run, 15000);
  timer.unref();
  run();
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
export function mountNotifications(router, publicRouter) {
  router.put(
    '/admin/editions/:eventId/notification-templates',
    requireCsrf,
    wrap(async (req, res) => {
      const kind = req.body.kind,
        subject = req.body.subject,
        text = req.body.text;
      if (
        !['pass_issued', 'announcement'].includes(kind) ||
        typeof subject !== 'string' ||
        !subject.trim() ||
        subject.length > 255 ||
        typeof text !== 'string' ||
        !text.trim() ||
        text.length > 8000 ||
        (kind === 'pass_issued' && !text.includes('{pass_link}'))
      )
        fail(
          422,
          'Choose a supported template, subject and message. Pass messages must include {pass_link}.',
        );
      const eventId = id(req.params.eventId);
      await transaction(async (db) => {
        const [[event]] = await db.execute('SELECT settings FROM ops_event_editions WHERE id=? FOR UPDATE', [
          eventId,
        ]);
        if (!event) fail(404, 'Edition not found.');
        const settings = json(event.settings) || {};
        settings.notification_templates = {
          ...settings.notification_templates,
          [kind]: { subject: subject.trim(), text: text.trim() },
        };
        await db.execute('UPDATE ops_event_editions SET settings=? WHERE id=?', [
          JSON.stringify(settings),
          eventId,
        ]);
        await audit(
          db,
          req.operationsActor,
          eventId,
          'notification_template_updated',
          'event_edition',
          eventId,
          { kind },
        );
      });
      res.json({ ok: true });
    }),
  );
  router.post(
    '/admin/editions/:eventId/announcements',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        raw = req.body.participant_ids,
        channel = req.body.channel,
        subject = String(req.body.subject || '').trim(),
        text = String(req.body.text || '').trim();
      if (
        !Array.isArray(raw) ||
        !raw.length ||
        raw.length > 500 ||
        !['email', 'whatsapp'].includes(channel) ||
        !subject ||
        subject.length > 255 ||
        !text ||
        text.length > 8000
      )
        fail(422, 'Choose 1 to 500 approved participant IDs, a channel, subject and message.');
      const ids = [...new Set(raw.map(id))].sort((a, b) => a - b);
      const result = await operation(
        eventId,
        req.operationsActor,
        'announcement',
        req.body.request_key,
        { participant_ids: ids, channel, subject, text },
        async (db) => {
          const [participants] = await db.execute(
            `SELECT id,full_name,email,mobile,whatsapp FROM ops_participants WHERE event_id=? AND approval_status='approved' AND id IN (${ids.map(() => '?').join(',')}) ORDER BY id`,
            [eventId, ...ids],
          );
          if (participants.length !== ids.length)
            fail(422, 'Every selected participant must be approved in this edition.');
          let queued = 0;
          const skipped = [];
          for (const p of participants) {
            const recipient = normalizeSubscriberContact(
              channel,
              channel === 'email' ? p.email : p.whatsapp || p.mobile,
            );
            if (!recipient) {
              skipped.push(p.id);
              continue;
            }
            await queueNotification(db, eventId, 'announcement', channel, recipient, {
              name: p.full_name,
              subject,
              text,
            });
            queued++;
          }
          await audit(db, req.operationsActor, eventId, 'announcement_queued', 'event_edition', eventId, {
            participant_ids: ids,
            channel,
            queued,
            skipped,
          });
          return { queued, skipped_missing_contact: skipped };
        },
        { live: false },
      );
      res.status(201).json(result);
    }),
  );

  const resetLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 8,
    standardHeaders: true,
    legacyHeaders: false,
  });
  publicRouter.post(
    '/account/request-reset',
    resetLimit,
    wrap(async (req, res) => {
      const provider = req.body.account_kind === 'provider',
        email = String(req.body.email || '')
          .trim()
          .toLowerCase()
          .slice(0, 255);
      await transaction(async (db) => {
        const [[account]] = await db.execute(
          `SELECT id FROM ${provider ? 'provider_accounts' : 'admin_users'} WHERE email=? AND is_active=1${provider ? '' : " AND role IN ('administrator','relationship_manager','event_staff')"}`,
          [email],
        );
        if (!account) return;
        const [[membership]] = await db.execute(
          `SELECT event_id FROM ${provider ? 'ops_operator_memberships' : 'ops_staff_memberships'} WHERE ${provider ? 'account_id' : 'admin_user_id'}=? AND is_active=1 ORDER BY id DESC LIMIT 1`,
          [account.id],
        );
        if (membership)
          await createAccountGrant(db, membership.event_id, provider ? 'provider' : 'staff', account.id);
      });
      res.json({ accepted: true });
    }),
  );
  publicRouter.post(
    '/account/redeem',
    resetLimit,
    wrap(async (req, res) => {
      const password = req.body.password;
      if (typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password) > 72)
        fail(422, 'Use at least 12 characters, up to 72 UTF-8 bytes.');
      const token = String(req.body.token || '').slice(0, 300),
        hash = await bcrypt.hash(password, 12);
      await transaction(async (db) => {
        const [[grant]] = await db.execute(
          'SELECT * FROM ops_account_grants WHERE token_hash=? AND consumed_at IS NULL AND expires_at>UTC_TIMESTAMP(3) FOR UPDATE',
          [sha256(token)],
        );
        if (!grant) fail(422, 'This account link is invalid or expired.');
        const provider = Boolean(grant.provider_account_id),
          table = provider ? 'provider_accounts' : 'admin_users',
          accountId = grant.provider_account_id || grant.staff_user_id;
        const [[account]] = await db.execute(
          `SELECT is_active,auth_version FROM ${table} WHERE id=? FOR UPDATE`,
          [accountId],
        );
        if (
          !account ||
          account.auth_version !== grant.auth_version ||
          (grant.purpose === 'reset' && !account.is_active)
        )
          fail(422, 'This account link is no longer valid.');
        await db.execute(
          `UPDATE ${table} SET password_hash=?,is_active=1,auth_version=auth_version+1 WHERE id=?`,
          [hash, accountId],
        );
        await db.execute('UPDATE ops_account_grants SET consumed_at=UTC_TIMESTAMP(3) WHERE id=?', [grant.id]);
        await audit(
          db,
          { kind: provider ? 'provider' : 'staff', id: accountId },
          grant.event_id,
          'account_password_set',
          'account',
          accountId,
          { purpose: grant.purpose },
        );
      });
      res.json({ ok: true });
    }),
  );
  router.post(
    '/admin/editions/:eventId/account-invitations',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        provider = req.body.account_kind === 'provider',
        accountId = id(req.body.account_id);
      await transaction(async (db) => {
        const [[m]] = await db.execute(
          `SELECT id FROM ${provider ? 'ops_operator_memberships' : 'ops_staff_memberships'} WHERE event_id=? AND ${provider ? 'account_id' : 'admin_user_id'}=? AND is_active=1`,
          [eventId, accountId],
        );
        if (!m) fail(422, 'Choose an account assigned to this edition.');
        await createAccountGrant(
          db,
          eventId,
          provider ? 'provider' : 'staff',
          accountId,
          req.operationsActor.id,
          { providerWelcome: provider },
        );
        await audit(db, req.operationsActor, eventId, 'account_invitation_queued', 'account', accountId, {
          kind: provider ? 'provider' : 'staff',
        });
      });
      res.status(201).json({ queued: true });
    }),
  );
  router.post(
    '/admin/participants/:id/notify-pass',
    requireCsrf,
    wrap(async (req, res) => {
      const channel = req.body.channel;
      await transaction(async (db) => {
        const [[pass]] = await db.execute(
          "SELECT * FROM ops_passes WHERE participant_id=? AND status='active' ORDER BY id DESC LIMIT 1",
          [id(req.params.id)],
        );
        if (!pass) fail(404, 'No active pass has been issued.');
        const p = await validParticipant(db, pass.participant_id, pass.event_id);
        await queueNotification(
          db,
          pass.event_id,
          'pass_issued',
          channel,
          normalizeSubscriberContact(channel, channel === 'email' ? p.email : p.whatsapp || p.mobile),
          { pass_id: pass.id },
        );
        await audit(db, req.operationsActor, pass.event_id, 'pass_delivery_queued', 'pass', pass.id, {
          channel,
        });
      });
      res.status(201).json({ queued: true });
    }),
  );
  router.get(
    '/admin/editions/:eventId/notifications',
    wrap(async (req, res) =>
      res.json(
        await sql(
          'SELECT id,kind,channel,recipient,status,attempt_count,last_error_code,created_at FROM ops_notification_jobs WHERE event_id=? ORDER BY id DESC LIMIT 100',
          [id(req.params.eventId)],
        ),
      ),
    ),
  );
  router.post(
    '/admin/editions/:eventId/notifications/:id/retry',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId);
      await transaction(async (db) => {
        const [changed] = await db.execute(
          "UPDATE ops_notification_jobs SET status='pending',attempt_count=0,next_attempt_at=UTC_TIMESTAMP(3) WHERE id=? AND event_id=? AND status='failed'",
          [id(req.params.id), eventId],
        );
        if (!changed.affectedRows) fail(409, 'Only failed notifications can be retried.');
        await audit(db, req.operationsActor, eventId, 'notification_retried', 'notification', req.params.id);
      });
      res.json({ queued: true });
    }),
  );
}

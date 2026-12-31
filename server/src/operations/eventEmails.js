import crypto from 'node:crypto';
import { requireCsrf } from '../security.js';
import { eventDateKey } from './policy.js';
import { transaction, wrap, fail, id, audit } from './transactions.js';
import { createAccountGrant, queueNotification } from './notifications.js';
import { delegateScanEmail, providerLoginEmail } from './eventEmailTemplates.js';
import { config } from '../config.js';
const campaign = 'delegate_scan_guide_v1',
  welcome = 'provider_welcome_v1';
const hash = (v) => crypto.createHash('sha256').update(v).digest('hex');
const email = (v) =>
  String(v || '')
    .trim()
    .toLowerCase();
const valid = (v) => v.length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export async function queueProviderWelcome(db, eventId, accountId, actorId) {
  const [[account]] = await db.execute(
    "SELECT a.id,a.email,a.company_name FROM provider_accounts a WHERE a.id=? AND a.is_active=1 AND EXISTS(SELECT 1 FROM ops_operator_memberships m JOIN ops_booth_allocations b ON b.id=m.allocation_id AND b.organisation_id=m.organisation_id AND b.event_id=m.event_id JOIN ops_provider_profiles p ON p.organisation_id=m.organisation_id AND p.event_id=m.event_id WHERE m.account_id=a.id AND m.event_id=? AND m.is_active=1 AND b.is_active=1 AND (p.approval_status='approved' OR p.approved_details IS NOT NULL))",
    [accountId, eventId],
  );
  if (!account) return false;
  const key = hash(`${account.id}:${email(account.email)}`);
  const [[prior]] = await db.execute(
    'SELECT id FROM ops_email_dispatches WHERE event_id=? AND campaign_key=? AND recipient_key=?',
    [eventId, welcome, key],
  );
  if (prior) return false;
  const record = await createAccountGrant(db, eventId, 'provider', accountId, actorId, {
    returnRecord: true,
    providerWelcome: true,
  });
  await db.execute(
    'INSERT INTO ops_email_dispatches(event_id,campaign_key,recipient_key,job_id,created_by) VALUES (?,?,?,?,?)',
    [eventId, welcome, key, record.job_id, actorId],
  );
  return true;
}
export async function delegateMailRecipients(db, event, onlyEmail = null) {
  const pattern = `${event.forum === 'south' ? 'RJSF' : 'RJIF'}-${eventDateKey(event.starts_at, event.timezone).slice(0, 4)}-%`;
  const [editions] = await db.execute(
    "SELECT id,starts_at,timezone,status,ops_enabled FROM ops_event_editions WHERE forum=? AND ((status='draft' AND ops_enabled=0) OR (status='open' AND ops_enabled=1))",
    [event.forum],
  );
  const matching = editions.filter(
    (e) =>
      eventDateKey(e.starts_at, e.timezone).slice(0, 4) ===
      eventDateKey(event.starts_at, event.timezone).slice(0, 4),
  );
  const active = matching.filter((e) => e.status === 'open' && Number(e.ops_enabled) === 1),
    owners = active.length ? active : matching;
  const allowUnlinked = owners.length === 1 && Number(owners[0].id) === Number(event.id);
  const [legacy] = await db.execute(
    `SELECT a.id AS legacy_attendee_id,COALESCE(NULLIF(TRIM(op.email),''),NULLIF(TRIM(a.email),''),o.email) AS email,COALESCE(op.full_name,a.full_name) AS full_name
 FROM order_attendees a JOIN commerce_orders o ON o.id=a.order_id JOIN commerce_products pr ON pr.id=o.product_id
 LEFT JOIN ops_participants op ON op.legacy_attendee_id=a.id AND op.event_id=?
 WHERE o.status='paid' AND o.archived_at IS NULL AND (o.complimentary_approval IS NULL OR o.complimentary_approval='approved') AND pr.kind='delegate_pass' AND pr.forum=? AND (op.id IS NULL OR (op.category='delegate' AND op.approval_status='approved'))
 AND (op.id IS NOT NULL OR ?=1) AND NOT EXISTS(SELECT 1 FROM ops_participants other WHERE other.legacy_attendee_id=a.id AND other.event_id<>?)
 AND EXISTS(SELECT 1 FROM digital_passes dp WHERE dp.attendee_id=a.id AND dp.order_id=o.id AND dp.status IN ('active','checked_in') AND dp.pass_number LIKE ? AND NOT EXISTS(SELECT 1 FROM ops_passes ps WHERE ps.legacy_pass_id=dp.id AND ps.event_id=? AND (ps.status<>'active' OR BINARY ps.credential_hash<>BINARY dp.qr_token_hash)))
 AND NOT EXISTS(SELECT 1 FROM digital_passes mixed WHERE mixed.order_id=o.id AND mixed.pass_number NOT LIKE ?) ${onlyEmail ? "AND CONVERT(LOWER(TRIM(COALESCE(NULLIF(TRIM(op.email),''),NULLIF(TRIM(a.email),''),o.email))) USING utf8mb4) COLLATE utf8mb4_unicode_ci=CONVERT(? USING utf8mb4) COLLATE utf8mb4_unicode_ci" : ''}`,
    [
      event.id,
      event.forum,
      allowUnlinked ? 1 : 0,
      event.id,
      pattern,
      event.id,
      pattern,
      ...(onlyEmail ? [email(onlyEmail)] : []),
    ],
  );
  const [manual] = await db.execute(
    "SELECT p.id AS participant_id,p.email,p.full_name FROM ops_participants p WHERE p.event_id=? AND p.category='delegate' AND p.legacy_attendee_id IS NULL AND p.approval_status='approved' AND EXISTS(SELECT 1 FROM ops_valid_passes ps WHERE ps.participant_id=p.id AND ps.event_id=p.event_id)" +
      (onlyEmail ? ' AND LOWER(TRIM(p.email))=?' : ''),
    [event.id, ...(onlyEmail ? [email(onlyEmail)] : [])],
  );
  const grouped = new Map();
  let invalid = 0;
  for (const row of [...legacy, ...manual]) {
    const address = email(row.email);
    if (!valid(address)) {
      invalid++;
      continue;
    }
    if (!grouped.has(address))
      grouped.set(address, { email: address, names: new Set(), recipient_key: hash(address) });
    grouped.get(address).names.add(
      String(row.full_name || 'Delegate')
        .replace(/[\r\n]/g, ' ')
        .trim(),
    );
  }
  return {
    items: [...grouped.values()]
      .map((r) => ({ ...r, name: [...r.names].join(', ').slice(0, 1000), names: undefined }))
      .sort((a, b) => a.email.localeCompare(b.email)),
    invalid,
    delegates: legacy.length + manual.length,
  };
}
async function preview(db, eventId) {
  const [[event]] = await db.execute('SELECT * FROM ops_event_editions WHERE id=?', [eventId]);
  if (!event) fail(404, 'Edition not found.');
  const recipients = await delegateMailRecipients(db, event);
  if (recipients.items.length > 5000)
    fail(422, 'This edition exceeds the 5,000-address bulk limit. Contact the administrator.');
  const [dispatches] = await db.execute(
    'SELECT d.recipient_key,j.id AS job_id,j.recipient,j.status,j.last_error_code,j.created_at FROM ops_email_dispatches d JOIN ops_notification_jobs j ON j.id=d.job_id WHERE d.event_id=? AND d.campaign_key=? ORDER BY d.id DESC',
    [eventId, campaign],
  );
  const known = new Set(dispatches.map((r) => r.recipient_key)),
    pending = recipients.items.filter((r) => !known.has(r.recipient_key));
  const digest = hash(
    JSON.stringify(recipients.items.map((r) => [r.email, r.name, known.has(r.recipient_key)])),
  );
  return { event, recipients, pending, digest, dispatches };
}
export function mountEventEmails(router) {
  router.get(
    '/admin/editions/:eventId/delegate-email',
    wrap(async (req, res) => {
      const result = await transaction((db) => preview(db, id(req.params.eventId)));
      const { recipients, pending, digest, dispatches, event } = result;
      res.json({
        email_ready: Boolean(config.smtp.host && config.smtp.from),
        digest,
        event_name: event.name,
        eligible_delegates: recipients.delegates,
        unique_emails: recipients.items.length,
        missing_email: recipients.invalid,
        remaining: pending.length,
        already_queued: recipients.items.length - pending.length,
        preview: delegateScanEmail({ event, name: '[Delegate Name]' }),
        sample: pending.slice(0, 50).map((r) => ({ name: r.name, email: r.email })),
        history: dispatches.slice(0, 50),
        delivery_counts: dispatches.reduce(
          (counts, r) => ({ ...counts, [r.status]: (counts[r.status] || 0) + 1 }),
          {},
        ),
      });
    }),
  );
  router.post(
    '/admin/editions/:eventId/delegate-email',
    requireCsrf,
    wrap(async (req, res) => {
      if (!config.smtp.host || !config.smtp.from) fail(422, 'Email delivery is not configured.');
      const eventId = id(req.params.eventId);
      const queued = await transaction(async (db) => {
        await db.execute('SELECT id FROM ops_event_editions WHERE id=? FOR UPDATE', [eventId]);
        const result = await preview(db, eventId);
        if (req.body.digest !== result.digest)
          fail(409, 'Recipients changed. Refresh the preview before sending.');
        for (const recipient of result.pending) {
          const job = await queueNotification(db, eventId, 'announcement', 'email', recipient.email, {
            template_key: campaign,
          });
          await db.execute(
            'INSERT INTO ops_email_dispatches(event_id,campaign_key,recipient_key,job_id,created_by) VALUES (?,?,?,?,?)',
            [eventId, campaign, recipient.recipient_key, job, req.operationsActor.id],
          );
        }
        await audit(
          db,
          req.operationsActor,
          eventId,
          'delegate_scan_email_queued',
          'email_campaign',
          campaign,
          { queued: result.pending.length },
        );
        return result.pending.length;
      });
      res.status(201).json({ queued });
    }),
  );
  router.get(
    '/admin/editions/:eventId/provider-login-email-preview',
    wrap(async (req, res) => {
      const [[event]] = await transaction((db) =>
        db.execute('SELECT * FROM ops_event_editions WHERE id=?', [id(req.params.eventId)]),
      );
      if (!event) fail(404, 'Edition not found.');
      res.json(
        providerLoginEmail({
          event,
          company: '[Company Name]',
          email: '[Registered Email Address]',
          setupUrl: '[Individual Password Setup Link]',
          origin: config.clientOrigin,
        }),
      );
    }),
  );
}

import { config } from '../config.js';
import { wrap, id, fail, transaction, audit } from './transactions.js';
import { eventDateKey } from './policy.js';
import { requireCsrf } from '../security.js';
async function legacyRows(db, eventId) {
  const [[event]] = await db.execute(
    'SELECT *,UTC_TIMESTAMP(3) AS operation_now FROM ops_event_editions WHERE id=? FOR UPDATE',
    [id(eventId)],
  );
  if (!event) fail(404, 'Edition not found.');
  const [entries] = await db.execute(
    `SELECT d.id AS source_id,d.checked_in_at,p.id AS participant_id FROM ops_passes ps JOIN digital_passes d ON d.id=ps.legacy_pass_id JOIN ops_participants p ON p.id=ps.participant_id WHERE ps.event_id=? AND d.checked_in_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM ops_legacy_imports i WHERE i.event_id=ps.event_id AND i.source_kind='first_entry' AND i.source_id=d.id)`,
    [eventId],
  );
  const [meetings] = await db.execute(
    `SELECT old.*,p.id AS participant_id,om.id AS membership_id,om.organisation_id,om.allocation_id FROM provider_meetings old JOIN provider_leads l ON l.id=old.lead_id JOIN ops_passes ps ON ps.legacy_pass_id=l.pass_id AND ps.event_id=? JOIN ops_participants p ON p.id=ps.participant_id JOIN ops_operator_memberships om ON om.account_id=old.started_by AND om.event_id=ps.event_id JOIN ops_booth_allocations b ON b.id=om.allocation_id AND b.booth_code COLLATE utf8mb4_unicode_ci=l.booth_code COLLATE utf8mb4_unicode_ci JOIN provider_accounts pa ON pa.id=om.account_id AND pa.company_key=l.company_key WHERE NOT EXISTS(SELECT 1 FROM ops_legacy_imports i WHERE i.event_id=ps.event_id AND i.source_kind='meeting' AND i.source_id=old.id) ORDER BY old.id`,
    [eventId],
  );
  return { event, entries, meetings };
}
export async function backfillLegacy(eventId, actor, { confirm = false, legacyTimezone } = {}) {
  if (legacyTimezone !== 'UTC')
    fail(422, 'Confirm the legacy database timestamps are UTC before importing history.');
  return transaction(async (db) => {
    const { event, entries, meetings } = await legacyRows(db, eventId);
    const within = (date) => date >= event.starts_at && date <= event.ends_at;
    const entryRows = entries.filter(
        (r) => within(r.checked_in_at) && r.checked_in_at <= event.operation_now,
      ),
      meetingRows = meetings.filter(
        (r) =>
          within(r.started_at) &&
          r.ended_at &&
          r.ended_at >= r.started_at &&
          r.ended_at <= event.operation_now,
      );
    const report = {
      event_id: Number(eventId),
      entry_candidates: entryRows.length,
      meeting_candidates: meetingRows.length,
      entries_outside_event: entries.length - entryRows.length,
      meetings_open_or_outside_event: meetings.length - meetingRows.length,
      confirmed: confirm,
    };
    if (!confirm) return report;
    if (event.ops_enabled) fail(409, 'Import legacy history before operational cutover.');
    for (const row of entryRows) {
      const [created] = await db.execute(
        "INSERT INTO ops_attendance_movements(participant_id,event_id,direction,source,event_date,occurred_at,admin_user_id,reason) VALUES (?,?,'in','legacy_import',?,?,?,'Historical first-entry import; current presence is unknown.')",
        [
          row.participant_id,
          eventId,
          eventDateKey(row.checked_in_at, event.timezone),
          row.checked_in_at,
          actor.id,
        ],
      );
      await db.execute(
        "INSERT INTO ops_legacy_imports(event_id,source_kind,source_id,target_id,imported_by) VALUES (?,'first_entry',?,?,?)",
        [eventId, row.source_id, created.insertId, actor.id],
      );
    }
    for (const row of meetingRows) {
      const [created] = await db.execute(
        "INSERT INTO ops_meetings(event_id,participant_id,organisation_id,allocation_id,operator_membership_id,status,started_at,ended_at,duration_seconds,rating,notes) VALUES (?,?,?,?,?,'completed',?,?,GREATEST(0,TIMESTAMPDIFF(SECOND,?,?)),?,?)",
        [
          eventId,
          row.participant_id,
          row.organisation_id,
          row.allocation_id,
          row.membership_id,
          row.started_at,
          row.ended_at,
          row.started_at,
          row.ended_at,
          row.rating || null,
          row.feedback || '',
        ],
      );
      await db.execute(
        "INSERT INTO ops_meeting_history(meeting_id,action,admin_user_id,reason) VALUES (?,'legacy_import',?,'Imported existing completed meeting without inventing an outcome.')",
        [created.insertId, actor.id],
      );
      await db.execute(
        "INSERT INTO ops_legacy_imports(event_id,source_kind,source_id,target_id,imported_by) VALUES (?,'meeting',?,?,?)",
        [eventId, row.id, created.insertId, actor.id],
      );
    }
    await audit(db, actor, eventId, 'legacy_history_imported', 'event_edition', eventId, report);
    return report;
  });
}
export async function cutoverChecks(db, eventId) {
  const { event, entries, meetings } = await legacyRows(db, eventId);
  const [[hours]] = await db.execute('SELECT COUNT(*) AS n FROM ops_event_days WHERE event_id=?', [eventId]),
    [[gates]] = await db.execute('SELECT COUNT(*) AS n FROM ops_gates WHERE event_id=? AND is_active=1', [
      eventId,
    ]),
    [[staff]] = await db.execute(
      "SELECT COUNT(*) AS n FROM ops_staff_memberships m JOIN admin_users u ON u.id=m.admin_user_id WHERE m.event_id=? AND m.is_active=1 AND u.is_active=1 AND u.role='event_staff'",
      [eventId],
    );
  const [[missing]] = await db.execute(
    'SELECT COUNT(*) AS n FROM ops_participants p JOIN digital_passes d ON d.attendee_id=p.legacy_attendee_id WHERE p.event_id=? AND NOT EXISTS(SELECT 1 FROM ops_passes ps WHERE ps.legacy_pass_id=d.id AND ps.event_id=p.event_id)',
    [eventId],
  );
  const prefix = event.forum === 'south' ? 'RJSF' : 'RJIF',
    year = eventDateKey(event.starts_at, event.timezone).slice(0, 4);
  const [[cohort]] = await db.execute(
    "SELECT COUNT(*) AS n FROM digital_passes d JOIN commerce_orders o ON o.id=d.order_id JOIN commerce_products p ON p.id=o.product_id WHERE p.forum=? AND d.pass_number LIKE ? AND d.status<>'cancelled' AND o.status='paid' AND NOT EXISTS(SELECT 1 FROM ops_passes ps WHERE ps.legacy_pass_id=d.id AND ps.event_id=?)",
    [event.forum, `${prefix}-${year}-%`, eventId],
  );
  const [otherEditions] = await db.execute(
    "SELECT id,starts_at,timezone FROM ops_event_editions WHERE forum=? AND id<>? AND ops_enabled=1 AND status='open'",
    [event.forum, eventId],
  );
  const issues = [];
  if (cohort.n) issues.push('Import every valid issued pass for this forum and event year before cutover.');
  if (otherEditions.some((e) => eventDateKey(e.starts_at, e.timezone).slice(0, 4) === year))
    issues.push('Another edition already owns legacy registration linking for this forum and year.');
  if (!hours.n) issues.push('Configure event operating hours.');
  if (!gates.n) issues.push('Create at least one active gate.');
  if (!staff.n) issues.push('Assign an active individual gate staff account.');
  if (missing.n) issues.push('Repeat the registration import to link newly issued source passes.');
  if (entries.some((r) => r.checked_in_at >= event.starts_at && r.checked_in_at <= event.ends_at))
    issues.push('Import or reconcile historical first-entry records.');
  if (meetings.some((r) => r.started_at >= event.starts_at && r.started_at <= event.ends_at))
    issues.push('Import completed legacy meetings and close/reconcile any legacy ongoing meetings first.');
  const [[unlinkedActive]] = await db.execute(
    'SELECT COUNT(*) AS n FROM provider_meetings old JOIN provider_leads l ON l.id=old.lead_id JOIN ops_operator_memberships om ON om.account_id=old.started_by AND om.event_id=? WHERE old.ended_at IS NULL',
    [eventId],
  );
  if (unlinkedActive.n) issues.push('An assigned operator still has an ongoing legacy meeting.');
  return { event, issues, ready: issues.length === 0 };
}
export function mountCutover(router) {
  router.get(
    '/admin/editions/:eventId/readiness',
    wrap(async (req, res) =>
      res.json(
        await transaction(async (db) => {
          const { event, issues, ready } = await cutoverChecks(db, id(req.params.eventId));
          return { event_id: event.id, ready, issues };
        }),
      ),
    ),
  );
  router.post(
    '/admin/editions/:eventId/legacy-history/:action',
    requireCsrf,
    wrap(async (req, res) => {
      if (!['preview', 'confirm'].includes(req.params.action)) fail(404, 'Action not found.');
      res.json(
        await backfillLegacy(id(req.params.eventId), req.operationsActor, {
          confirm: req.params.action === 'confirm',
          legacyTimezone: req.body.legacy_timezone,
        }),
      );
    }),
  );
  router.post(
    '/admin/editions/:eventId/activate',
    requireCsrf,
    wrap(async (req, res) => {
      if (!config.eventOperationsEnabled) fail(404, 'Event operations are not enabled.');
      await transaction(async (db) => {
        const { event, issues, ready } = await cutoverChecks(db, id(req.params.eventId));
        if (!ready) fail(409, issues.join(' '));
        if (req.body.acknowledgement !== event.edition_key)
          fail(422, 'Confirm the exact edition key to switch this edition to event operations.');
        await db.execute("UPDATE ops_event_editions SET ops_enabled=1,status='open' WHERE id=?", [event.id]);
        await audit(
          db,
          req.operationsActor,
          event.id,
          'event_operations_activated',
          'event_edition',
          event.id,
          { legacy_writers_disabled: true },
        );
      });
      res.json({ ok: true });
    }),
  );
  router.post(
    '/admin/editions/:eventId/close',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId);
      await transaction(async (db) => {
        await db.execute('SELECT id FROM ops_event_editions WHERE id=? FOR UPDATE', [eventId]);
        const [[live]] = await db.execute(
          "SELECT COUNT(*) AS n FROM ops_meetings WHERE event_id=? AND status='in_progress'",
          [eventId],
        );
        if (live.n) fail(409, 'Complete or cancel ongoing meetings before closing the edition.');
        await db.execute("UPDATE ops_event_editions SET status='closed' WHERE id=?", [eventId]);
        await audit(db, req.operationsActor, eventId, 'event_operations_closed', 'event_edition', eventId);
      });
      res.json({ ok: true });
    }),
  );
}

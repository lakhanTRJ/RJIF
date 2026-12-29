import writeExcelFile from 'write-excel-file/node';
import { operationsQuery as sql, withOperationsConnection } from './db.js';
import { wrap, fail, id } from './transactions.js';
import { ownCompany } from './providers.js';
import { eventDateKey } from './policy.js';
export function csvCell(value) {
  const raw = String(value ?? '');
  const text = /^[\s]*[=+@-]/.test(raw) ? `'${raw}` : raw;
  return `"${text.replaceAll('"', '""')}"`;
}
const dateInput = (value) => {
  if (!value) return null;
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(`${value}T00:00:00Z`)) ||
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value
  )
    fail(422, 'Use real dates in YYYY-MM-DD format.');
  return value;
};
const stamp = (value, timezone) =>
  value instanceof Date
    ? new Intl.DateTimeFormat('en-GB', {
        dateStyle: 'medium',
        timeStyle: 'medium',
        timeZone: timezone,
      }).format(value)
    : value;
export async function reportRows(eventId, kind, filters = {}, organisationId = null) {
  if (organisationId && !['meetings', 'outcomes', 'durations'].includes(kind))
    fail(403, 'Provider exports are limited to their own meeting records.');
  const [edition] = await sql('SELECT timezone FROM ops_event_editions WHERE id=?', [id(eventId)]);
  if (!edition) fail(404, 'Edition not found.');
  const values = [Number(eventId)],
    where = ['p.event_id=?'];
  const category = ['delegate', 'provider_representative'].includes(filters.category)
    ? filters.category
    : null;
  if (filters.category && !category) fail(422, 'Choose a valid participant category.');
  if (category) {
    where.push('p.category=?');
    values.push(category);
  }
  if (filters.manager_id) {
    where.push('a.manager_user_id=?');
    values.push(id(filters.manager_id));
  }
  const from = dateInput(filters.from),
    to = dateInput(filters.to);
  if (from && to && from > to) fail(422, 'The end date must be after the start date.');

  if (kind === 'follow-ups') {
    const [notes, meetings] = await Promise.all([
      filters.provider_id || filters.booth || filters.status || filters.outcome
        ? Promise.resolve({ rows: [] })
        : reportRows(eventId, 'delegate-notes', filters),
      reportRows(eventId, 'meetings', filters),
    ]);
    return {
      timezone: edition.timezone,
      rows: [
        ...notes.rows.map((n) => ({
          source: 'Delegate note',
          delegate: n.full_name,
          company: n.company,
          provider: '',
          contact: '',
          follow_up: n.body,
          due: n.follow_up_at,
          status: n.status,
          recorded_at: n.created_at,
        })),
        ...meetings.rows
          .filter((m) => m.follow_up || m.follow_up_contact)
          .map((m) => ({
            source: 'BSM meeting',
            delegate: m.full_name,
            company: m.company,
            provider: m.service_provider,
            contact: m.follow_up_contact,
            follow_up: m.follow_up,
            due: '',
            status: m.status,
            recorded_at: m.ended_at || m.started_at,
          })),
      ],
    };
  }
  if (kind === 'engagement') {
    const [delegates, meetings] = await Promise.all([
      reportRows(eventId, 'delegates', { ...filters, from: undefined, to: undefined }),
      reportRows(eventId, 'meetings', filters),
    ]);
    return {
      timezone: edition.timezone,
      rows: delegates.rows.map((p) => {
        const rows = meetings.rows.filter((m) => Number(m.participant_id) === Number(p.id));
        return {
          id: p.id,
          full_name: p.full_name,
          company: p.company,
          relationship_manager: p.relationship_manager,
          meeting_count: rows.length,
          providers_visited: new Set(rows.map((m) => m.organisation_id)).size,
          meeting_seconds: rows.reduce((sum, m) => sum + Number(m.duration_seconds || 0), 0),
        };
      }),
    };
  }
  if (kind === 'provider-performance') {
    const [providers, meetings] = await Promise.all([
      sql(
        'SELECT b.id,b.organisation_id,o.name,b.booth_code,b.capacity FROM ops_booth_allocations b JOIN ops_provider_organisations o ON o.id=b.organisation_id WHERE b.event_id=? ORDER BY o.name',
        [Number(eventId)],
      ),
      reportRows(eventId, 'meetings', filters),
    ]);
    const rows = providers
      .filter(
        (p) =>
          (!filters.provider_id || p.organisation_id === Number(filters.provider_id)) &&
          (!filters.booth || p.booth_code === filters.booth),
      )
      .map((p) => {
        const all = meetings.rows.filter((m) => Number(m.allocation_id) === Number(p.id)),
          done = all.filter((m) => m.duration_seconds !== null),
          rated = all.filter((m) => m.rating !== null);
        return {
          provider_id: String(p.organisation_id),
          provider: p.name,
          booth: p.booth_code,
          capacity: p.capacity,
          total_meetings: all.length,
          unique_delegates: new Set(all.map((m) => m.participant_id)).size,
          live_meetings: all.filter((m) => m.status === 'in_progress').length,
          completed_meetings: all.filter((m) => m.status === 'completed').length,
          cancelled_meetings: all.filter((m) => m.status === 'cancelled').length,
          average_seconds: done.length
            ? done.reduce((s, m) => s + Number(m.duration_seconds), 0) / done.length
            : 0,
          average_rating: rated.length
            ? rated.reduce((s, m) => s + Number(m.rating), 0) / rated.length
            : null,
        };
      });
    return { rows, timezone: edition.timezone };
  }
  if (kind === 'manager-performance') {
    const [managers, delegates, meetings] = await Promise.all([
      sql(
        "SELECT u.id,u.email FROM ops_staff_memberships sm JOIN admin_users u ON u.id=sm.admin_user_id WHERE sm.event_id=? AND u.role='relationship_manager'",
        [Number(eventId)],
      ),
      sql(
        'SELECT p.id,a.manager_user_id,pr.is_inside FROM ops_participants p JOIN ops_rm_assignments a ON a.participant_id=p.id LEFT JOIN ops_presence pr ON pr.participant_id=p.id WHERE p.event_id=?',
        [Number(eventId)],
      ),
      reportRows(eventId, 'meetings', filters),
    ]);
    return {
      timezone: edition.timezone,
      rows: managers
        .filter((m) => !filters.manager_id || m.id === Number(filters.manager_id))
        .map((manager) => {
          const assigned = delegates.filter((p) => p.manager_user_id === manager.id),
            rows = meetings.rows.filter((m) => Number(m.manager_user_id) === manager.id);
          return {
            manager_id: String(manager.id),
            email: manager.email,
            assigned_delegates: assigned.length,
            currently_inside: assigned.filter((p) => p.is_inside === 1).length,
            meetings: rows.length,
            providers_visited: new Set(rows.map((m) => m.organisation_id)).size,
          };
        }),
    };
  }

  let select,
    join = '',
    dateField = null;
  const participantJoin =
    ' FROM ops_participants p LEFT JOIN ops_rm_assignments a ON a.participant_id=p.id LEFT JOIN admin_users rm ON rm.id=a.manager_user_id';
  if (['delegates', 'representatives', 'engagement', 'delegate-notes', 'assignments'].includes(kind)) {
    if (kind === 'delegates') {
      where.push("p.category='delegate'");
    }
    if (kind === 'representatives') {
      where.push("p.category='provider_representative'");
    }
    select = `SELECT p.id,p.full_name,p.designation,p.company,p.email,p.mobile,p.whatsapp,p.city,p.state,p.country,p.business_category,p.service_interests,p.product_interests,p.registration_type,p.approval_status,rm.email AS relationship_manager,(SELECT o.status FROM order_attendees oa JOIN commerce_orders o ON o.id=oa.order_id WHERE oa.id=p.legacy_attendee_id) AS payment_status,(SELECT COUNT(*) FROM ops_valid_passes ps WHERE ps.participant_id=p.id) AS active_passes,(SELECT pr.is_inside FROM ops_presence pr WHERE pr.participant_id=p.id) AS currently_inside,p.created_at`;
    join = participantJoin;
    dateField = 'p.created_at';
    if (kind === 'assignments')
      ((select = 'SELECT p.id,p.full_name,p.company,rm.email AS relationship_manager,a.assigned_at'),
        (dateField = 'a.assigned_at'));
    if (kind === 'engagement')
      ((select = `SELECT p.id,p.full_name,p.company,rm.email AS relationship_manager,(SELECT COUNT(*) FROM ops_meetings m WHERE m.participant_id=p.id) AS meeting_count,(SELECT COUNT(DISTINCT m.organisation_id) FROM ops_meetings m WHERE m.participant_id=p.id) AS providers_visited,(SELECT COALESCE(SUM(m.duration_seconds),0) FROM ops_meetings m WHERE m.participant_id=p.id) AS meeting_seconds`),
        (dateField = null));
    if (kind === 'delegate-notes') {
      select =
        'SELECT p.id,p.full_name,p.company,rm.email AS relationship_manager,n.body,n.follow_up_at,n.status,n.created_at';
      join += ' JOIN ops_participant_notes n ON n.participant_id=p.id';
      dateField = 'n.created_at';
    }
  } else if (kind === 'passes') {
    select =
      'SELECT ps.id,ps.pass_number,ps.status,p.full_name,p.company,p.category,rm.email AS relationship_manager,ps.created_at';
    join = participantJoin + ' JOIN ops_passes ps ON ps.participant_id=p.id';
    dateField = 'ps.created_at';
  } else if (kind === 'attendance') {
    select =
      'SELECT mv.id,p.full_name,p.company,p.category,ps.pass_number,mv.direction,mv.source,mv.event_date,mv.occurred_at,g.name AS gate,staff.email AS staff,rm.email AS relationship_manager,mv.reason';
    join =
      participantJoin +
      ' JOIN ops_effective_attendance mv ON mv.participant_id=p.id LEFT JOIN ops_gates g ON g.id=mv.gate_id LEFT JOIN admin_users staff ON staff.id=mv.admin_user_id LEFT JOIN ops_passes ps ON ps.id=(SELECT MAX(ps2.id) FROM ops_passes ps2 WHERE ps2.participant_id=p.id)';
    dateField = 'mv.occurred_at';
  } else if (['meetings', 'outcomes', 'durations'].includes(kind)) {
    select =
      'SELECT m.id,m.participant_id,m.organisation_id,m.allocation_id,a.manager_user_id,p.full_name,p.company,p.email,p.mobile,p.category,org.name AS service_provider,b.booth_code,op.email AS operator,rm.email AS relationship_manager,m.station,m.status,m.started_at,m.ended_at,m.duration_seconds,m.outcome,m.interest_level,m.rating,m.products_discussed,m.notes,m.follow_up,m.follow_up_contact';
    join =
      participantJoin +
      ' JOIN ops_meetings m ON m.participant_id=p.id JOIN ops_provider_organisations org ON org.id=m.organisation_id JOIN ops_booth_allocations b ON b.id=m.allocation_id JOIN ops_operator_memberships om ON om.id=m.operator_membership_id JOIN provider_accounts op ON op.id=om.account_id';
    dateField = 'm.started_at';
    const orgId = organisationId || filters.provider_id;
    if (orgId) {
      where.push('m.organisation_id=?');
      values.push(id(orgId));
    }
    if (filters.booth) {
      where.push('b.booth_code=?');
      values.push(String(filters.booth).slice(0, 40));
    }
    if (filters.status) {
      if (!['in_progress', 'completed', 'cancelled'].includes(filters.status))
        fail(422, 'Choose a valid meeting status.');
      where.push('m.status=?');
      values.push(filters.status);
    }
    if (filters.outcome) {
      where.push('m.outcome=?');
      values.push(String(filters.outcome).slice(0, 100));
    }
  } else if (kind === 'delegate-feedback') {
    select =
      'SELECT f.id,m.id AS meeting_id,p.full_name,p.company,org.name AS service_provider,b.booth_code,rm.email AS relationship_manager,f.rating,f.comments,f.created_at';
    join =
      participantJoin +
      ' JOIN ops_meetings m ON m.participant_id=p.id JOIN ops_delegate_feedback f ON f.meeting_id=m.id JOIN ops_provider_organisations org ON org.id=m.organisation_id JOIN ops_booth_allocations b ON b.id=m.allocation_id';
    dateField = 'f.created_at';
    if (filters.provider_id) {
      where.push('m.organisation_id=?');
      values.push(id(filters.provider_id));
    }
    if (filters.booth) {
      where.push('b.booth_code=?');
      values.push(String(filters.booth).slice(0, 40));
    }
  } else if (kind === 'providers') {
    const rows = await sql(
      'SELECT o.id,o.name,b.booth_code,b.capacity,pr.details,pr.approval_status,pr.updated_at FROM ops_provider_profiles pr JOIN ops_provider_organisations o ON o.id=pr.organisation_id LEFT JOIN ops_booth_allocations b ON b.organisation_id=pr.organisation_id AND b.event_id=pr.event_id WHERE pr.event_id=? ORDER BY o.name LIMIT 50001',
      [Number(eventId)],
    );
    return {
      rows: rows
        .filter(
          (r) =>
            (!filters.provider_id || Number(r.id) === id(filters.provider_id)) &&
            (!filters.booth || r.booth_code === filters.booth),
        )
        .map(({ details, ...r }) => {
          const profile = typeof details === 'string' ? JSON.parse(details) : details || {};
          return { ...r, ...profile, updated_at: stamp(r.updated_at, edition.timezone) };
        }),
      timezone: edition.timezone,
    };
  } else fail(404, 'Report not found.');
  if (organisationId && !['meetings', 'outcomes', 'durations'].includes(kind))
    fail(403, 'Provider exports are limited to their meeting records.');
  if (dateField && from) {
    where.push(`${dateField}>=?`);
    values.push(new Date(Date.parse(`${from}T00:00:00Z`) - 86400000));
  }
  if (dateField && to) {
    where.push(`${dateField}<?`);
    values.push(new Date(Date.parse(`${to}T00:00:00Z`) + 2 * 86400000));
  }
  let rows = await sql(
    select + join + ' WHERE ' + where.join(' AND ') + ' ORDER BY p.id LIMIT 50001',
    values,
  );
  if (rows.length > 50000)
    fail(422, 'This export exceeds 50,000 rows. Select a narrower date or participant filter.');
  if (dateField && (from || to)) {
    const key = dateField.split('.')[1];
    rows = rows.filter((r) => {
      if (!r[key]) return false;
      const date = eventDateKey(r[key], edition.timezone);
      return (!from || date >= from) && (!to || date <= to);
    });
  }
  return {
    rows: rows.map((row) =>
      Object.fromEntries(Object.entries(row).map(([key, value]) => [key, stamp(value, edition.timezone)])),
    ),
    timezone: edition.timezone,
  };
}
export async function sendReport(res, { rows, timezone }, kind, format) {
  const columns = rows.length ? Object.keys(rows[0]) : ['No records'];
  if (format === 'csv')
    return res
      .type('text/csv; charset=utf-8')
      .attachment(`${kind}.csv`)
      .send(
        '\uFEFF' +
          [
            columns.map(csvCell).join(','),
            ...rows.map((r) => columns.map((k) => csvCell(r[k])).join(',')),
          ].join('\r\n'),
      );
  if (format !== 'xlsx') fail(404, 'Report format not found.');
  const data = [
    columns.map((k) => ({ value: k.replaceAll('_', ' '), type: String, fontWeight: 'bold' })),
    ...rows.map((r) =>
      columns.map((k) => ({
        value:
          r[k] === null || r[k] === undefined
            ? ''
            : typeof r[k] === 'number' && !/(^id$|_id$|mobile|phone|pass_number)/.test(k)
              ? r[k]
              : String(r[k]),
        type: typeof r[k] === 'number' && !/(^id$|_id$|mobile|phone|pass_number)/.test(k) ? Number : String,
      })),
    ),
  ];
  const file = await writeExcelFile(data, { sheet: timezone.slice(0, 31).replaceAll('/', '-') }).toBuffer();
  res
    .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    .attachment(`${kind}.xlsx`)
    .send(file);
}
export function mountReports(router, providerRouter) {
  router.get(
    '/admin/editions/:eventId/reports/:file',
    wrap(async (req, res) => {
      const [kind, format] = String(req.params.file).split('.');
      await sendReport(res, await reportRows(req.params.eventId, kind, req.query), kind, format);
    }),
  );
  providerRouter.get(
    '/editions/:eventId/companies/:organisationId/reports/:file',
    wrap(async (req, res) => {
      await withOperationsConnection((db) =>
        ownCompany(db, req.operationsActor, req.params.eventId, req.params.organisationId),
      );
      const [kind, format] = String(req.params.file).split('.');
      await sendReport(
        res,
        await reportRows(req.params.eventId, kind, req.query, id(req.params.organisationId)),
        kind,
        format,
      );
    }),
  );
}

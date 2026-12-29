import { withOperationsConnection } from './db.js';
import { eventDateKey, operationError } from './policy.js';

const manualMethods = "('neft','rtgs','bank_transfer','cash','cheque','upi','other')";
const registrationType = `CASE WHEN o.total_paise=0 THEN 'complimentary' WHEN o.payment_method IN ${manualMethods} THEN 'manual' ELSE 'paid' END`;
const needsImport = `(EXISTS(SELECT 1 FROM order_attendees a WHERE a.order_id=o.id AND NOT EXISTS(SELECT 1 FROM ops_participants op WHERE op.event_id=? AND op.legacy_attendee_id=a.id)) OR EXISTS(SELECT 1 FROM digital_passes d WHERE d.order_id=o.id AND NOT EXISTS(SELECT 1 FROM ops_passes ps WHERE ps.event_id=? AND ps.legacy_pass_id=d.id)))`;

export async function registrationImportCandidates(eventId, input) {
  if (!Number.isSafeInteger(eventId) || eventId < 1) throw operationError(422, 'Select a valid edition.');
  const status = String(input.status || 'paid'),
    type = String(input.type || 'all'),
    progress = String(input.progress || 'needed');
  if (
    !['all', 'pending', 'payment_created', 'paid', 'failed', 'cancelled', 'refunded'].includes(status) ||
    !['all', 'paid', 'manual', 'complimentary'].includes(type) ||
    !['all', 'needed', 'imported'].includes(progress)
  )
    throw operationError(422, 'Choose valid registration filters.');
  const page = Number(input.page || 1),
    size = 25;
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000)
    throw operationError(422, 'Choose a valid page.');
  const q = String(input.q || '')
    .trim()
    .slice(0, 120);
  return withOperationsConnection(async (db) => {
    const [[event]] = await db.execute('SELECT forum,starts_at,timezone FROM ops_event_editions WHERE id=?', [
      eventId,
    ]);
    if (!event) throw operationError(404, 'Edition not found.');
    const year = eventDateKey(event.starts_at, event.timezone).slice(0, 4),
      pattern = `${event.forum === 'south' ? 'RJSF' : 'RJIF'}-${year}-%`;
    // Legacy orders do not have an edition/year column. Only issued pass numbers reliably identify their edition.
    const where = [
      "p.kind='delegate_pass'",
      'p.forum=?',
      'o.archived_at IS NULL',
      'EXISTS(SELECT 1 FROM order_attendees a WHERE a.order_id=o.id)',
      'EXISTS(SELECT 1 FROM digital_passes d WHERE d.order_id=o.id AND d.pass_number LIKE ?)',
      'NOT EXISTS(SELECT 1 FROM digital_passes d WHERE d.order_id=o.id AND d.pass_number NOT LIKE ?)',
    ];
    const values = [event.forum, pattern, pattern];
    if (status !== 'all') {
      where.push('o.status=?');
      values.push(status);
    }
    if (type !== 'all') {
      where.push(`(${registrationType})=?`);
      values.push(type);
    }
    if (progress !== 'all') {
      where.push(`${progress === 'imported' ? 'NOT ' : ''}${needsImport}`);
      values.push(eventId, eventId);
    }
    if (q) {
      const term = `%${q.replace(/[!%_]/g, '!$&')}%`;
      where.push(
        `(CAST(o.id AS CHAR)=? OR o.public_id=? OR o.customer_name LIKE ? ESCAPE '!' OR o.company LIKE ? ESCAPE '!' OR o.email LIKE ? ESCAPE '!' OR o.phone LIKE ? ESCAPE '!' OR EXISTS(SELECT 1 FROM order_attendees a WHERE a.order_id=o.id AND (a.full_name LIKE ? ESCAPE '!' OR a.email LIKE ? ESCAPE '!' OR a.phone LIKE ? ESCAPE '!')) OR EXISTS(SELECT 1 FROM digital_passes d WHERE d.order_id=o.id AND d.pass_number LIKE ? ESCAPE '!'))`,
      );
      values.push(q, q, ...Array(8).fill(term));
    }
    const from = `FROM commerce_orders o JOIN commerce_products p ON p.id=o.product_id WHERE ${where.join(' AND ')}`;
    const [[count]] = await db.execute(`SELECT COUNT(*) AS total ${from}`, values);
    if (input.selection === 'all') {
      const [rows] = await db.execute(
        `SELECT o.id ${from} AND NOT EXISTS(SELECT 1 FROM digital_passes d LEFT JOIN order_attendees a ON a.id=d.attendee_id AND a.order_id=o.id WHERE d.order_id=o.id AND a.id IS NULL) ORDER BY o.id DESC LIMIT 501`,
        values,
      );
      if (rows.length > 500)
        throw operationError(
          422,
          'More than 500 registrations match. Narrow the filters and import in batches.',
        );
      return { ids: rows.map((row) => row.id), total: Number(count.total) };
    }
    const [items] = await db.execute(
      `SELECT o.id,o.public_id,o.customer_name,o.company,o.email,o.phone,o.status,o.complimentary_approval,p.name AS product_name,(${registrationType}) AS registration_type,
      (SELECT COUNT(*) FROM order_attendees a WHERE a.order_id=o.id) AS attendee_count,
      (SELECT COUNT(*) FROM order_attendees a JOIN ops_participants op ON op.legacy_attendee_id=a.id AND op.event_id=? WHERE a.order_id=o.id) AS imported_count,
      ${needsImport} AS needs_import,
      EXISTS(SELECT 1 FROM digital_passes d LEFT JOIN order_attendees a ON a.id=d.attendee_id AND a.order_id=o.id WHERE d.order_id=o.id AND a.id IS NULL) AS blocked
      ${from} ORDER BY o.id DESC LIMIT ${size} OFFSET ${(page - 1) * size}`,
      [eventId, eventId, eventId, ...values],
    );
    if (items.length) {
      const [attendees] = await db.execute(
        `SELECT order_id,full_name FROM order_attendees WHERE order_id IN (${items.map(() => '?').join(',')}) ORDER BY attendee_number,id`,
        items.map((row) => row.id),
      );
      const names = new Map();
      for (const row of attendees) {
        if (!names.has(row.order_id)) names.set(row.order_id, []);
        names.get(row.order_id).push(row.full_name);
      }
      for (const row of items) {
        row.attendee_names = names.get(row.id) || [];
        row.blocked = Boolean(row.blocked);
        row.needs_import = Boolean(row.needs_import);
      }
    }
    return { items, total: Number(count.total), page, page_size: size, event_year: year };
  });
}

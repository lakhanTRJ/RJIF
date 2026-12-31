import { operationsQuery as sql } from './db.js';
import { operationError } from './policy.js';
const fail = (message) => {
  throw operationError(422, message);
};
export async function assignmentCandidates(eventId, input) {
  if (!Number.isSafeInteger(eventId) || eventId < 1) fail('Choose a valid edition.');
  const q = String(input.q || '').trim(),
    manager = String(input.manager || 'unassigned'),
    approval = String(input.approval || 'all'),
    type = String(input.type || 'all'),
    page = Number(input.page || 1),
    size = 30;
  if (q.length > 120 || !Number.isSafeInteger(page) || page < 1 || page > 100000)
    fail('Use a search within 120 characters and a valid page.');
  if (
    !['all', 'pending', 'approved', 'revoked'].includes(approval) ||
    !['all', 'paid', 'complimentary', 'manual'].includes(type)
  )
    fail('Choose valid delegate filters.');
  if (
    !['all', 'unassigned'].includes(manager) &&
    (!Number.isSafeInteger(Number(manager)) || Number(manager) < 1)
  )
    fail('Choose a valid relationship manager filter.');
  if (!(await sql('SELECT id FROM ops_event_editions WHERE id=?', [eventId])).length)
    throw operationError(404, 'Edition not found.');
  const where = ['p.event_id=?', "p.category='delegate'"],
    values = [eventId];
  if (manager === 'unassigned') where.push('a.manager_user_id IS NULL');
  else if (manager !== 'all') {
    where.push('a.manager_user_id=?');
    values.push(Number(manager));
  }
  if (approval !== 'all') {
    where.push('p.approval_status=?');
    values.push(approval);
  }
  if (type !== 'all') {
    where.push('p.registration_type=?');
    values.push(type);
  }
  if (q) {
    const term = `%${q.replace(/[!%_]/g, '!$&')}%`;
    where.push(
      "(p.full_name LIKE ? ESCAPE '!' OR p.company LIKE ? ESCAPE '!' OR p.email LIKE ? ESCAPE '!' OR p.mobile LIKE ? ESCAPE '!' OR p.whatsapp LIKE ? ESCAPE '!' OR p.city LIKE ? ESCAPE '!' OR EXISTS(SELECT 1 FROM ops_passes ps WHERE ps.participant_id=p.id AND ps.pass_number LIKE ? ESCAPE '!'))",
    );
    values.push(...Array(7).fill(term));
  }
  const from = `FROM ops_participants p LEFT JOIN ops_rm_assignments a ON a.participant_id=p.id WHERE ${where.join(' AND ')}`;
  const [count] = await sql(`SELECT COUNT(*) AS total ${from}`, values);
  if (input.selection === 'all') {
    const items = await sql(
      `SELECT p.id,a.manager_user_id ${from} ORDER BY p.full_name,p.id LIMIT 501`,
      values,
    );
    if (items.length > 500) fail('More than 500 delegates match. Narrow your filters and assign in batches.');
    return { items, total: Number(count.total) };
  }
  const rows = await sql(
    `SELECT p.id,p.full_name,p.company,p.email,p.mobile,p.city,p.registration_type,p.approval_status,a.manager_user_id,u.email AS manager_email,JSON_UNQUOTE(JSON_EXTRACT(sm.profile,'$.full_name')) AS manager_name FROM ops_participants p LEFT JOIN ops_rm_assignments a ON a.participant_id=p.id LEFT JOIN admin_users u ON u.id=a.manager_user_id LEFT JOIN ops_staff_memberships sm ON sm.event_id=p.event_id AND sm.admin_user_id=a.manager_user_id WHERE ${where.join(' AND ')} ORDER BY p.full_name,p.id LIMIT ${size} OFFSET ${(page - 1) * size}`,
    values,
  );
  return { items: rows, total: Number(count.total), page, page_size: size };
}

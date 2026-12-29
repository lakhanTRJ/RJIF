import crypto from 'node:crypto';
import { withOperationsConnection } from './db.js';
import { operationError, eventDateKey } from './policy.js';
export const fail = (status, message) => {
  throw operationError(status, message);
};
export const id = (value) => {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1) fail(422, 'Choose a valid record.');
  return n;
};
export const capacityValue = (value) => {
  if (value === null) return null;
  const n = id(value);
  if (n > 65535) fail(422, 'Capacity must be 1 to 65,535 or unlimited.');
  return n;
};
export const json = (value) => (typeof value === 'string' ? JSON.parse(value) : value);
export const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res, next);
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    if (e.code === 'ER_DUP_ENTRY')
      return res.status(409).json({ error: 'A conflicting record already exists.' });
    next(e);
  }
};
export async function audit(db, actor, eventId, action, type, entityId, details = {}, reason = null) {
  await db.execute(
    'INSERT INTO ops_audit_log(event_id,admin_user_id,provider_account_id,action,entity_type,entity_id,details,reason) VALUES (?,?,?,?,?,?,?,?)',
    [
      eventId,
      actor.kind === 'provider' ? null : actor.id,
      actor.kind === 'provider' ? actor.id : null,
      action,
      type,
      String(entityId),
      JSON.stringify(details),
      reason,
    ],
  );
}
export async function transaction(fn) {
  return withOperationsConnection(async (db) => {
    await db.beginTransaction();
    try {
      const result = await fn(db);
      await db.commit();
      return result;
    } catch (e) {
      await db.rollback();
      throw e;
    }
  });
}
export async function liveEdition(db, eventId, { live = true } = {}) {
  const [[edition]] = await db.execute(
    'SELECT *,UTC_TIMESTAMP(3) AS operation_now FROM ops_event_editions WHERE id=? FOR UPDATE',
    [id(eventId)],
  );
  if (!edition) fail(404, 'Edition not found.');
  if (live) {
    if (!edition.ops_enabled || edition.status !== 'open')
      fail(409, 'Event operations are not open for this edition.');
    if (edition.operation_now < edition.starts_at || edition.operation_now > edition.ends_at)
      fail(409, 'The event is outside its operating dates.');
    const [days] = await db.execute('SELECT * FROM ops_event_days WHERE event_id=?', [edition.id]);
    if (!days.some((day) => edition.operation_now >= day.opens_at && edition.operation_now <= day.closes_at))
      fail(409, 'The event is outside its configured operating hours.');
  }
  return edition;
}
// One short edition-row transaction lock is the initial correctness boundary. It
// serialises cross-booth auto-completion and capacity changes without deadlocks.
// Stress-test before replacing this with finer activity/capacity anchors.
export async function operation(eventId, actor, operationName, key, payload, fn, { live = true } = {}) {
  if (typeof key !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(key))
    fail(422, 'A UUID request key is required.');
  const hash = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex'),
    actorKey = `${actor.kind || 'staff'}:${actor.id}`;
  return transaction(async (db) => {
    const edition = await liveEdition(db, eventId, { live: false });
    const [[prior]] = await db.execute(
      'SELECT payload_hash,response FROM ops_request_results WHERE event_id=? AND actor_key=? AND operation=? AND request_key=?',
      [edition.id, actorKey, operationName, key],
    );
    if (prior) {
      if (prior.payload_hash !== hash) fail(409, 'This request key was already used for a different action.');
      return json(prior.response);
    }
    // Validate state after the replay check: retries never create new activity.
    if (live) await liveEdition(db, eventId);
    const result = await fn(db, edition);
    await db.execute(
      'INSERT INTO ops_request_results(event_id,actor_key,operation,request_key,payload_hash,response) VALUES (?,?,?,?,?,?)',
      [edition.id, actorKey, operationName, key, hash, JSON.stringify(result)],
    );
    return result;
  });
}
export async function movement(
  db,
  edition,
  participant,
  actor,
  direction,
  { source = 'gate', gateId = null, correctionOf = null, reason = null } = {},
) {
  if (!['in', 'out'].includes(direction)) fail(422, 'Choose check-in or check-out.');
  await db.execute(
    'INSERT INTO ops_presence(participant_id,event_id) VALUES (?,?) ON DUPLICATE KEY UPDATE participant_id=VALUES(participant_id)',
    [participant.id, edition.id],
  );
  const [[presence]] = await db.execute(
    'SELECT is_inside FROM ops_presence WHERE participant_id=? FOR UPDATE',
    [participant.id],
  );
  if (direction === 'in' && presence.is_inside) return { result: 'already_inside' };
  if (direction === 'out' && !presence.is_inside) fail(409, 'This participant is not currently inside.');
  const [made] = await db.execute(
    'INSERT INTO ops_attendance_movements(participant_id,event_id,direction,source,event_date,occurred_at,gate_id,admin_user_id,operator_membership_id,correction_of,reason) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    [
      participant.id,
      edition.id,
      direction,
      source,
      eventDateKey(edition.operation_now, edition.timezone),
      edition.operation_now,
      gateId,
      actor.kind === 'provider' ? null : actor.id,
      actor.membershipId || null,
      correctionOf,
      reason,
    ],
  );
  await db.execute('UPDATE ops_presence SET is_inside=?,last_movement_at=? WHERE participant_id=?', [
    direction === 'in' ? 1 : 0,
    edition.operation_now,
    participant.id,
  ]);
  return { result: direction === 'in' ? 'checked_in' : 'checked_out', movement_id: made.insertId };
}

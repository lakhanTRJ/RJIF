import { pool } from './db.js';
import { requireCsrf } from './security.js';
import { defaultPassLabel, normalisePassLabel, participantPassLabel, savePassLabel } from './passLabels.js';
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const id = (value) => {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1) fail(422, 'Choose a valid participant.');
  return n;
};
const wrap = (fn) => async (req, res, next) => {
  let db;
  try {
    db = await pool.getConnection();
    await fn(req, res, db);
  } catch (error) {
    if (db) await db.rollback();
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  } finally {
    if (db) db.release();
  }
};
async function legacyOrder(db, orderId) {
  const [[order]] = await db.execute(
    "SELECT o.id FROM commerce_orders o JOIN commerce_products p ON p.id=o.product_id WHERE o.id=? AND p.kind='delegate_pass' AND o.archived_at IS NULL",
    [orderId],
  );
  if (!order) fail(404, 'Delegate registration not found.');
}
export function mountLegacyPassLabelAdmin(router, admin, csrf) {
  router.get(
    '/registrations/:id/pass-labels',
    admin,
    wrap(async (req, res, db) => {
      const orderId = id(req.params.id);
      await legacyOrder(db, orderId);
      const [items] = await db.execute(
        "SELECT a.id,a.full_name,COALESCE(l.label,'Delegate') AS label FROM order_attendees a LEFT JOIN participant_pass_labels l ON l.legacy_attendee_id=a.id WHERE a.order_id=? ORDER BY a.attendee_number",
        [orderId],
      );
      res.json({ items: items.map((row) => ({ ...row, default_label: 'Delegate' })) });
    }),
  );
  router.put(
    '/registrations/:id/attendees/:attendeeId/pass-label',
    admin,
    csrf,
    wrap(async (req, res, db) => {
      const orderId = id(req.params.id),
        attendeeId = id(req.params.attendeeId),
        label = normalisePassLabel(req.body.label);
      await db.beginTransaction();
      await legacyOrder(db, orderId);
      const [[attendee]] = await db.execute(
        'SELECT id FROM order_attendees WHERE id=? AND order_id=? FOR UPDATE',
        [attendeeId, orderId],
      );
      if (!attendee) fail(404, 'Attendee not found in this registration.');
      await savePassLabel(
        db,
        { legacy_attendee_id: attendee.id },
        label,
        req.session.adminId,
        req.body.original_label,
      );
      await db.commit();
      res.json({ label });
    }),
  );
}
export function mountOperationsPassLabelAdmin(router) {
  router.get(
    '/admin/participants/:id/pass-label',
    wrap(async (req, res, db) => {
      const [[participant]] = await db.execute('SELECT * FROM ops_participants WHERE id=?', [
        id(req.params.id),
      ]);
      if (!participant) fail(404, 'Participant not found.');
      res.json({
        label: await participantPassLabel(db, participant),
        default_label: defaultPassLabel(participant),
        full_name: participant.full_name,
      });
    }),
  );
  router.put(
    '/admin/participants/:id/pass-label',
    requireCsrf,
    wrap(async (req, res, db) => {
      const label = normalisePassLabel(req.body.label);
      await db.beginTransaction();
      const [[participant]] = await db.execute('SELECT * FROM ops_participants WHERE id=? FOR UPDATE', [
        id(req.params.id),
      ]);
      if (!participant) fail(404, 'Participant not found.');
      await savePassLabel(db, participant, label, req.operationsActor.id, req.body.original_label);
      await db.commit();
      res.json({ label });
    }),
  );
}

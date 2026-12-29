import { pool } from './db.js';
const fail = (status, message) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};
function orderId(value) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) fail(422, 'Select a valid registration.');
  return id;
}
export function mountRegistrationNames(router, requireAdministrator, requireCsrf) {
  router.get('/registrations/:id/delegate-names', requireAdministrator, async (req, res, next) => {
    try {
      const id = orderId(req.params.id);
      const [[order]] = await pool.execute(
        "SELECT o.id,o.customer_name,o.company,o.status FROM commerce_orders o JOIN commerce_products p ON p.id=o.product_id WHERE o.id=? AND p.kind='delegate_pass' AND o.archived_at IS NULL",
        [id],
      );
      if (!order) fail(404, 'Delegate registration not found.');
      const [attendees] = await pool.execute(
        'SELECT id,attendee_number,full_name,email FROM order_attendees WHERE order_id=? ORDER BY attendee_number',
        [id],
      );
      res.json({ ...order, attendees });
    } catch (error) {
      if (error.status) return res.status(error.status).json({ error: error.message });
      next(error);
    }
  });
  router.put(
    '/registrations/:id/delegate-names',
    requireAdministrator,
    requireCsrf,
    async (req, res, next) => {
      let db;
      try {
        const id = orderId(req.params.id),
          input = req.body.attendees,
          reason = String(req.body.reason || '').trim();
        if (!reason || reason.length > 500) fail(422, 'Enter a correction reason within 500 characters.');
        if (!Array.isArray(input) || !input.length || input.length > 500)
          fail(422, 'Choose between 1 and 500 attendees.');
        const changes = input
          .map((row) => {
            if (
              !row ||
              !Number.isSafeInteger(row.id) ||
              row.id < 1 ||
              typeof row.full_name !== 'string' ||
              typeof row.original_name !== 'string'
            )
              fail(422, 'Choose valid attendees and names.');
            const name = row.full_name.trim();
            if (
              !name ||
              name.length > 255 ||
              Array.from(name).some((letter) => letter.charCodeAt(0) < 32 || letter.charCodeAt(0) === 127)
            )
              fail(422, 'Enter a delegate name within 255 characters without control characters.');
            return { id: row.id, name, original: row.original_name };
          })
          .sort((a, b) => a.id - b.id);
        if (new Set(changes.map((row) => row.id)).size !== changes.length)
          fail(422, 'Each attendee can be edited only once.');
        db = await pool.getConnection();
        await db.beginTransaction();
        const [[order]] = await db.execute(
          "SELECT o.id,o.customer_name FROM commerce_orders o JOIN commerce_products p ON p.id=o.product_id WHERE o.id=? AND p.kind='delegate_pass' AND o.archived_at IS NULL FOR UPDATE",
          [id],
        );
        if (!order) fail(404, 'Delegate registration not found.');
        const [rows] = await db.execute(
          'SELECT id,full_name FROM order_attendees WHERE order_id=? ORDER BY id FOR UPDATE',
          [id],
        );
        const names = new Map(rows.map((row) => [row.id, row.full_name]));
        for (const row of changes) {
          if (!names.has(row.id))
            fail(422, 'An attendee does not belong to this registration. Reload the list.');
          if (names.get(row.id) !== row.original)
            fail(409, 'A delegate name changed since you opened this form. Reload before saving.');
        }
        const [operations] = await db.execute(
          "SELECT id FROM schema_migrations WHERE id='039_operations_participants.sql'",
        );
        const edited = [];
        for (const row of changes) {
          if (row.name === row.original) continue;
          await db.execute('UPDATE order_attendees SET full_name=? WHERE id=? AND order_id=?', [
            row.name,
            row.id,
            id,
          ]);
          if (operations.length) {
            const [linked] = await db.execute(
              'SELECT id,event_id FROM ops_participants WHERE legacy_attendee_id=? ORDER BY id FOR UPDATE',
              [row.id],
            );
            for (const p of linked) {
              await db.execute(
                'UPDATE ops_participants SET full_name=?,updated_at=UTC_TIMESTAMP(3) WHERE id=?',
                [row.name, p.id],
              );
              await db.execute(
                "INSERT INTO ops_audit_log(event_id,admin_user_id,action,entity_type,entity_id,details) VALUES (?,?,'delegate_name_corrected','participant',?,?)",
                [
                  p.event_id,
                  req.session.adminId,
                  String(p.id),
                  JSON.stringify({ source_order_id: id, source_attendee_id: row.id, reason }),
                ],
              );
            }
          }
          edited.push({ attendee_id: row.id, previous_name: row.original, full_name: row.name });
        }
        if (edited.length)
          await db.execute(
            "INSERT INTO admin_audit_log(admin_user_id,action,entity_type,entity_id,metadata) VALUES (?,'correct_delegate_names','commerce_order',?,?)",
            [req.session.adminId, String(id), JSON.stringify({ reason, attendees: edited })],
          );
        await db.commit();
        res.json({ ok: true, updated: edited.length });
      } catch (error) {
        if (db) await db.rollback();
        if (error.status) return res.status(error.status).json({ error: error.message });
        if (['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(error.code))
          return res.status(409).json({ error: 'Another update is in progress. Reload and try again.' });
        next(error);
      } finally {
        if (db) db.release();
      }
    },
  );
}

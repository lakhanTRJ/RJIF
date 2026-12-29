import { pool, query } from './db.js';
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const recordId = (value) => {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1) fail(422, 'Choose a valid registration or person.');
  return n;
};
async function lockOrder(db, orderId) {
  const [[order]] = await db.execute(
    "SELECT o.id FROM commerce_orders o JOIN commerce_products p ON p.id=o.product_id WHERE o.id=? AND p.kind='delegate_pass' AND o.archived_at IS NULL FOR UPDATE",
    [orderId],
  );
  if (!order) fail(404, 'Delegate registration not found.');
}
async function assign(db, orderId, person, actor) {
  const [[before]] = await db.execute(
    'SELECT coordinator_id FROM registration_coordination WHERE order_id=? FOR UPDATE',
    [orderId],
  );
  if (person)
    await db.execute(
      'INSERT INTO registration_coordination(order_id,coordinator_id,assigned_by) VALUES (?,?,?) ON DUPLICATE KEY UPDATE coordinator_id=VALUES(coordinator_id),assigned_by=VALUES(assigned_by)',
      [orderId, person.id, actor],
    );
  else await db.execute('DELETE FROM registration_coordination WHERE order_id=?', [orderId]);
  if (Number(before?.coordinator_id || 0) !== Number(person?.id || 0))
    await db.execute(
      "INSERT INTO admin_audit_log(admin_user_id,action,entity_type,entity_id,metadata) VALUES (?,'registration_coordinator_assigned','commerce_order',?,?)",
      [
        actor,
        String(orderId),
        JSON.stringify({
          previous_coordinator_id: before?.coordinator_id || null,
          coordinator_id: person?.id || null,
        }),
      ],
    );
  return { coordinator_id: person?.id || null, coordinator_name: person?.name || null };
}
export function mountRegistrationCoordinators(router, admin, csrf) {
  router.get('/registration-coordinators', admin, async (req, res, next) => {
    try {
      res.json(await query('SELECT id,name FROM registration_coordinators ORDER BY name,id'));
    } catch (error) {
      next(error);
    }
  });
  router.post('/registration-coordinators', admin, csrf, async (req, res, next) => {
    let db;
    try {
      if (typeof req.body.name !== 'string') fail(422, 'Enter the person name.');
      const raw = req.body.name;
      if (Array.from(raw).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127))
        fail(422, 'Enter a name without control characters.');
      const name = raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
      if (!name || name.length > 160) fail(422, 'Enter a person name within 160 characters.');
      const orderId = req.body.order_id === undefined ? null : recordId(req.body.order_id);
      db = await pool.getConnection();
      await db.beginTransaction();
      if (orderId) await lockOrder(db, orderId);
      const [created] = await db.execute(
        'INSERT INTO registration_coordinators(name,name_key,created_by) VALUES (?,?,?)',
        [name, name.toLowerCase(), req.session.adminId],
      );
      const person = { id: created.insertId, name };
      await db.execute(
        "INSERT INTO admin_audit_log(admin_user_id,action,entity_type,entity_id,metadata) VALUES (?,'registration_coordinator_created','registration_coordinator',?,?)",
        [req.session.adminId, String(person.id), JSON.stringify({ name })],
      );
      const assigned = orderId ? await assign(db, orderId, person, req.session.adminId) : {};
      await db.commit();
      res.status(201).json({ person, ...assigned });
    } catch (error) {
      if (db) await db.rollback();
      if (error.code === 'ER_DUP_ENTRY')
        return res.status(409).json({ error: 'This person already exists. Select them from the dropdown.' });
      if (error.status) return res.status(error.status).json({ error: error.message });
      next(error);
    } finally {
      if (db) db.release();
    }
  });
  router.put('/registrations/:id/coordinator', admin, csrf, async (req, res, next) => {
    let db;
    try {
      const orderId = recordId(req.params.id),
        personId = req.body.coordinator_id === null ? null : recordId(req.body.coordinator_id);
      db = await pool.getConnection();
      await db.beginTransaction();
      await lockOrder(db, orderId);
      let person = null;
      if (personId) {
        const [[found]] = await db.execute('SELECT id,name FROM registration_coordinators WHERE id=?', [
          personId,
        ]);
        if (!found) fail(422, 'Choose an existing person.');
        person = found;
      }
      const assigned = await assign(db, orderId, person, req.session.adminId);
      await db.commit();
      res.json(assigned);
    } catch (error) {
      if (db) await db.rollback();
      if (error.status) return res.status(error.status).json({ error: error.message });
      next(error);
    } finally {
      if (db) db.release();
    }
  });
}

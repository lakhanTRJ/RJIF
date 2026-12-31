import { assignmentCandidates } from './assignmentCandidates.js';
import { createAccountGrant, queueNotification } from './notifications.js';
import { json } from './transactions.js';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { requireCsrf } from '../security.js';
import { operationsQuery, withOperationsConnection } from './db.js';
import { operationError } from './policy.js';
const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    if (e.code === 'ER_DUP_ENTRY')
      return res.status(409).json({ error: 'This email or membership already exists.' });
    next(e);
  }
};
const fail = (status, message) => {
  throw operationError(status, message);
};
const positiveId = (value) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) fail(422, 'Choose a valid record.');
  return id;
};
export function mountManagers(router) {
  router.get(
    '/admin/editions/:eventId/assignment-candidates',
    wrap(async (req, res) => {
      res.json(await assignmentCandidates(positiveId(req.params.eventId), req.query));
    }),
  );
  router.get(
    '/rm/editions',
    wrap(async (req, res) =>
      res.json(
        await operationsQuery(
          'SELECT e.* FROM ops_event_editions e JOIN ops_staff_memberships m ON m.event_id=e.id WHERE m.admin_user_id=? AND m.is_active=1 ORDER BY e.starts_at DESC',
          [req.operationsActor.id],
        ),
      ),
    ),
  );
  router.get(
    '/admin/editions/:eventId/managers',
    wrap(async (req, res) =>
      res.json(
        await operationsQuery(
          `SELECT u.id,u.email,u.is_active AS account_active,m.is_active,m.can_edit_delegates,m.profile,(SELECT COUNT(*) FROM ops_rm_assignments a WHERE a.event_id=m.event_id AND a.manager_user_id=u.id) AS assigned_count FROM ops_staff_memberships m JOIN admin_users u ON u.id=m.admin_user_id WHERE m.event_id=? AND u.role='relationship_manager' ORDER BY u.email`,
          [positiveId(req.params.eventId)],
        ).then((rows) => rows.map((row) => ({ ...row, profile: json(row.profile) || {} }))),
      ),
    ),
  );
  router.post(
    '/admin/editions/:eventId/managers',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = positiveId(req.params.eventId),
        email = String(req.body.email || '')
          .trim()
          .toLowerCase();
      const profile = {
        full_name: String(req.body.full_name || '').trim(),
        mobile: String(req.body.mobile || '').trim(),
      };
      if (
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        email.length > 255 ||
        !profile.full_name ||
        profile.full_name.length > 255 ||
        profile.mobile.length > 40
      )
        fail(422, 'Enter a name, valid email and contact details.');
      const hash = await bcrypt.hash(crypto.randomBytes(32).toString('base64url'), 12);
      const id = await withOperationsConnection(async (db) => {
        await db.beginTransaction();
        try {
          const [[event]] = await db.execute('SELECT id FROM ops_event_editions WHERE id=? FOR UPDATE', [
            eventId,
          ]);
          if (!event) fail(404, 'Edition not found.');
          const [[existing]] = await db.execute('SELECT id,role FROM admin_users WHERE email=? FOR UPDATE', [
            email,
          ]);
          let id;
          if (existing) {
            if (existing.role !== 'relationship_manager')
              fail(409, 'That email belongs to another staff role.');
            id = existing.id;
          } else {
            const [made] = await db.execute(
              "INSERT INTO admin_users(email,password_hash,role,is_active) VALUES (?,?,'relationship_manager',0)",
              [email, hash],
            );
            id = made.insertId;
          }
          await db.execute(
            'INSERT INTO ops_staff_memberships(event_id,admin_user_id,can_edit_delegates,profile) VALUES (?,?,?,?)',
            [eventId, id, req.body.can_edit_delegates === true ? 1 : 0, JSON.stringify(profile)],
          );
          await db.execute(
            "INSERT INTO ops_audit_log(event_id,admin_user_id,action,entity_type,entity_id,details) VALUES (?,?,'manager_added','staff',?,?)",
            [
              eventId,
              req.operationsActor.id,
              String(id),
              JSON.stringify({ existing_account: Boolean(existing) }),
            ],
          );
          if (!existing) await createAccountGrant(db, eventId, 'staff', id, req.operationsActor.id);
          await db.commit();
          return id;
        } catch (e) {
          await db.rollback();
          throw e;
        }
      });
      res.status(201).json({ id });
    }),
  );
  router.put(
    '/admin/editions/:eventId/managers/:id',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = positiveId(req.params.eventId),
        id = positiveId(req.params.id);
      if (typeof req.body.is_active !== 'boolean' || typeof req.body.can_edit_delegates !== 'boolean')
        fail(422, 'Specify account status and editing permissions.');
      const profile = {
        full_name: String(req.body.full_name || '').trim(),
        mobile: String(req.body.mobile || '').trim(),
      };
      if (!profile.full_name || profile.full_name.length > 255 || profile.mobile.length > 40)
        fail(422, 'Enter valid contact details.');
      await withOperationsConnection(async (db) => {
        await db.beginTransaction();
        try {
          const [[u]] = await db.execute(
            "SELECT id FROM admin_users WHERE id=? AND role='relationship_manager' FOR UPDATE",
            [id],
          );
          if (!u) fail(404, 'Manager not found.');
          const [changed] = await db.execute(
            'UPDATE ops_staff_memberships SET is_active=?,can_edit_delegates=?,profile=? WHERE event_id=? AND admin_user_id=?',
            [
              req.body.is_active ? 1 : 0,
              req.body.can_edit_delegates ? 1 : 0,
              JSON.stringify(profile),
              eventId,
              id,
            ],
          );
          if (!changed.affectedRows) fail(404, 'Membership not found.');
          // Deactivation is edition-specific. Global account disabling remains an explicit separate operation.
          await db.execute(
            "INSERT INTO ops_audit_log(event_id,admin_user_id,action,entity_type,entity_id,details) VALUES (?,?,'manager_permissions_changed','staff',?,?)",
            [
              eventId,
              req.operationsActor.id,
              String(id),
              JSON.stringify({
                is_active: req.body.is_active,
                can_edit_delegates: req.body.can_edit_delegates,
              }),
            ],
          );
          await db.commit();
        } catch (e) {
          await db.rollback();
          throw e;
        }
      });
      res.json({ ok: true });
    }),
  );
  router.post(
    '/admin/editions/:eventId/assignments',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = positiveId(req.params.eventId),
        managerId = req.body.manager_user_id === null ? null : positiveId(req.body.manager_user_id);
      if (
        !Array.isArray(req.body.participant_ids) ||
        !req.body.participant_ids.length ||
        req.body.participant_ids.length > 500
      )
        fail(422, 'Select 1 to 500 delegates.');
      const ids = [...new Set(req.body.participant_ids.map(positiveId))].sort((a, b) => a - b),
        reason = String(req.body.reason || '').trim();
      if (!reason || reason.length > 1000) fail(422, 'Enter an assignment reason within 1000 characters.');
      let expected = null;
      if (req.body.expected_assignments !== undefined) {
        const snapshots = req.body.expected_assignments;
        if (!Array.isArray(snapshots) || snapshots.length !== ids.length)
          fail(422, 'Reload the delegate selection before assigning.');
        expected = new Map(
          snapshots.map((row) => [
            positiveId(row?.participant_id),
            row.manager_user_id === null ? null : positiveId(row.manager_user_id),
          ]),
        );
        if (expected.size !== ids.length || ids.some((id) => !expected.has(id)))
          fail(422, 'Reload the delegate selection before assigning.');
      }
      let changedCount = 0;

      await withOperationsConnection(async (db) => {
        await db.beginTransaction();
        try {
          // Edition lock serialises assignments against imports and membership changes.
          const [[event]] = await db.execute('SELECT id FROM ops_event_editions WHERE id=? FOR UPDATE', [
            eventId,
          ]);
          if (!event) fail(404, 'Edition not found.');
          if (managerId) {
            const [[manager]] = await db.execute(
              "SELECT m.id FROM ops_staff_memberships m JOIN admin_users u ON u.id=m.admin_user_id WHERE m.event_id=? AND m.admin_user_id=? AND m.is_active=1 AND u.is_active=1 AND u.role='relationship_manager' FOR UPDATE",
              [eventId, managerId],
            );
            if (!manager) fail(422, 'Choose an active manager assigned to this edition.');
          }
          const [delegates] = await db.execute(
            `SELECT p.id,a.manager_user_id FROM ops_participants p LEFT JOIN ops_rm_assignments a ON a.participant_id=p.id WHERE p.event_id=? AND p.category='delegate' AND p.id IN (${ids.map(() => '?').join(',')}) ORDER BY p.id FOR UPDATE`,
            [eventId, ...ids],
          );
          if (delegates.length !== ids.length)
            fail(422, 'Every delegate must belong to the selected edition.');
          if (
            expected &&
            delegates.some((row) => Number(row.manager_user_id || 0) !== Number(expected.get(row.id) || 0))
          )
            fail(409, 'Some delegate assignments changed. Refresh the list and select the delegates again.');
          for (const row of delegates) {
            if (Number(row.manager_user_id || 0) === Number(managerId || 0)) continue;
            changedCount++;
            await db.execute('DELETE FROM ops_rm_assignments WHERE participant_id=?', [row.id]);
            if (managerId)
              await db.execute(
                'INSERT INTO ops_rm_assignments(participant_id,event_id,manager_user_id,assigned_by) VALUES (?,?,?,?)',
                [row.id, eventId, managerId, req.operationsActor.id],
              );
            await db.execute(
              'INSERT INTO ops_assignment_history(participant_id,previous_manager_id,manager_user_id,assigned_by,reason) VALUES (?,?,?,?,?)',
              [row.id, row.manager_user_id || null, managerId, req.operationsActor.id, reason],
            );
          }
          await db.execute(
            "INSERT INTO ops_audit_log(event_id,admin_user_id,action,entity_type,entity_id,reason,details) VALUES (?,?,'delegates_assigned','assignment',?,?,?)",
            [
              eventId,
              req.operationsActor.id,
              crypto.randomUUID(),
              reason,
              JSON.stringify({ participant_ids: ids, manager_user_id: managerId }),
            ],
          );
          if (managerId && changedCount) {
            const [[manager]] = await db.execute('SELECT email FROM admin_users WHERE id=?', [managerId]);
            await queueNotification(db, eventId, 'assignment', 'email', manager.email, {
              name: 'Relationship manager',
              subject: 'India Forum: delegate assignments updated',
              text: `Your assigned delegates have been updated. Open your secure relationship manager portal: ${process.env.CLIENT_ORIGIN || 'http://localhost:5173'}/relationship-manager/`,
            });
          }
          await db.commit();
        } catch (e) {
          await db.rollback();
          throw e;
        }
      });
      res.json({ ok: true, count: ids.length, changed: changedCount });
    }),
  );
}

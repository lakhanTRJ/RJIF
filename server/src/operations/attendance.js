import { operationsQuery, withOperationsConnection } from './db.js';
import { requireOperationRole } from './policy.js';
import { wrap, fail, id, operation, movement, audit, json } from './transactions.js';
import { requireCsrf } from '../security.js';
import { resolvePass } from './passes.js';
export async function gateAccess(db, actor, eventId, gateId = null) {
  requireOperationRole(actor, ['administrator', 'event_staff']);
  if (actor.role === 'event_staff') {
    const [[membership]] = await db.execute(
      'SELECT gate_id FROM ops_staff_memberships WHERE event_id=? AND admin_user_id=? AND is_active=1',
      [id(eventId), actor.id],
    );
    if (!membership || (gateId && membership.gate_id && Number(gateId) !== membership.gate_id))
      fail(403, 'This event or gate is not assigned to you.');
  }
  if (gateId) {
    const [[gate]] = await db.execute('SELECT id FROM ops_gates WHERE id=? AND event_id=? AND is_active=1', [
      id(gateId),
      id(eventId),
    ]);
    if (!gate) fail(422, 'Choose an active gate in this edition.');
  }
}
export async function recordAttendance({ eventId, actor, credential, direction, gateId, requestKey }) {
  return operation(
    eventId,
    actor,
    'gate_movement',
    requestKey,
    { credential, direction, gate_id: Number(gateId) },
    async (db, edition) => {
      await gateAccess(db, actor, eventId, gateId);
      const { participant } = await resolvePass(db, eventId, credential, { allowManual: true, lock: true });
      const result = await movement(db, edition, participant, actor, direction, { gateId: id(gateId) });
      await audit(db, actor, eventId, 'attendance_scan', 'participant', participant.id, {
        direction,
        result: result.result,
        gate_id: Number(gateId),
      });
      return { ...result, participant_id: participant.id };
    },
  );
}
export function mountAttendance(router) {
  router.use(
    '/gate',
    wrap(async (req, res, next) => {
      requireOperationRole(req.operationsActor, ['administrator', 'event_staff']);
      next();
    }),
  );
  router.get(
    '/gate/editions',
    wrap(async (req, res) => {
      res.json(
        await operationsQuery(
          `SELECT e.* FROM ops_event_editions e WHERE ${req.operationsActor.role === 'administrator' ? '1=1' : 'EXISTS (SELECT 1 FROM ops_staff_memberships m WHERE m.event_id=e.id AND m.admin_user_id=? AND m.is_active=1)'} ORDER BY e.starts_at DESC`,
          req.operationsActor.role === 'administrator' ? [] : [req.operationsActor.id],
        ),
      );
    }),
  );
  router.get(
    '/gate/editions/:eventId/gates',
    wrap(async (req, res) => {
      await withOperationsConnection((db) => gateAccess(db, req.operationsActor, req.params.eventId));
      res.json(
        await operationsQuery(
          'SELECT id,name FROM ops_gates WHERE event_id=? AND is_active=1 ORDER BY name',
          [id(req.params.eventId)],
        ),
      );
    }),
  );
  router.get(
    '/gate/editions/:eventId/participants',
    wrap(async (req, res) => {
      await withOperationsConnection((db) => gateAccess(db, req.operationsActor, req.params.eventId));
      const search = String(req.query.q || '')
        .trim()
        .slice(0, 100);
      if (search.length < 2) return res.json([]);
      res.json(
        await operationsQuery(
          `SELECT p.id,p.full_name,p.company,p.designation,p.category,p.photo_asset_id,ps.pass_number,pr.is_inside FROM ops_participants p JOIN ops_valid_passes ps ON ps.participant_id=p.id LEFT JOIN ops_presence pr ON pr.participant_id=p.id WHERE p.event_id=? AND ps.status='active' AND (p.full_name LIKE ? OR p.company LIKE ? OR p.email LIKE ? OR p.mobile LIKE ? OR ps.pass_number LIKE ?) ORDER BY p.full_name LIMIT 30`,
          [id(req.params.eventId), ...Array(5).fill(`%${search}%`)],
        ),
      );
    }),
  );
  router.post(
    '/gate/preview',
    requireCsrf,
    wrap(async (req, res) => {
      const response = await withOperationsConnection(async (db) => {
        await gateAccess(db, req.operationsActor, req.body.event_id);
        const { pass, participant } = await resolvePass(db, req.body.event_id, req.body.credential, {
          allowManual: true,
        });
        const [[state]] = await db.execute('SELECT is_inside FROM ops_presence WHERE participant_id=?', [
          participant.id,
        ]);
        const [[manager]] = await db.execute(
          'SELECT u.email,m.profile FROM ops_rm_assignments a JOIN admin_users u ON u.id=a.manager_user_id JOIN ops_staff_memberships m ON m.event_id=a.event_id AND m.admin_user_id=u.id WHERE a.participant_id=? AND m.is_active=1 AND u.is_active=1',
          [participant.id],
        );
        return {
          participant: {
            id: participant.id,
            full_name: participant.full_name,
            company: participant.company,
            designation: participant.designation,
            category: participant.category,
            photo_asset_id: participant.photo_asset_id,
          },
          pass_number: pass.pass_number,
          is_inside: Boolean(state?.is_inside),
          manager: manager ? { ...manager, profile: json(manager.profile) || {} } : null,
        };
      });
      res.json(response);
    }),
  );
  router.post(
    '/gate/movements',
    requireCsrf,
    wrap(async (req, res) =>
      res.json(
        await recordAttendance({
          eventId: req.body.event_id,
          actor: req.operationsActor,
          credential: req.body.credential,
          direction: req.body.direction,
          gateId: req.body.gate_id,
          requestKey: req.body.request_key,
        }),
      ),
    ),
  );
  for (const role of ['admin', 'rm']) {
    router.get(
      `/${role}/editions/:eventId/attendance`,
      wrap(async (req, res) => {
        const eventId = id(req.params.eventId),
          manager = role === 'rm',
          where = manager
            ? ' AND EXISTS(SELECT 1 FROM ops_rm_assignments a JOIN ops_staff_memberships sm ON sm.event_id=a.event_id AND sm.admin_user_id=a.manager_user_id WHERE a.participant_id=p.id AND a.manager_user_id=? AND sm.is_active=1)'
            : '';
        const values = [eventId, ...(manager ? [req.operationsActor.id] : [])];
        const totals = await operationsQuery(
          `SELECT p.category,COUNT(*) AS registered,COALESCE(SUM(pr.is_inside=1),0) AS inside,COALESCE(SUM(EXISTS(SELECT 1 FROM ops_effective_attendance m WHERE m.participant_id=p.id AND m.direction='in')),0) AS unique_attendees,(SELECT COUNT(*) FROM ops_valid_passes ps JOIN ops_participants pp ON pp.id=ps.participant_id WHERE ps.event_id=p.event_id AND pp.category=p.category ${manager ? 'AND EXISTS(SELECT 1 FROM ops_rm_assignments a WHERE a.participant_id=pp.id AND a.manager_user_id=' + Number(req.operationsActor.id) + ')' : ''}) AS issued_passes FROM ops_participants p LEFT JOIN ops_presence pr ON pr.participant_id=p.id WHERE p.event_id=? ${where} GROUP BY p.event_id,p.category`,
          values,
        );
        const recent = await operationsQuery(
          `SELECT m.id,m.direction,m.source,m.occurred_at,m.event_date,p.full_name,p.company,p.category,g.name AS gate_name FROM ops_effective_attendance m JOIN ops_participants p ON p.id=m.participant_id LEFT JOIN ops_gates g ON g.id=m.gate_id WHERE p.event_id=? ${where} ORDER BY m.id DESC LIMIT 30`,
          values,
        );
        res.json({ categories: totals, recent });
      }),
    );
    router.get(
      `/${role}/participants/:id/activity`,
      wrap(async (req, res) => {
        const { participantAccess } = await import('./participants.js');
        const result = await withOperationsConnection(async (db) => {
          const p = await participantAccess(db, req.operationsActor, req.params.id);
          const [attendance] = await db.execute(
            'SELECT direction,source,occurred_at,event_date FROM ops_effective_attendance WHERE participant_id=? ORDER BY id DESC LIMIT 100',
            [p.id],
          );
          const [meetings] = await db.execute(
            'SELECT m.id,m.organisation_id,m.status,m.started_at,m.ended_at,m.duration_seconds,m.notes,o.name AS provider,b.booth_code FROM ops_meetings m JOIN ops_provider_organisations o ON o.id=m.organisation_id JOIN ops_booth_allocations b ON b.id=m.allocation_id WHERE m.participant_id=? ORDER BY m.id DESC LIMIT 100',
            [p.id],
          );
          const [[visited]] = await db.execute(
            "SELECT COUNT(DISTINCT organisation_id) AS total FROM ops_meetings WHERE participant_id=? AND status<>'cancelled'",
            [p.id],
          );
          return {
            attendance,
            meetings,
            providers_visited: Number(visited.total),
          };
        });
        res.json(result);
      }),
    );
  }
}

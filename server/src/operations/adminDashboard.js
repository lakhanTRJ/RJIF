import { requireCsrf } from '../security.js';
import { operationsQuery as sql } from './db.js';
import { wrap, id, fail, transaction, audit, json, movement, operation } from './transactions.js';
import { completeMeeting, feedbackInput, outcomeOptions } from './meetings.js';
const numericStats = (row) =>
  Object.fromEntries(Object.entries(row).map(([key, value]) => [key, value === null ? null : Number(value)]));
export function mountDashboard(router) {
  router.post(
    '/admin/editions/:eventId/attendance/adjustments',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        action = req.body.action,
        reason = String(req.body.reason || '').trim(),
        rawIds = req.body.movement_ids;
      if (
        !['void', 'reinstate'].includes(action) ||
        !reason ||
        reason.length > 1000 ||
        !Array.isArray(rawIds) ||
        !rawIds.length ||
        rawIds.length > 100
      )
        fail(422, 'Select 1 to 100 movements, an adjustment action and a reason.');
      const ids = [...new Set(rawIds.map(id))].sort((a, b) => a - b);
      const result = await operation(
        eventId,
        req.operationsActor,
        'attendance_adjustment',
        req.body.request_key,
        { movement_ids: ids, action, reason },
        async (db) => {
          const [movements] = await db.execute(
            `SELECT id,participant_id FROM ops_attendance_movements WHERE event_id=? AND id IN (${ids.map(() => '?').join(',')}) ORDER BY id FOR UPDATE`,
            [eventId, ...ids],
          );
          if (movements.length !== ids.length) fail(422, 'Every movement must belong to this edition.');
          for (const movement of movements)
            await db.execute(
              'INSERT INTO ops_attendance_adjustments(movement_id,action,admin_user_id,reason) VALUES (?,?,?,?)',
              [movement.id, action, req.operationsActor.id, reason],
            );
          for (const participantId of new Set(movements.map((m) => m.participant_id))) {
            const [effective] = await db.execute(
              "SELECT direction,occurred_at FROM ops_effective_attendance WHERE participant_id=? AND source<>'legacy_import' ORDER BY occurred_at,id",
              [participantId],
            );
            let inside = false;
            for (const movement of effective) {
              if ((movement.direction === 'in') === inside)
                fail(
                  409,
                  'Select matching entry/exit records together so the remaining attendance sequence stays valid.',
                );
              inside = movement.direction === 'in';
            }
            if (effective.length)
              await db.execute(
                'INSERT INTO ops_presence(participant_id,event_id,is_inside,last_movement_at) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE is_inside=VALUES(is_inside),last_movement_at=VALUES(last_movement_at)',
                [participantId, eventId, inside ? 1 : 0, effective.at(-1).occurred_at],
              );
            else await db.execute('DELETE FROM ops_presence WHERE participant_id=?', [participantId]);
          }
          await audit(
            db,
            req.operationsActor,
            eventId,
            'attendance_adjusted',
            'attendance',
            String(eventId),
            { action, movement_ids: ids },
            reason,
          );
          return { ok: true, adjusted: ids.length };
        },
        { live: false },
      );
      res.json(result);
    }),
  );
  router.get(
    '/admin/editions/:eventId/attendance/records',
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        page = Math.max(1, Math.floor(Number(req.query.page) || 1)),
        q = String(req.query.q || '')
          .trim()
          .slice(0, 100),
        date = String(req.query.date || '');
      if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(422, 'Choose a valid local event date.');
      const category = ['delegate', 'provider_representative'].includes(req.query.category)
          ? req.query.category
          : null,
        where =
          ' WHERE m.event_id=? AND (p.full_name LIKE ? OR p.company LIKE ? OR p.email LIKE ? OR p.mobile LIKE ?)' +
          (date ? ' AND m.event_date=?' : '') +
          (category ? ' AND p.category=?' : ''),
        values = [
          eventId,
          ...Array(4).fill(`%${q}%`),
          ...(date ? [date] : []),
          ...(category ? [category] : []),
        ];
      const from =
        ' FROM ops_attendance_movements m JOIN ops_participants p ON p.id=m.participant_id LEFT JOIN ops_gates g ON g.id=m.gate_id LEFT JOIN admin_users u ON u.id=m.admin_user_id';
      const [[count], items] = await Promise.all([
        sql('SELECT COUNT(*) AS total' + from + where, values),
        sql(
          "SELECT m.id,p.full_name,p.company,p.category,m.direction,m.source,m.occurred_at,g.name AS gate,u.email AS staff,COALESCE((SELECT a.action FROM ops_attendance_adjustments a WHERE a.movement_id=m.id ORDER BY a.id DESC LIMIT 1),'reinstate') AS validity" +
            from +
            where +
            ' ORDER BY m.id DESC LIMIT 30 OFFSET ' +
            Math.min(300000, (page - 1) * 30),
          values,
        ),
      ]);
      res.json({ total: count.total, items, page });
    }),
  );

  router.get(
    '/admin/editions/:eventId/overview',
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId);
      const [[participants], [passes], [attendance], [meetings], [providers], recent] = await Promise.all([
        sql(
          "SELECT COUNT(*) AS total,COALESCE(SUM(category='delegate'),0) AS delegates,COALESCE(SUM(category='provider_representative'),0) AS representatives FROM ops_participants WHERE event_id=?",
          [eventId],
        ),
        sql(
          'SELECT COUNT(*) AS issued,(SELECT COUNT(*) FROM ops_valid_passes vp WHERE vp.event_id=?) AS active FROM ops_passes WHERE event_id=?',
          [eventId, eventId],
        ),
        sql(
          "SELECT COUNT(DISTINCT CASE WHEN direction='in' THEN participant_id END) AS unique_attendees,COUNT(DISTINCT CASE WHEN direction='out' THEN participant_id END) AS unique_departures,(SELECT COUNT(*) FROM ops_presence WHERE event_id=? AND is_inside=1) AS inside,(SELECT COUNT(*) FROM ops_presence WHERE event_id=? AND is_inside=0) AS checked_out FROM ops_effective_attendance WHERE event_id=?",
          [eventId, eventId, eventId],
        ),
        sql(
          "SELECT COUNT(*) AS total,COALESCE(SUM(status='in_progress'),0) AS live,COALESCE(SUM(status='completed'),0) AS completed,COALESCE(SUM(status='cancelled'),0) AS cancelled,COALESCE(SUM(status='completed' AND TRIM(COALESCE(notes,''))=''),0) AS notes_pending,AVG(duration_seconds) AS average_seconds,COUNT(DISTINCT CASE WHEN status<>'cancelled' THEN participant_id END) AS unique_delegates FROM ops_meetings WHERE event_id=?",
          [eventId],
        ),
        sql('SELECT COUNT(*) AS total FROM ops_provider_profiles WHERE event_id=?', [eventId]),
        sql(
          'SELECT m.id,m.direction,m.source,m.occurred_at,p.full_name,p.company,p.category FROM ops_effective_attendance m JOIN ops_participants p ON p.id=m.participant_id WHERE m.event_id=? ORDER BY m.id DESC LIMIT 20',
          [eventId],
        ),
      ]);
      const [attendanceByCategory, attendanceByDate, attendanceByManager] = await Promise.all([
        sql(
          "SELECT p.category,COUNT(*) AS registered,COALESCE(SUM(pr.is_inside=1),0) AS inside,COALESCE(SUM(EXISTS(SELECT 1 FROM ops_effective_attendance mv WHERE mv.participant_id=p.id AND mv.direction='in')),0) AS unique_attendees FROM ops_participants p LEFT JOIN ops_presence pr ON pr.participant_id=p.id WHERE p.event_id=? GROUP BY p.category",
          [eventId],
        ),
        sql(
          "SELECT event_date,COUNT(DISTINCT CASE WHEN direction='in' THEN participant_id END) AS unique_attendees,SUM(direction='in') AS entries,SUM(direction='out') AS exits FROM ops_effective_attendance WHERE event_id=? GROUP BY event_date ORDER BY event_date",
          [eventId],
        ),
        sql(
          "SELECT u.id,u.email,COUNT(p.id) AS assigned,COALESCE(SUM(pr.is_inside=1),0) AS inside,COALESCE(SUM(EXISTS(SELECT 1 FROM ops_effective_attendance mv WHERE mv.participant_id=p.id AND mv.direction='in')),0) AS unique_attendees FROM ops_staff_memberships sm JOIN admin_users u ON u.id=sm.admin_user_id AND u.role='relationship_manager' LEFT JOIN ops_rm_assignments a ON a.manager_user_id=u.id AND a.event_id=sm.event_id LEFT JOIN ops_participants p ON p.id=a.participant_id LEFT JOIN ops_presence pr ON pr.participant_id=p.id WHERE sm.event_id=? GROUP BY u.id,u.email ORDER BY u.email",
          [eventId],
        ),
      ]);
      res.json({
        participants: numericStats(participants),
        passes: numericStats(passes),
        attendance: {
          ...numericStats(attendance),
          yet_to_arrive: participants.total - attendance.unique_attendees,
          checked_out: Number(attendance.checked_out),
        },
        meetings: numericStats(meetings),
        providers: numericStats(providers),
        recent,
        attendance_by_category: attendanceByCategory,
        attendance_by_date: attendanceByDate,
        attendance_by_manager: attendanceByManager,
      });
    }),
  );
  router.get(
    '/admin/editions/:eventId/meetings',
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        page = Math.max(1, Math.floor(Number(req.query.page) || 1)),
        status = ['in_progress', 'completed', 'cancelled'].includes(req.query.status)
          ? req.query.status
          : null,
        search = String(req.query.q || '')
          .trim()
          .slice(0, 100);
      const where =
          ' WHERE m.event_id=?' +
          (status ? ' AND m.status=?' : '') +
          ' AND (p.full_name LIKE ? OR p.company LIKE ? OR o.name LIKE ?)',
        values = [eventId, ...(status ? [status] : []), ...Array(3).fill(`%${search}%`)];
      const from =
        ' FROM ops_meetings m JOIN ops_participants p ON p.id=m.participant_id JOIN ops_provider_organisations o ON o.id=m.organisation_id JOIN ops_booth_allocations b ON b.id=m.allocation_id JOIN ops_operator_memberships om ON om.id=m.operator_membership_id JOIN provider_accounts op ON op.id=om.account_id';
      const [[count], items] = await Promise.all([
        sql('SELECT COUNT(*) AS total' + from + where, values),
        sql(
          'SELECT m.*,p.full_name,p.company,o.name AS provider,b.booth_code,op.email AS operator' +
            from +
            where +
            ' ORDER BY m.id DESC LIMIT 15 OFFSET ' +
            Math.min(150000, (page - 1) * 15),
          values,
        ),
      ]);
      res.json({ total: count.total, items, page });
    }),
  );
  router.post(
    '/admin/editions/:eventId/meetings/:id/complete',
    requireCsrf,
    wrap(async (req, res) =>
      res.json(
        await completeMeeting({
          eventId: id(req.params.eventId),
          actor: req.operationsActor,
          meetingId: id(req.params.id),
          requestKey: req.body.request_key,
          feedback: req.body.feedback || {},
          cancel: req.body.cancel === true,
          reason: String(req.body.reason || '')
            .trim()
            .slice(0, 1000),
        }),
      ),
    ),
  );
  router.put(
    '/admin/editions/:eventId/meetings/:id/correction',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        meetingId = id(req.params.id),
        reason = String(req.body.reason || '').trim();
      if (!reason || reason.length > 1000) fail(422, 'A correction reason is required.');
      const fields = feedbackInput(req.body.feedback || {}, null);
      if (!Object.keys(fields).length && req.body.status !== 'cancelled')
        fail(422, 'Choose feedback fields or cancellation to correct.');
      await transaction(async (db) => {
        const [[edition]] = await db.execute(
          'SELECT id,settings FROM ops_event_editions WHERE id=? FOR UPDATE',
          [eventId],
        );
        if (!edition) fail(404, 'Edition not found.');
        feedbackInput(fields, json(edition.settings)?.meeting_outcomes || outcomeOptions);
        const [[m]] = await db.execute('SELECT * FROM ops_meetings WHERE id=? AND event_id=? FOR UPDATE', [
          meetingId,
          eventId,
        ]);
        if (!m) fail(404, 'Meeting not found.');
        if (m.status === 'in_progress') fail(409, 'Complete or cancel the ongoing meeting first.');
        const patch = { ...fields, ...(req.body.status === 'cancelled' ? { status: 'cancelled' } : {}) };
        await db.execute(
          `UPDATE ops_meetings SET ${Object.keys(patch)
            .map((k) => `${k}=?`)
            .join(',')} WHERE id=?`,
          [...Object.values(patch), meetingId],
        );
        await db.execute(
          "INSERT INTO ops_meeting_history(meeting_id,action,admin_user_id,reason,details) VALUES (?,'admin_correction',?,?,?)",
          [
            meetingId,
            req.operationsActor.id,
            reason,
            JSON.stringify({
              before: Object.fromEntries(Object.keys(patch).map((k) => [k, m[k]])),
              after: patch,
            }),
          ],
        );
        await audit(
          db,
          req.operationsActor,
          eventId,
          'meeting_corrected',
          'meeting',
          meetingId,
          { fields: Object.keys(patch) },
          reason,
        );
      });
      res.json({ ok: true });
    }),
  );
  router.post(
    '/admin/editions/:eventId/attendance/corrections',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        participantId = id(req.body.participant_id),
        reason = String(req.body.reason || '').trim();
      if (!reason || reason.length > 1000) fail(422, 'A correction reason is required.');
      const result = await transaction(async (db) => {
        const [[edition]] = await db.execute(
          'SELECT *,UTC_TIMESTAMP(3) AS operation_now FROM ops_event_editions WHERE id=? FOR UPDATE',
          [eventId],
        );
        if (!edition) fail(404, 'Edition not found.');
        const [[p]] = await db.execute('SELECT id FROM ops_participants WHERE id=? AND event_id=?', [
          participantId,
          eventId,
        ]);
        if (!p) fail(404, 'Participant not found.');
        let correctionOf = null;
        if (req.body.correction_of) {
          const [[old]] = await db.execute(
            'SELECT id FROM ops_effective_attendance WHERE id=? AND participant_id=? AND event_id=?',
            [id(req.body.correction_of), participantId, eventId],
          );
          if (!old) fail(422, 'Choose a movement for this participant and edition.');
          correctionOf = old.id;
        }
        const changed = await movement(db, edition, p, req.operationsActor, req.body.direction, {
          source: 'admin_correction',
          reason,
          correctionOf,
        });
        await audit(
          db,
          req.operationsActor,
          eventId,
          'attendance_corrected',
          'participant',
          participantId,
          changed,
          reason,
        );
        return changed;
      });
      res.json(result);
    }),
  );
  router.get(
    '/admin/editions/:eventId/meetings/:id/history',
    wrap(async (req, res) =>
      res.json(
        (
          await sql(
            'SELECT h.* FROM ops_meeting_history h JOIN ops_meetings m ON m.id=h.meeting_id WHERE m.id=? AND m.event_id=? ORDER BY h.id',
            [id(req.params.id), id(req.params.eventId)],
          )
        ).map((h) => ({ ...h, details: json(h.details) })),
      ),
    ),
  );
}

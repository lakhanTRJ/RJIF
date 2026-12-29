import crypto from 'node:crypto';
import { config } from '../config.js';
import { sha256 } from '../passService.js';
import { requireCsrf } from '../security.js';
import { participantAccess } from './participants.js';
import { transaction, wrap, fail, id, audit } from './transactions.js';
import { operationsQuery as sql } from './db.js';
const feedbackToken = (publicId) =>
  `${publicId}.${crypto.createHmac('sha256', config.sessionSecret).update(`ops-delegate-feedback:${publicId}`).digest('base64url')}`;
function input(body) {
  if (!Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5)
    fail(422, 'Choose a rating between 1 and 5.');
  if (typeof body.comments !== 'string' || body.comments.length > 4000)
    fail(422, 'Keep feedback within 4000 characters.');
  return { rating: body.rating, comments: body.comments.trim() };
}
export function mountFeedback(router, publicRouter) {
  for (const role of ['admin', 'rm']) {
    router.post(
      `/${role}/participants/:id/meetings/:meetingId/feedback-link`,
      requireCsrf,
      wrap(async (req, res) => {
        const link = await transaction(async (db) => {
          const p = await participantAccess(db, req.operationsActor, req.params.id, { lock: true });
          const [[meeting]] = await db.execute(
            "SELECT id FROM ops_meetings WHERE id=? AND participant_id=? AND status='completed'",
            [id(req.params.meetingId), p.id],
          );
          if (!meeting) fail(404, 'Completed meeting not found.');
          const publicId = crypto.randomUUID(),
            token = feedbackToken(publicId);
          await db.execute(
            'INSERT INTO ops_feedback_grants(public_id,meeting_id,token_hash,created_by,expires_at) VALUES (?,?,?,?,UTC_TIMESTAMP(3)+INTERVAL 7 DAY)',
            [publicId, meeting.id, sha256(token), req.operationsActor.id],
          );
          await audit(
            db,
            req.operationsActor,
            p.event_id,
            'delegate_feedback_link_created',
            'meeting',
            meeting.id,
          );
          return `${config.clientOrigin.replace(/\/$/, '')}/meeting-feedback/#token=${encodeURIComponent(token)}`;
        });
        res.status(201).json({ url: link });
      }),
    );
    router.post(
      `/${role}/participants/:id/meetings/:meetingId/delegate-feedback`,
      requireCsrf,
      wrap(async (req, res) => {
        const feedback = input(req.body);
        await transaction(async (db) => {
          const p = await participantAccess(db, req.operationsActor, req.params.id, { lock: true });
          const [[m]] = await db.execute(
            "SELECT id FROM ops_meetings WHERE id=? AND participant_id=? AND status='completed'",
            [id(req.params.meetingId), p.id],
          );
          if (!m) fail(404, 'Completed meeting not found.');
          const [made] = await db.execute(
            'INSERT INTO ops_delegate_feedback(meeting_id,recorded_by,rating,comments) VALUES (?,?,?,?)',
            [m.id, req.operationsActor.id, feedback.rating, feedback.comments],
          );
          await audit(
            db,
            req.operationsActor,
            p.event_id,
            'delegate_feedback_recorded',
            'delegate_feedback',
            made.insertId,
          );
        });
        res.status(201).json({ ok: true });
      }),
    );
  }
  router.get(
    '/admin/editions/:eventId/delegate-feedback',
    wrap(async (req, res) =>
      res.json(
        await sql(
          'SELECT f.id,f.meeting_id,f.rating,f.comments,f.recorded_by,f.created_at,p.full_name,p.company,o.name AS provider FROM ops_delegate_feedback f JOIN ops_meetings m ON m.id=f.meeting_id JOIN ops_participants p ON p.id=m.participant_id JOIN ops_provider_organisations o ON o.id=m.organisation_id WHERE m.event_id=? ORDER BY f.id DESC LIMIT 100',
          [id(req.params.eventId)],
        ),
      ),
    ),
  );
  for (const action of ['view', 'submit'])
    publicRouter.post(
      `/delegate-feedback/${action}`,
      wrap(async (req, res) => {
        const response = await transaction(async (db) => {
          const [[grant]] = await db.execute(
            "SELECT g.*,m.event_id,m.status,p.full_name,o.name AS provider FROM ops_feedback_grants g JOIN ops_meetings m ON m.id=g.meeting_id JOIN ops_participants p ON p.id=m.participant_id JOIN ops_provider_organisations o ON o.id=m.organisation_id WHERE g.token_hash=? AND g.consumed_at IS NULL AND g.revoked_at IS NULL AND g.expires_at>UTC_TIMESTAMP(3) AND m.status='completed' FOR UPDATE",
            [sha256(String(req.body.token || '').slice(0, 300))],
          );
          if (!grant) fail(404, 'This feedback link is invalid, expired or already used.');
          if (action === 'view') return { full_name: grant.full_name, provider: grant.provider };
          const feedback = input(req.body);
          await db.execute(
            'INSERT INTO ops_delegate_feedback(meeting_id,grant_id,rating,comments) VALUES (?,?,?,?)',
            [grant.meeting_id, grant.id, feedback.rating, feedback.comments],
          );
          await db.execute('UPDATE ops_feedback_grants SET consumed_at=UTC_TIMESTAMP(3) WHERE id=?', [
            grant.id,
          ]);
          return { ok: true };
        });
        res.json(response);
      }),
    );
}

import { operation, fail, id, movement, json } from './transactions.js';
import { resolvePass } from './passes.js';
export const outcomeOptions = [
  'Interested',
  'Highly interested',
  'Follow-up required',
  'Business opportunity identified',
  'Information shared',
  'Not interested',
];
export async function operatorAccess(db, actor, membershipId, eventId) {
  if (actor.kind !== 'provider') fail(403, 'A service provider operator account is required.');
  const [[m]] = await db.execute(
    `SELECT m.*,b.booth_code,b.capacity AS booth_capacity,b.is_active AS booth_active,p.approval_status,p.approved_details FROM ops_operator_memberships m JOIN ops_booth_allocations b ON b.id=m.allocation_id AND b.event_id=m.event_id AND b.organisation_id=m.organisation_id JOIN ops_provider_profiles p ON p.event_id=m.event_id AND p.organisation_id=m.organisation_id JOIN provider_accounts a ON a.id=m.account_id WHERE m.id=? AND m.event_id=? AND m.account_id=? AND m.is_active=1 AND a.is_active=1`,
    [id(membershipId), id(eventId), actor.id],
  );
  if (!m || !m.booth_active || (m.approval_status !== 'approved' && !m.approved_details))
    fail(403, 'This booth or operator membership is not approved.');
  return m;
}
async function history(db, actor, meetingId, action, reason = null, details = {}) {
  await db.execute(
    'INSERT INTO ops_meeting_history(meeting_id,action,admin_user_id,operator_membership_id,reason,details) VALUES (?,?,?,?,?,?)',
    [
      meetingId,
      action,
      actor.kind === 'provider' ? null : actor.id,
      actor.membershipId || null,
      reason,
      JSON.stringify(details),
    ],
  );
}
async function close(db, edition, actor, meeting, action, reason = null) {
  const status = action === 'cancelled' ? 'cancelled' : 'completed';
  await db.execute(
    "UPDATE ops_meetings SET status=?,ended_at=?,duration_seconds=GREATEST(0,TIMESTAMPDIFF(SECOND,started_at,?)) WHERE id=? AND status='in_progress'",
    [status, edition.operation_now, edition.operation_now, meeting.id],
  );
  await history(db, actor, meeting.id, action, reason);
  return { meeting_id: meeting.id, status };
}
export async function startMeeting({ eventId, actor, membershipId, credential, requestKey, station = null }) {
  if (station !== null && (typeof station !== 'string' || station.length > 80))
    fail(422, 'Enter a valid station.');
  return operation(
    eventId,
    actor,
    'start_meeting',
    requestKey,
    { membership_id: Number(membershipId), credential, station },
    async (db, edition) => {
      const membership = await operatorAccess(db, actor, membershipId, eventId),
        localActor = { ...actor, membershipId: membership.id };
      const { participant } = await resolvePass(db, eventId, credential, { allowManual: true, lock: true });
      if (participant.category !== 'delegate') fail(422, 'Only a delegate pass can start a BSM meeting.');
      const [active] = await db.execute(
        "SELECT * FROM ops_meetings WHERE participant_id=? AND status='in_progress' FOR UPDATE",
        [participant.id],
      );
      const same = active.find((m) => m.allocation_id === membership.allocation_id);
      // Repeated scans/start taps do not create a second meeting or transfer ownership.
      if (same) return { meeting_id: same.id, status: 'in_progress', result: 'already_in_progress' };
      const [[counts]] = await db.execute(
        "SELECT (SELECT COUNT(*) FROM ops_meetings WHERE allocation_id=? AND status='in_progress') AS booth_count,(SELECT COUNT(*) FROM ops_meetings mm JOIN ops_operator_memberships om ON om.id=mm.operator_membership_id WHERE om.account_id=? AND mm.event_id=? AND mm.participant_id<>? AND mm.status='in_progress') AS operator_count",
        [membership.allocation_id, actor.id, Number(eventId), participant.id],
      );
      if (membership.booth_capacity !== null && counts.booth_count >= membership.booth_capacity)
        fail(409, 'This booth is at its simultaneous meeting capacity.');
      if (membership.capacity !== null && counts.operator_count >= membership.capacity)
        fail(409, 'You are at your configured simultaneous meeting capacity.');
      if (station) {
        const [[configuredStation]] = await db.execute(
          'SELECT id FROM ops_meeting_stations WHERE allocation_id=? AND name=? AND is_active=1',
          [membership.allocation_id, station],
        );
        if (!configuredStation) fail(422, 'Choose an active station assigned to this booth.');
        const [[occupied]] = await db.execute(
          "SELECT id FROM ops_meetings WHERE allocation_id=? AND station=? AND status='in_progress'",
          [membership.allocation_id, station],
        );
        if (occupied) fail(409, 'This meeting station is occupied.');
      }
      for (const old of active)
        await close(
          db,
          edition,
          localActor,
          old,
          'auto_completed',
          'Delegate started a walk-in meeting at another booth.',
        );
      const attendance = await movement(db, edition, participant, localActor, 'in', { source: 'booth' });
      const [made] = await db.execute(
        'INSERT INTO ops_meetings(event_id,participant_id,organisation_id,allocation_id,operator_membership_id,station,started_at) VALUES (?,?,?,?,?,?,?)',
        [
          eventId,
          participant.id,
          membership.organisation_id,
          membership.allocation_id,
          membership.id,
          station,
          edition.operation_now,
        ],
      );
      await history(db, localActor, made.insertId, 'started', null, { attendance_result: attendance.result });
      return {
        meeting_id: made.insertId,
        status: 'in_progress',
        result: 'started',
        attendance: attendance.result,
        previous_meetings_completed: active.map((m) => m.id),
      };
    },
  );
}
// A captured booth visit has no measured meeting duration. Re-scans reopen its notes.
export async function captureVisit({ eventId, actor, membershipId, credential, requestKey }) {
  return operation(
    eventId,
    actor,
    'capture_visit',
    requestKey,
    { membership_id: Number(membershipId), credential },
    async (db, edition) => {
      const membership = await operatorAccess(db, actor, membershipId, eventId),
        localActor = { ...actor, membershipId: membership.id };
      const { participant } = await resolvePass(db, eventId, credential, { allowManual: true, lock: true });
      if (participant.category !== 'delegate') fail(422, 'Scan a delegate pass.');
      const attendance = await movement(db, edition, participant, localActor, 'in', { source: 'booth' });
      const [active] = await db.execute(
        "SELECT * FROM ops_meetings WHERE event_id=? AND participant_id=? AND status='in_progress' FOR UPDATE",
        [eventId, participant.id],
      );
      for (const old of active)
        await close(
          db,
          edition,
          localActor,
          old,
          'auto_completed',
          'Visit captured using the single-scan workflow.',
        );
      const [[existing]] = await db.execute(
        "SELECT id,notes FROM ops_meetings WHERE event_id=? AND participant_id=? AND organisation_id=? AND status='completed' ORDER BY id DESC LIMIT 1 FOR UPDATE",
        [eventId, participant.id, membership.organisation_id],
      );
      let meetingId = existing?.id;
      if (!meetingId) {
        const [made] = await db.execute(
          "INSERT INTO ops_meetings(event_id,participant_id,organisation_id,allocation_id,operator_membership_id,status,started_at,ended_at,duration_seconds) VALUES (?,?,?,?,?,'completed',?,?,0)",
          [
            eventId,
            participant.id,
            membership.organisation_id,
            membership.allocation_id,
            membership.id,
            edition.operation_now,
            edition.operation_now,
          ],
        );
        meetingId = made.insertId;
        await history(db, localActor, meetingId, 'visit_captured', null, {
          duration_measured: false,
          attendance_result: attendance.result,
        });
      }
      return {
        meeting_id: meetingId,
        status: 'completed',
        result: existing ? 'already_captured' : 'captured',
        full_name: participant.full_name,
        company: participant.company,
        notes: existing?.notes || '',
        attendance: attendance.result,
      };
    },
  );
}
export function feedbackInput(input, allowedOutcomes = outcomeOptions) {
  const result = {};
  if (input.outcome !== undefined) {
    if (
      input.outcome !== null &&
      (typeof input.outcome !== 'string' ||
        input.outcome.length > 100 ||
        (allowedOutcomes && !allowedOutcomes.includes(input.outcome)))
    )
      fail(422, 'Choose a valid meeting outcome.');
    result.outcome = input.outcome;
  }
  if (input.rating !== undefined) {
    if (input.rating !== null && (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5))
      fail(422, 'Rating must be between 1 and 5.');
    result.rating = input.rating;
  }
  for (const key of ['interest_level', 'products_discussed', 'notes', 'follow_up', 'follow_up_contact'])
    if (input[key] !== undefined) {
      const max = key === 'interest_level' ? 50 : key === 'follow_up_contact' ? 500 : 4000;
      if (typeof input[key] !== 'string' || input[key].length > max) fail(422, `Enter valid ${key}.`);
      result[key] = input[key].trim();
    }
  return result;
}
export async function completeMeeting({
  eventId,
  actor,
  membershipId,
  meetingId,
  requestKey,
  cancel = false,
  reason = '',
  feedback = {},
}) {
  const fields = feedbackInput(feedback, null);
  if (cancel && !reason.trim()) fail(422, 'Enter a cancellation reason.');
  return operation(
    eventId,
    actor,
    cancel ? 'cancel_meeting' : 'complete_meeting',
    requestKey,
    { membership_id: membershipId, meeting_id: id(meetingId), cancel, reason, ...fields },
    async (db, edition) => {
      feedbackInput(fields, json(edition.settings)?.meeting_outcomes || outcomeOptions);
      let membership = null;
      if (actor.kind === 'provider') membership = await operatorAccess(db, actor, membershipId, eventId);
      else if (actor.role !== 'administrator') fail(403, 'Administrator access required.');
      const [[meeting]] = await db.execute(
        'SELECT * FROM ops_meetings WHERE id=? AND event_id=? FOR UPDATE',
        [meetingId, eventId],
      );
      if (!meeting || (membership && meeting.organisation_id !== membership.organisation_id))
        fail(404, 'Meeting not found.');
      const localActor = { ...actor, membershipId: membership?.id };
      if (meeting.status === 'in_progress')
        await close(db, edition, localActor, meeting, cancel ? 'cancelled' : 'completed', reason || null);
      else if (cancel && meeting.status !== 'cancelled')
        fail(409, 'A completed meeting requires an administrator correction.');
      if (Object.keys(fields).length) {
        await db.execute(
          `UPDATE ops_meetings SET ${Object.keys(fields)
            .map((k) => `${k}=?`)
            .join(',')} WHERE id=?`,
          [...Object.values(fields), meeting.id],
        );
        await history(db, localActor, meeting.id, 'feedback_saved', null, {
          before: Object.fromEntries(Object.keys(fields).map((key) => [key, meeting[key]])),
          after: fields,
        });
      }
      return {
        meeting_id: meeting.id,
        status: meeting.status === 'in_progress' ? (cancel ? 'cancelled' : 'completed') : meeting.status,
      };
    },
    { live: false },
  );
}

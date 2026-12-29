import crypto from 'node:crypto';
import { passToken, verifyPassToken, sha256, tokenFromScan } from '../passService.js';
import { fail, id, audit, transaction } from './transactions.js';
export function scanToken(value) {
  const raw = String(value || '').trim();
  if (raw.length > 2000) fail(422, 'Invalid QR credential.');
  try {
    const url = new URL(raw);
    return new URLSearchParams(url.hash.slice(1)).get('token') || tokenFromScan(raw);
  } catch {
    return raw;
  }
}
export async function validParticipant(db, participantId, eventId, { lock = false } = {}) {
  const [[p]] = await db.execute(
    `SELECT p.*,o.status AS payment_status,o.complimentary_approval FROM ops_participants p LEFT JOIN order_attendees a ON a.id=p.legacy_attendee_id LEFT JOIN commerce_orders o ON o.id=a.order_id WHERE p.id=? AND p.event_id=?` +
      (lock ? ' FOR UPDATE' : ''),
    [id(participantId), id(eventId)],
  );
  if (!p || p.approval_status !== 'approved') fail(403, 'This participant is not approved for this edition.');
  if (
    p.legacy_attendee_id &&
    (p.payment_status !== 'paid' || (p.complimentary_approval && p.complimentary_approval !== 'approved'))
  )
    fail(403, 'Payment or registration approval is not confirmed.');
  if (p.category === 'provider_representative') {
    const [[company]] = await db.execute(
      "SELECT pr.id FROM ops_representatives r JOIN ops_provider_profiles pr ON pr.organisation_id=r.organisation_id AND pr.event_id=? WHERE r.participant_id=? AND (pr.approval_status='approved' OR pr.approved_details IS NOT NULL)",
      [p.event_id, p.id],
    );
    if (!company) fail(403, 'The service provider profile is not approved.');
  }
  return p;
}
export async function resolvePass(db, eventId, value, { allowManual = false, lock = false } = {}) {
  const token = scanToken(value),
    number = verifyPassToken(token) || (allowManual ? token : null);
  if (!number) fail(422, 'The QR credential is invalid.');
  let [[pass]] = await db.execute(
    'SELECT p.*,d.status AS legacy_status,d.qr_token_hash AS legacy_hash FROM ops_passes p LEFT JOIN digital_passes d ON d.id=p.legacy_pass_id WHERE p.event_id=? AND p.pass_number=?',
    [id(eventId), number],
  );
  if (!pass || ((!allowManual || token !== number) && pass.credential_hash !== sha256(token)))
    fail(404, 'No valid pass was found in this event edition.');
  const participant = await validParticipant(db, pass.participant_id, eventId, { lock });
  if (lock)
    [[pass]] = await db.execute(
      'SELECT p.*,d.status AS legacy_status,d.qr_token_hash AS legacy_hash FROM ops_passes p LEFT JOIN digital_passes d ON d.id=p.legacy_pass_id WHERE p.id=? FOR UPDATE',
      [pass.id],
    );
  if (
    pass.status !== 'active' ||
    (pass.legacy_pass_id &&
      (!['active', 'checked_in'].includes(pass.legacy_status) || pass.legacy_hash !== pass.credential_hash))
  )
    fail(403, 'This event pass has been cancelled or revoked.');
  return { pass, participant };
}
export async function linkLegacyPasses(db, eventId, attendeeId) {
  const [[participant]] = await db.execute(
    'SELECT id FROM ops_participants WHERE event_id=? AND legacy_attendee_id=?',
    [eventId, attendeeId],
  );
  if (!participant) return;
  const [passes] = await db.execute('SELECT * FROM digital_passes WHERE attendee_id=?', [attendeeId]);
  for (const p of passes) {
    const [[exists]] = await db.execute('SELECT id,event_id FROM ops_passes WHERE legacy_pass_id=?', [p.id]);
    if (exists) {
      if (Number(exists.event_id) !== Number(eventId))
        fail(409, 'This legacy pass has already been assigned to another edition.');
      continue;
    }
    await db.execute(
      'INSERT INTO ops_passes(participant_id,event_id,pass_number,credential_hash,legacy_pass_id,status) VALUES (?,?,?,?,?,?)',
      [
        participant.id,
        eventId,
        p.pass_number,
        p.qr_token_hash,
        p.id,
        p.status === 'cancelled' ? 'cancelled' : 'active',
      ],
    );
  }
}
export async function issuePassInTransaction(
  db,
  eventId,
  participantId,
  actor,
  { reissue = false, reason = '', automatic = false } = {},
) {
  const [[edition]] = await db.execute('SELECT * FROM ops_event_editions WHERE id=? FOR UPDATE', [
    id(eventId),
  ]);
  if (!edition) fail(404, 'Edition not found.');
  const participant = await validParticipant(db, participantId, eventId, { lock: true });
  const [existing] = await db.execute(
    'SELECT * FROM ops_valid_passes WHERE participant_id=? ORDER BY id DESC',
    [participantId],
  );
  const [[previous]] = await db.execute(
    'SELECT id FROM ops_passes WHERE participant_id=? ORDER BY id DESC LIMIT 1',
    [participantId],
  );
  if (existing.length && !reissue) {
    const token = passToken(existing[0].pass_number),
      compatible = sha256(token) === existing[0].credential_hash;
    if (!compatible && !automatic)
      fail(409, 'This pass uses a previous signing key. Use its original link or explicitly reissue it.');
    return {
      id: existing[0].id,
      pass_number: existing[0].pass_number,
      token: compatible ? token : undefined,
      newly_issued: false,
    };
  }
  if (previous && !reissue) {
    if (automatic) return { id: null, newly_issued: false, requires_reissue: true };
    fail(409, 'A previous pass is inactive. Choose Reissue and give a reason to issue another credential.');
  }
  if (reissue && !String(reason).trim()) fail(422, 'Give a reason for pass reissuance.');
  const [allActive] = await db.execute(
    "SELECT legacy_pass_id FROM ops_passes WHERE participant_id=? AND status='active'",
    [participantId],
  );
  await db.execute("UPDATE ops_passes SET status='revoked' WHERE participant_id=? AND status='active'", [
    participantId,
  ]);
  for (const p of allActive)
    if (p.legacy_pass_id)
      await db.execute("UPDATE digital_passes SET status='cancelled' WHERE id=?", [p.legacy_pass_id]);
  const number = `${edition.forum === 'south' ? 'RJSF' : 'RJIF'}-OPS-${crypto.randomBytes(10).toString('hex').toUpperCase()}`,
    token = passToken(number);
  const [made] = await db.execute(
    'INSERT INTO ops_passes(participant_id,event_id,pass_number,credential_hash,replaces_id,issued_by) VALUES (?,?,?,?,?,?)',
    [participantId, eventId, number, sha256(token), previous?.id || null, actor.id],
  );
  await audit(
    db,
    actor,
    eventId,
    reissue ? 'pass_reissued' : 'pass_issued',
    'pass',
    made.insertId,
    { participant_id: Number(participantId) },
    reason || null,
  );
  const { queueNotification } = await import('./notifications.js');
  if (participant.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(participant.email))
    await queueNotification(db, eventId, 'pass_issued', 'email', participant.email, {
      pass_id: made.insertId,
      reissued: reissue,
    });
  return { id: made.insertId, pass_number: number, token, newly_issued: true };
}
export async function issueIndividualPass(eventId, participantId, actor, options = {}) {
  return transaction((db) => issuePassInTransaction(db, eventId, participantId, actor, options));
}

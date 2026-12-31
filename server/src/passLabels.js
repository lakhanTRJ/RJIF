export function defaultPassLabel(participant) {
  return participant?.category === 'provider_representative' ? 'Exhibitor' : 'Delegate';
}
export function normalisePassLabel(value) {
  if (
    typeof value !== 'string' ||
    Array.from(value).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
  )
    throw Object.assign(new Error('Enter a valid pass label.'), { status: 422 });
  const label = value.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (!label || label.length > 40)
    throw Object.assign(new Error('Use a pass label between 1 and 40 characters.'), { status: 422 });
  return label;
}
export async function participantPassLabel(db, participant) {
  const field = participant.legacy_attendee_id ? 'legacy_attendee_id' : 'participant_id',
    key = participant.legacy_attendee_id || participant.id;
  const [[record]] = await db.execute(`SELECT label FROM participant_pass_labels WHERE ${field}=?`, [key]);
  return record?.label || defaultPassLabel(participant);
}
export async function savePassLabel(db, target, label, actor, originalLabel) {
  const field = target.legacy_attendee_id ? 'legacy_attendee_id' : 'participant_id',
    key = target.legacy_attendee_id || target.id;
  const [[existing]] = await db.execute(
    `SELECT label FROM participant_pass_labels WHERE ${field}=? FOR UPDATE`,
    [key],
  );
  const previous = existing?.label || defaultPassLabel(target);
  if (originalLabel !== undefined && originalLabel !== previous)
    throw Object.assign(new Error('The pass label changed. Reload before saving.'), { status: 409 });
  if (previous === label) return;
  await db.execute(
    `INSERT INTO participant_pass_labels(${field},label,updated_by) VALUES (?,?,?) ON DUPLICATE KEY UPDATE label=VALUES(label),updated_by=VALUES(updated_by)`,
    [key, label, actor],
  );
  await db.execute(
    "INSERT INTO admin_audit_log(admin_user_id,action,entity_type,entity_id,metadata) VALUES (?,'pass_label_updated',?,?,?)",
    [
      actor,
      target.legacy_attendee_id ? 'order_attendee' : 'ops_participant',
      String(key),
      JSON.stringify({ previous_label: previous, label }),
    ],
  );
}

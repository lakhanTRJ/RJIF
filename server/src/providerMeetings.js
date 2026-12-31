import { config } from './config.js';
const fail = (message, status = 409) => {
  throw Object.assign(new Error(message), { status });
};
const scope = (user) => [user.booth_code, user.event_year, user.company_key];
export const meetingSelect = `SELECT m.*,l.full_name,l.company,l.email,l.phone,l.booth_code,l.event_year,
 TIMESTAMPDIFF(SECOND,m.started_at,COALESCE(m.ended_at,NOW(3))) AS duration_seconds
 FROM provider_meetings m JOIN provider_leads l ON l.id=m.lead_id`;

export async function meetingsFor(db, user) {
  const [rows] = await db.execute(
    `${meetingSelect} WHERE l.booth_code=? AND l.event_year=? AND l.company_key=? ORDER BY (m.ended_at IS NULL) DESC,(m.feedback_at IS NULL) DESC,m.id DESC`,
    scope(user),
  );
  return rows;
}

export async function meetingChange(
  db,
  user,
  { requestId, passId, contact, meetingId, captureOnly = false },
) {
  if (typeof requestId !== 'string' || !/^[a-f0-9-]{36}$/i.test(requestId))
    fail('Reload the page and try again.', 422);
  await db.beginTransaction();
  try {
    if (config.eventOperationsEnabled) {
      const [activated] = await db.execute(
        "SELECT DATE_FORMAT(e.starts_at,'%Y-%m-%dT%H:%i:%sZ') AS starts_at,e.timezone FROM ops_operator_memberships om JOIN ops_event_editions e ON e.id=om.event_id JOIN ops_booth_allocations b ON b.id=om.allocation_id WHERE om.account_id=? AND b.booth_code=? AND e.forum='india' AND e.ops_enabled=1",
        [user.id, user.booth_code],
      );
      if (
        activated.some(
          (e) =>
            new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: e.timezone }).format(
              new Date(e.starts_at),
            ) === String(user.event_year),
        )
      )
        fail('Use the Event operations portal for meetings in the activated edition.', 409);
    }
    // Serialize scan transitions across devices to avoid duplicate meetings and repeated requests.
    const [[booth]] = await db.execute(
      'SELECT event_year,allocation_name FROM service_booths WHERE code=? FOR UPDATE',
      [user.booth_code],
    );
    if (
      !booth ||
      Number(booth.event_year) !== Number(user.event_year) ||
      booth.allocation_name?.trim().toLowerCase() !== user.company?.trim().toLowerCase()
    )
      fail('Your booth allocation has changed. Contact the organiser.', 403);
    const [[prior]] = await db.execute(
      'SELECT meeting_id,action FROM provider_meeting_requests WHERE booth_code=? AND event_year=? AND company_key=? AND request_id=?',
      [...scope(user), requestId],
    );
    let action = prior?.action,
      id = prior?.meeting_id;
    if (!prior) {
      let lead;
      if (meetingId) {
        const [[existing]] = await db.execute(
          `${meetingSelect} WHERE m.id=? AND l.booth_code=? AND l.event_year=? AND l.company_key=? FOR UPDATE`,
          [meetingId, ...scope(user)],
        );
        if (!existing) fail('Meeting not found.', 404);
        id = existing.id;
        action = 'ended';
      } else {
        if (!passId || !contact) fail('A valid delegate pass is required.', 422);
        await db.execute(
          `INSERT INTO provider_leads (booth_code,event_year,company_key,pass_id,collected_by,full_name,company,email,phone) VALUES (?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE full_name=VALUES(full_name),company=VALUES(company),email=VALUES(email),phone=VALUES(phone),last_scanned_at=NOW()`,
          [...scope(user), passId, user.id, contact.full_name, contact.company, contact.email, contact.phone],
        );
        [[lead]] = await db.execute(
          'SELECT id FROM provider_leads WHERE booth_code=? AND event_year=? AND company_key=? AND pass_id=? FOR UPDATE',
          [...scope(user), passId],
        );
        if (captureOnly) {
          const [[existing]] = await db.execute(
            'SELECT id FROM provider_meetings WHERE lead_id=? ORDER BY id DESC LIMIT 1 FOR UPDATE',
            [lead.id],
          );
          if (existing) id = existing.id;
          else {
            const [made] = await db.execute(
              'INSERT INTO provider_meetings(lead_id,started_by,started_at,ended_at,ended_by) VALUES (?,?,NOW(3),NOW(3),?)',
              [lead.id, user.id, user.id],
            );
            id = made.insertId;
          }
          action = 'ended';
        } else {
          const [[active]] = await db.execute(
            'SELECT id FROM provider_meetings WHERE lead_id=? AND ended_at IS NULL FOR UPDATE',
            [lead.id],
          );
          if (active) {
            id = active.id;
            action = 'ended';
          } else {
            const [created] = await db.execute(
              'INSERT INTO provider_meetings (lead_id,started_by) VALUES (?,?)',
              [lead.id, user.id],
            );
            id = created.insertId;
            action = 'started';
          }
        }
      }
      if (action === 'ended')
        await db.execute(
          'UPDATE provider_meetings SET ended_at=NOW(3),ended_by=? WHERE id=? AND ended_at IS NULL',
          [user.id, id],
        );
      await db.execute(
        'INSERT INTO provider_meeting_requests (booth_code,event_year,company_key,request_id,meeting_id,action) VALUES (?,?,?,?,?,?)',
        [...scope(user), requestId, id, action],
      );
    }
    const [[meeting]] = await db.execute(
      `${meetingSelect} WHERE m.id=? AND l.booth_code=? AND l.event_year=? AND l.company_key=?`,
      [id, ...scope(user)],
    );
    await db.commit();
    return {
      id: meeting.lead_id,
      full_name: meeting.full_name,
      company: meeting.company,
      email: meeting.email,
      phone: meeting.phone,
      meeting,
      meetingAction: action,
    };
  } catch (error) {
    await db.rollback();
    throw error;
  }
}

export async function saveMeetingFeedback(db, user, id, value, rating) {
  if (rating !== undefined && (!Number.isInteger(rating) || rating < 1 || rating > 5))
    fail('Choose a rating from 1 to 5.', 422);
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 2000)
    fail('Enter notes within 2000 characters.', 422);
  await db.beginTransaction();
  try {
    await db.execute('SELECT code FROM service_booths WHERE code=? FOR UPDATE', [user.booth_code]);
    const [[meeting]] = await db.execute(
      `${meetingSelect} WHERE m.id=? AND l.booth_code=? AND l.event_year=? AND l.company_key=? FOR UPDATE`,
      [id, ...scope(user)],
    );
    if (!meeting) fail('Meeting not found.', 404);
    if (!meeting.ended_at) fail('End the meeting before adding notes.');
    await db.execute(
      `UPDATE provider_meetings SET feedback=?,feedback_by=?,feedback_at=NOW(3)${rating === undefined ? '' : ',rating=?'} WHERE id=?`,
      rating === undefined ? [value.trim(), user.id, id] : [value.trim(), user.id, rating, id],
    );
    await db.execute('UPDATE provider_leads SET notes=? WHERE id=?', [value.trim(), meeting.lead_id]);
    await db.commit();
  } catch (error) {
    await db.rollback();
    throw error;
  }
}

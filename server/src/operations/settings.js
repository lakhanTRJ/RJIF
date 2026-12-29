import { logoBuffer } from './branding.js';
import { requireCsrf } from '../security.js';
import { operationsQuery as sql } from './db.js';
import { wrap, id, fail, transaction, audit, json, capacityValue } from './transactions.js';
import { editionInput, eventDateKey } from './policy.js';
export function mountSettings(router) {
  router.put(
    '/admin/editions/:eventId/outcomes',
    requireCsrf,
    wrap(async (req, res) => {
      const list = req.body.outcomes;
      if (
        !Array.isArray(list) ||
        !list.length ||
        list.length > 30 ||
        list.some((v) => typeof v !== 'string' || !v.trim() || v.length > 100) ||
        new Set(list.map((v) => v.trim())).size !== list.length
      )
        fail(422, 'Enter 1 to 30 distinct outcome names, up to 100 characters each.');
      const eventId = id(req.params.eventId);
      await transaction(async (db) => {
        const [[e]] = await db.execute('SELECT settings FROM ops_event_editions WHERE id=? FOR UPDATE', [
          eventId,
        ]);
        if (!e) fail(404, 'Edition not found.');
        await db.execute('UPDATE ops_event_editions SET settings=? WHERE id=?', [
          JSON.stringify({ ...(json(e.settings) || {}), meeting_outcomes: list.map((v) => v.trim()) }),
          eventId,
        ]);
        await audit(
          db,
          req.operationsActor,
          eventId,
          'meeting_outcomes_configured',
          'event_edition',
          eventId,
          { outcomes: list },
        );
      });
      res.json({ ok: true });
    }),
  );

  router.get(
    '/admin/editions/:eventId/settings',
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId);
      const [[edition], days, gates, staff, operators, stations] = await Promise.all([
        sql('SELECT * FROM ops_event_editions WHERE id=?', [eventId]),
        sql('SELECT * FROM ops_event_days WHERE event_id=? ORDER BY local_date', [eventId]),
        sql('SELECT * FROM ops_gates WHERE event_id=? ORDER BY name', [eventId]),
        sql(
          "SELECT u.id,u.email,u.role,u.is_active,m.is_active AS membership_active,m.gate_id FROM admin_users u LEFT JOIN ops_staff_memberships m ON m.admin_user_id=u.id AND m.event_id=? WHERE u.role='event_staff' ORDER BY u.email",
          [eventId],
        ),
        sql(
          'SELECT m.*,a.email,b.booth_code FROM ops_operator_memberships m JOIN provider_accounts a ON a.id=m.account_id JOIN ops_booth_allocations b ON b.id=m.allocation_id WHERE m.event_id=? ORDER BY b.booth_code,a.email',
          [eventId],
        ),
        sql(
          'SELECT s.*,b.booth_code FROM ops_meeting_stations s JOIN ops_booth_allocations b ON b.id=s.allocation_id WHERE b.event_id=? ORDER BY b.booth_code,s.name',
          [eventId],
        ),
      ]);
      if (!edition) fail(404, 'Edition not found.');
      res.json({
        edition: {
          ...edition,
          settings: json(edition.settings) || {},
          branding: json(edition.branding) || {},
        },
        days,
        gates,
        staff,
        operators,
        stations,
      });
    }),
  );
  router.put(
    '/admin/editions/:eventId/settings',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId);
      if (req.body.logo_url) await logoBuffer(req.body.logo_url);
      await transaction(async (db) => {
        const [[edition]] = await db.execute('SELECT * FROM ops_event_editions WHERE id=? FOR UPDATE', [
          eventId,
        ]);
        if (!edition) fail(404, 'Edition not found.');
        const input = editionInput({
          ...req.body,
          forum: edition.forum,
          edition_key: edition.edition_key,
          status: 'draft',
          ops_enabled: false,
        });
        const [[activity]] = await db.execute(
          'SELECT (SELECT COUNT(*) FROM ops_attendance_movements WHERE event_id=?)+(SELECT COUNT(*) FROM ops_meetings WHERE event_id=?) AS n',
          [eventId, eventId],
        );
        if (
          activity.n &&
          (input.starts_at.getTime() !== edition.starts_at.getTime() ||
            input.ends_at.getTime() !== edition.ends_at.getTime() ||
            input.timezone !== edition.timezone)
        )
          fail(
            409,
            'Dates and timezone cannot be changed after activity has been recorded. Create a separate edition for a new event.',
          );
        await db.execute(
          'UPDATE ops_event_editions SET name=?,starts_at=?,ends_at=?,timezone=?,venue=?,branding=? WHERE id=?',
          [
            input.name,
            input.starts_at,
            input.ends_at,
            input.timezone,
            input.venue,
            JSON.stringify({ ...(json(edition.branding) || {}), logo_url: req.body.logo_url || null }),
            eventId,
          ],
        );
        await audit(db, req.operationsActor, eventId, 'event_settings_updated', 'event_edition', eventId, {
          fields: ['name', 'starts_at', 'ends_at', 'timezone', 'venue'],
        });
      });
      res.json({ ok: true });
    }),
  );
  router.put(
    '/admin/editions/:eventId/days',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        days = req.body.days;
      if (!Array.isArray(days) || !days.length || days.length > 60)
        fail(422, 'Configure 1 to 60 event days.');
      await transaction(async (db) => {
        const [[edition]] = await db.execute('SELECT * FROM ops_event_editions WHERE id=? FOR UPDATE', [
          eventId,
        ]);
        if (!edition) fail(404, 'Edition not found.');
        const seen = new Set(),
          validated = [];
        for (const day of days) {
          const parsed = editionInput({
            forum: edition.forum,
            edition_key: edition.edition_key,
            name: edition.name,
            venue: edition.venue,
            timezone: edition.timezone,
            starts_at: day.opens_at,
            ends_at: day.closes_at,
          });
          const date = eventDateKey(parsed.starts_at, edition.timezone);
          if (parsed.starts_at < edition.starts_at || parsed.ends_at > edition.ends_at || seen.has(date))
            fail(422, 'Operating hours must be unique per event-local day and inside the event dates.');
          seen.add(date);
          validated.push({ date, ...parsed });
        }
        await db.execute('DELETE FROM ops_event_days WHERE event_id=?', [eventId]);
        for (const d of validated)
          await db.execute(
            'INSERT INTO ops_event_days(event_id,local_date,opens_at,closes_at) VALUES (?,?,?,?)',
            [eventId, d.date, d.starts_at, d.ends_at],
          );
        await audit(db, req.operationsActor, eventId, 'operating_hours_updated', 'event_edition', eventId, {
          days: validated.map((d) => d.date),
        });
      });
      res.json({ ok: true });
    }),
  );
  router.post(
    '/admin/editions/:eventId/gates',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        name = String(req.body.name || '').trim();
      if (!name || name.length > 100) fail(422, 'Enter a gate name.');
      await transaction(async (db) => {
        const [g] = await db.execute('INSERT INTO ops_gates(event_id,name) VALUES (?,?)', [eventId, name]);
        await audit(db, req.operationsActor, eventId, 'gate_created', 'gate', g.insertId);
      });
      res.status(201).json({ ok: true });
    }),
  );
  router.put(
    '/admin/editions/:eventId/staff/:id',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        userId = id(req.params.id),
        gateId = req.body.gate_id ? id(req.body.gate_id) : null;
      if (typeof req.body.is_active !== 'boolean') fail(422, 'Choose membership status.');
      await transaction(async (db) => {
        const [[staff]] = await db.execute("SELECT id FROM admin_users WHERE id=? AND role='event_staff'", [
          userId,
        ]);
        if (!staff) fail(422, 'Choose an event gate staff account.');
        if (gateId) {
          const [[gate]] = await db.execute('SELECT id FROM ops_gates WHERE id=? AND event_id=?', [
            gateId,
            eventId,
          ]);
          if (!gate) fail(422, 'Gate must belong to this edition.');
        }
        await db.execute(
          'INSERT INTO ops_staff_memberships(event_id,admin_user_id,gate_id,is_active) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE gate_id=VALUES(gate_id),is_active=VALUES(is_active)',
          [eventId, userId, gateId, req.body.is_active ? 1 : 0],
        );
        await audit(db, req.operationsActor, eventId, 'gate_staff_assigned', 'staff', userId, {
          gate_id: gateId,
          is_active: req.body.is_active,
        });
      });
      res.json({ ok: true });
    }),
  );
  router.put(
    '/admin/editions/:eventId/allocations/:id',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        allocationId = id(req.params.id),
        capacity = capacityValue(req.body.capacity);
      if (typeof req.body.is_active !== 'boolean') fail(422, 'Choose allocation status.');
      await transaction(async (db) => {
        await db.execute('SELECT id FROM ops_event_editions WHERE id=? FOR UPDATE', [eventId]);
        const [[count]] = await db.execute(
          "SELECT COUNT(*) AS n FROM ops_meetings WHERE allocation_id=? AND event_id=? AND status='in_progress'",
          [allocationId, eventId],
        );
        if (capacity !== null && count.n > capacity)
          fail(409, 'Capacity cannot be lower than the ongoing meeting count.');
        const [changed] = await db.execute(
          'UPDATE ops_booth_allocations SET capacity=?,is_active=? WHERE id=? AND event_id=?',
          [capacity, req.body.is_active ? 1 : 0, allocationId, eventId],
        );
        if (!changed.affectedRows) fail(404, 'Allocation not found.');
        await audit(
          db,
          req.operationsActor,
          eventId,
          'booth_settings_updated',
          'booth_allocation',
          allocationId,
          { capacity, is_active: req.body.is_active },
        );
      });
      res.json({ ok: true });
    }),
  );
  router.put(
    '/admin/editions/:eventId/operators/:id',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        membershipId = id(req.params.id),
        capacity = capacityValue(req.body.capacity);
      if (typeof req.body.is_active !== 'boolean') fail(422, 'Choose operator status.');
      await transaction(async (db) => {
        await db.execute('SELECT id FROM ops_event_editions WHERE id=? FOR UPDATE', [eventId]);
        const [[membership]] = await db.execute(
          'SELECT account_id FROM ops_operator_memberships WHERE id=? AND event_id=?',
          [membershipId, eventId],
        );
        if (!membership) fail(404, 'Membership not found.');
        const [[count]] = await db.execute(
          "SELECT COUNT(*) AS n FROM ops_meetings mm JOIN ops_operator_memberships om ON om.id=mm.operator_membership_id WHERE om.account_id=? AND mm.event_id=? AND mm.status='in_progress'",
          [membership.account_id, eventId],
        );
        if (capacity !== null && count.n > capacity)
          fail(409, 'Capacity cannot be lower than the ongoing meeting count.');
        await db.execute('UPDATE ops_operator_memberships SET capacity=?,is_active=? WHERE id=?', [
          capacity,
          req.body.is_active ? 1 : 0,
          membershipId,
        ]);
        await audit(
          db,
          req.operationsActor,
          eventId,
          'operator_settings_updated',
          'operator_membership',
          membershipId,
          { capacity, is_active: req.body.is_active },
        );
      });
      res.json({ ok: true });
    }),
  );
  router.post(
    '/admin/editions/:eventId/stations',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        allocationId = id(req.body.allocation_id),
        name = String(req.body.name || '').trim();
      if (!name || name.length > 80) fail(422, 'Enter a station name.');
      await transaction(async (db) => {
        const [[b]] = await db.execute('SELECT id FROM ops_booth_allocations WHERE id=? AND event_id=?', [
          allocationId,
          eventId,
        ]);
        if (!b) fail(422, 'Choose an allocation in this edition.');
        const [made] = await db.execute('INSERT INTO ops_meeting_stations(allocation_id,name) VALUES (?,?)', [
          allocationId,
          name,
        ]);
        await audit(
          db,
          req.operationsActor,
          eventId,
          'meeting_station_created',
          'meeting_station',
          made.insertId,
        );
      });
      res.status(201).json({ ok: true });
    }),
  );
}

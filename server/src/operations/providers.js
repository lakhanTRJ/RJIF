import { queueProviderWelcome } from './eventEmails.js';
import { eventDateKey } from './policy.js';
import rateLimit from 'express-rate-limit';
import { Router } from 'express';
import crypto from 'node:crypto';
import { query } from '../db.js';
import { issueCsrf, requireCsrf } from '../security.js';
import { operationsQuery as sql, withOperationsConnection } from './db.js';
import { wrap, fail, id, transaction, audit, json, capacityValue } from './transactions.js';
import { participantInput } from './participants.js';
import { operatorAccess, captureVisit, startMeeting, completeMeeting, outcomeOptions } from './meetings.js';
import { resolvePass } from './passes.js';
export function profileInput(input) {
  const fields = [
    'company_name',
    'description',
    'address',
    'contact_person',
    'designation',
    'email',
    'mobile',
    'whatsapp',
    'website',
    'social_links',
    'service_categories',
    'products_services',
    'highlights',
  ];
  const result = {};
  for (const key of fields) {
    const value = input[key] ?? '';
    if (
      typeof value !== 'string' ||
      value.length > (['description', 'products_services', 'highlights'].includes(key) ? 8000 : 2000)
    )
      fail(422, `Enter valid ${key}.`);
    result[key] = value.trim();
  }
  if (!result.company_name || result.company_name.length > 255) fail(422, 'A company name is required.');
  if (result.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email))
    fail(422, 'Enter a valid contact email.');
  if (result.website) {
    try {
      const url = new URL(result.website);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error();
    } catch {
      fail(422, 'Enter a valid public website URL.');
    }
  }
  return result;
}
export async function ownCompany(db, actor, eventId, organisationId) {
  const [[membership]] = await db.execute(
    'SELECT m.* FROM ops_operator_memberships m JOIN ops_booth_allocations b ON b.id=m.allocation_id AND b.organisation_id=m.organisation_id AND b.event_id=m.event_id WHERE m.account_id=? AND m.event_id=? AND m.organisation_id=? AND m.is_active=1',
    [actor.id, id(eventId), id(organisationId)],
  );
  if (!membership) fail(404, 'Company not found.');
  return membership;
}
export const operationsProviderRouter = Router();
operationsProviderRouter.use(
  wrap(async (req, res, next) => {
    if (!req.session?.providerId) fail(401, 'Please log in with your service provider account.');
    const [account] = await query('SELECT id,is_active,auth_version FROM provider_accounts WHERE id=?', [
      req.session.providerId,
    ]);
    if (!account?.is_active || Number(account.auth_version) !== Number(req.session.providerVersion))
      fail(401, 'Please log in again.');
    req.operationsActor = { ...account, kind: 'provider' };
    next();
  }),
);
operationsProviderRouter.get(
  '/editions/:eventId/companies/:organisationId/stations',
  wrap(async (req, res) => {
    const rows = await withOperationsConnection(async (db) => {
      const membership = await ownCompany(
        db,
        req.operationsActor,
        req.params.eventId,
        req.params.organisationId,
      );
      return (
        await db.execute(
          'SELECT s.name,EXISTS(SELECT 1 FROM ops_meetings m WHERE m.allocation_id=s.allocation_id AND m.station=s.name AND m.status="in_progress") AS occupied FROM ops_meeting_stations s WHERE s.allocation_id=? AND s.is_active=1 ORDER BY s.name',
          [membership.allocation_id],
        )
      )[0];
    });
    res.json(rows);
  }),
);
operationsProviderRouter.get(
  '/session',
  wrap(async (req, res) =>
    res.json({
      csrfToken: issueCsrf(req),
      outcomes: outcomeOptions,
      memberships: await sql(
        'SELECT m.id,m.event_id,m.organisation_id,m.allocation_id,m.capacity,b.booth_code,e.name,e.edition_key,e.timezone,e.ops_enabled,e.status,e.settings FROM ops_operator_memberships m JOIN ops_event_editions e ON e.id=m.event_id JOIN ops_booth_allocations b ON b.id=m.allocation_id AND b.organisation_id=m.organisation_id WHERE m.account_id=? AND m.is_active=1 ORDER BY e.starts_at DESC',
        [req.operationsActor.id],
      ).then((rows) =>
        rows.map((row) => ({
          ...row,
          outcomes: json(row.settings)?.meeting_outcomes || outcomeOptions,
          settings: undefined,
        })),
      ),
    }),
  ),
);
operationsProviderRouter.use(
  '/meetings',
  rateLimit({
    windowMs: 60000,
    limit: 180,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => String(req.operationsActor.id),
  }),
);
for (const action of ['preview', 'capture', 'start', 'complete', 'cancel'])
  operationsProviderRouter.post(
    `/meetings/${action}`,
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.body.event_id),
        membershipId = id(req.body.membership_id),
        actor = req.operationsActor;
      if (action === 'preview') {
        const result = await withOperationsConnection(async (db) => {
          const membership = await operatorAccess(db, actor, membershipId, eventId);
          const { pass, participant } = await resolvePass(db, eventId, req.body.credential, {
            allowManual: true,
          });
          if (participant.category !== 'delegate') fail(422, 'Scan a delegate pass.');
          const [history] = await db.execute(
            'SELECT id,status,started_at,ended_at,rating FROM ops_meetings WHERE participant_id=? AND organisation_id=? ORDER BY id DESC LIMIT 10',
            [participant.id, membership.organisation_id],
          );
          return {
            participant: {
              id: participant.id,
              full_name: participant.full_name,
              company: participant.company,
              designation: participant.designation,
              photo_asset_id: participant.photo_asset_id,
              service_interests: json(participant.service_interests) || [],
              product_interests: json(participant.product_interests) || [],
            },
            pass_number: pass.pass_number,
            history,
          };
        });
        return res.json(result);
      }
      if (action === 'capture')
        return res.json(
          await captureVisit({
            eventId,
            actor,
            membershipId,
            credential: req.body.credential,
            requestKey: req.body.request_key,
          }),
        );
      if (action === 'start')
        return res.json(
          await startMeeting({
            eventId,
            actor,
            membershipId,
            credential: req.body.credential,
            requestKey: req.body.request_key,
            station: req.body.station || null,
          }),
        );
      res.json(
        await completeMeeting({
          eventId,
          actor,
          membershipId,
          meetingId: id(req.body.meeting_id),
          requestKey: req.body.request_key,
          cancel: action === 'cancel',
          reason: String(req.body.reason || '').slice(0, 1000),
          feedback: req.body.feedback || {},
        }),
      );
    }),
  );
operationsProviderRouter.get(
  '/editions/:eventId/companies/:organisationId/meetings',
  wrap(async (req, res) => {
    await withOperationsConnection((db) =>
      ownCompany(db, req.operationsActor, req.params.eventId, req.params.organisationId),
    );
    const status = ['in_progress', 'completed', 'cancelled'].includes(req.query.status)
        ? req.query.status
        : null,
      page = Math.max(1, Math.floor(Number(req.query.page) || 1));
    const filter = ' WHERE m.event_id=? AND m.organisation_id=?' + (status ? ' AND m.status=?' : ''),
      values = [id(req.params.eventId), id(req.params.organisationId), ...(status ? [status] : [])];
    const [totals, items] = await Promise.all([
      sql(
        "SELECT m.status,COUNT(*) AS total,COALESCE(SUM(TRIM(COALESCE(m.notes,''))=''),0) AS notes_pending,AVG(m.duration_seconds) AS average_duration FROM ops_meetings m WHERE m.event_id=? AND m.organisation_id=? GROUP BY m.status",
        values.slice(0, 2),
      ),
      sql(
        'SELECT m.*,p.full_name,p.company,p.designation,p.email,p.mobile,b.booth_code FROM ops_meetings m JOIN ops_participants p ON p.id=m.participant_id JOIN ops_booth_allocations b ON b.id=m.allocation_id' +
          filter +
          ' ORDER BY m.id DESC LIMIT 15 OFFSET ' +
          Math.min(150000, (page - 1) * 15),
        values,
      ),
    ]);
    res.json({ totals, items, page });
  }),
);
for (const method of ['get', 'put'])
  operationsProviderRouter[method](
    '/editions/:eventId/companies/:organisationId/profile',
    ...(method === 'put' ? [requireCsrf] : []),
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        organisationId = id(req.params.organisationId);
      const result = await transaction(async (db) => {
        await db.execute('SELECT id FROM ops_event_editions WHERE id=? FOR UPDATE', [eventId]);
        await ownCompany(db, req.operationsActor, eventId, organisationId);
        if (method === 'put') {
          const details = profileInput(req.body);
          await db.execute(
            "UPDATE ops_provider_profiles SET details=?,approval_status='pending',approved_by=NULL WHERE event_id=? AND organisation_id=?",
            [JSON.stringify(details), eventId, organisationId],
          );
          await audit(
            db,
            req.operationsActor,
            eventId,
            'provider_profile_submitted',
            'organisation',
            organisationId,
            { fields: Object.keys(details) },
          );
        }
        const [[profile]] = await db.execute(
          'SELECT details,approval_status FROM ops_provider_profiles WHERE event_id=? AND organisation_id=?',
          [eventId, organisationId],
        );
        return { ...profile, details: json(profile?.details) || {} };
      });
      res.json(result);
    }),
  );
operationsProviderRouter.get(
  '/editions/:eventId/companies/:organisationId/representatives',
  wrap(async (req, res) => {
    await withOperationsConnection((db) =>
      ownCompany(db, req.operationsActor, req.params.eventId, req.params.organisationId),
    );
    res.json(
      await sql(
        'SELECT p.* FROM ops_representatives r JOIN ops_participants p ON p.id=r.participant_id WHERE p.event_id=? AND r.organisation_id=? ORDER BY p.full_name',
        [id(req.params.eventId), id(req.params.organisationId)],
      ),
    );
  }),
);
operationsProviderRouter.post(
  '/editions/:eventId/companies/:organisationId/representatives',
  requireCsrf,
  wrap(async (req, res) => {
    const input = participantInput(req.body),
      eventId = id(req.params.eventId),
      organisationId = id(req.params.organisationId);
    const made = await transaction(async (db) => {
      await db.execute('SELECT id FROM ops_event_editions WHERE id=? FOR UPDATE', [eventId]);
      await ownCompany(db, req.operationsActor, eventId, organisationId);
      const fields = Object.keys(input);
      const [created] = await db.execute(
        `INSERT INTO ops_participants(public_id,event_id,category,${fields.join(',')}) VALUES (?,?,'provider_representative',${fields.map(() => '?').join(',')})`,
        [crypto.randomUUID(), eventId, ...Object.values(input)],
      );
      await db.execute('INSERT INTO ops_representatives(participant_id,organisation_id) VALUES (?,?)', [
        created.insertId,
        organisationId,
      ]);
      await audit(
        db,
        req.operationsActor,
        eventId,
        'representative_submitted',
        'participant',
        created.insertId,
        { organisation_id: organisationId },
      );
      return created.insertId;
    });
    res.status(201).json({ id: made });
  }),
);
operationsProviderRouter.put(
  '/editions/:eventId/companies/:organisationId/representatives/:participantId',
  requireCsrf,
  wrap(async (req, res) => {
    const eventId = id(req.params.eventId),
      organisationId = id(req.params.organisationId),
      participantId = id(req.params.participantId),
      input = participantInput(req.body, { partial: true });
    if (!Object.keys(input).length) fail(422, 'Enter representative details to update.');
    await transaction(async (db) => {
      await db.execute('SELECT id FROM ops_event_editions WHERE id=? FOR UPDATE', [eventId]);
      await ownCompany(db, req.operationsActor, eventId, organisationId);
      const [[person]] = await db.execute(
        'SELECT p.id FROM ops_participants p JOIN ops_representatives r ON r.participant_id=p.id WHERE p.id=? AND p.event_id=? AND r.organisation_id=? FOR UPDATE',
        [participantId, eventId, organisationId],
      );
      if (!person) fail(404, 'Representative not found.');
      await db.execute(
        `UPDATE ops_participants SET ${Object.keys(input)
          .map((key) => `${key}=?`)
          .join(',')},approval_status='pending',approval_mode='admin' WHERE id=?`,
        [...Object.values(input), participantId],
      );
      await audit(db, req.operationsActor, eventId, 'representative_updated', 'participant', participantId, {
        fields: Object.keys(input),
        organisation_id: organisationId,
      });
    });
    res.json({ id: participantId, approval_status: 'pending' });
  }),
);
async function assignedProviderBooth(db, edition, code, lock = false) {
  if (edition.forum !== 'india') fail(422, 'Choose an assigned booth for this event forum.');
  const [[booth]] = await db.execute(
    `SELECT b.code,b.event_year,b.allocation_name,b.status,b.active_booking_id,s.status AS booking_status,s.event_year AS booking_year,s.booth_code AS booking_booth FROM service_booths b LEFT JOIN service_bookings s ON s.id=b.active_booking_id WHERE b.code=?${lock ? ' FOR UPDATE' : ''}`,
    [code],
  );
  const year = Number(eventDateKey(edition.starts_at, edition.timezone).slice(0, 4));
  if (
    !booth ||
    booth.status !== 'booked' ||
    !String(booth.allocation_name || '').trim() ||
    Number(booth.event_year) !== year
  )
    fail(
      422,
      'This company is no longer assigned to a booked booth for this event. Refresh the provider list.',
    );
  return {
    booth_code: booth.code,
    company_name: booth.allocation_name.trim(),
    legacy_booking_id:
      booth.booking_status === 'paid' &&
      Number(booth.booking_year) === year &&
      booth.booking_booth === booth.code
        ? booth.active_booking_id
        : null,
  };
}
export function mountProviderManagement(router) {
  router.get(
    '/admin/editions/:eventId/provider-options',
    wrap(async (req, res) => {
      const result = await withOperationsConnection(async (db) => {
        const [[edition]] = await db.execute('SELECT * FROM ops_event_editions WHERE id=?', [
          id(req.params.eventId),
        ]);
        if (!edition) fail(404, 'Edition not found.');
        if (edition.forum !== 'india') return [];
        const year = Number(eventDateKey(edition.starts_at, edition.timezone).slice(0, 4));
        const [booths] = await db.execute(
          "SELECT code AS booth_code,TRIM(allocation_name) AS company_name FROM service_booths WHERE event_year=? AND status='booked' AND TRIM(COALESCE(allocation_name,''))<>'' ORDER BY allocation_name,code",
          [year],
        );
        const [assigned] = await db.execute('SELECT booth_code FROM ops_booth_allocations WHERE event_id=?', [
          edition.id,
        ]);
        const used = new Set(assigned.map((b) => b.booth_code.toLowerCase()));
        return booths.filter((b) => !used.has(b.booth_code.toLowerCase()));
      });
      res.json(result);
    }),
  );
  router.get(
    '/rm/editions/:eventId/provider-directory/:organisationId',
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        orgId = id(req.params.organisationId);
      const [membership] = await sql(
        'SELECT id FROM ops_staff_memberships WHERE event_id=? AND admin_user_id=? AND is_active=1',
        [eventId, req.operationsActor.id],
      );
      if (!membership) fail(403, 'Edition not assigned.');
      const [profile] = await sql(
        "SELECT COALESCE(approved_details,details) AS details FROM ops_provider_profiles WHERE event_id=? AND organisation_id=? AND (approval_status='approved' OR approved_details IS NOT NULL)",
        [eventId, orgId],
      );
      if (!profile) fail(404, 'Approved provider not found.');
      const [booths, assets] = await Promise.all([
        sql(
          'SELECT booth_code FROM ops_booth_allocations WHERE event_id=? AND organisation_id=? AND is_active=1',
          [eventId, orgId],
        ),
        sql(
          'SELECT id,kind,original_name FROM ops_provider_assets WHERE event_id=? AND organisation_id=? AND is_approved=1',
          [eventId, orgId],
        ),
      ]);
      res.json({ details: json(profile.details), booths: booths.map((b) => b.booth_code), assets });
    }),
  );

  router.get(
    '/admin/editions/:eventId/providers/:organisationId/representatives',
    wrap(async (req, res) =>
      res.json(
        await sql(
          'SELECT p.* FROM ops_participants p JOIN ops_representatives r ON r.participant_id=p.id WHERE p.event_id=? AND r.organisation_id=? ORDER BY p.full_name',
          [id(req.params.eventId), id(req.params.organisationId)],
        ),
      ),
    ),
  );
  router.post(
    '/admin/editions/:eventId/providers/:organisationId/representatives',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        organisationId = id(req.params.organisationId),
        input = participantInput(req.body);
      const created = await transaction(async (db) => {
        const [[profile]] = await db.execute(
          'SELECT id FROM ops_provider_profiles WHERE event_id=? AND organisation_id=?',
          [eventId, organisationId],
        );
        if (!profile) fail(404, 'Provider not found.');
        const keys = Object.keys(input);
        const [p] = await db.execute(
          `INSERT INTO ops_participants(public_id,event_id,category,${keys.join(',')}) VALUES (?,?,'provider_representative',${keys.map(() => '?').join(',')})`,
          [crypto.randomUUID(), eventId, ...Object.values(input)],
        );
        await db.execute('INSERT INTO ops_representatives(participant_id,organisation_id) VALUES (?,?)', [
          p.insertId,
          organisationId,
        ]);
        await audit(db, req.operationsActor, eventId, 'representative_created', 'participant', p.insertId, {
          organisation_id: organisationId,
        });
        return p.insertId;
      });
      res.status(201).json({ id: created });
    }),
  );

  router.get(
    '/admin/editions/:eventId/providers',
    wrap(async (req, res) =>
      res.json(
        await sql(
          'SELECT pr.*,o.name,b.id AS allocation_id,b.booth_code,b.capacity,b.legacy_booking_id FROM ops_provider_profiles pr JOIN ops_provider_organisations o ON o.id=pr.organisation_id LEFT JOIN ops_booth_allocations b ON b.event_id=pr.event_id AND b.organisation_id=pr.organisation_id WHERE pr.event_id=? ORDER BY o.name',
          [id(req.params.eventId)],
        ),
      ),
    ),
  );
  router.post(
    '/admin/editions/:eventId/providers',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        sourceCode = String(req.body.source_booth_code || '').trim();
      let details,
        booth = String(req.body.booth_code || '').trim(),
        bookingId = req.body.legacy_booking_id ? id(req.body.legacy_booking_id) : null;
      const capacity = capacityValue(req.body.capacity);
      const created = await transaction(async (db) => {
        const [[edition]] = await db.execute('SELECT * FROM ops_event_editions WHERE id=? FOR UPDATE', [
          eventId,
        ]);
        if (!edition) fail(404, 'Edition not found.');
        if (sourceCode) {
          const source = await assignedProviderBooth(db, edition, sourceCode, true);
          booth = source.booth_code;
          bookingId = source.legacy_booking_id;
          details = profileInput({ ...req.body, company_name: source.company_name });
        } else details = profileInput(req.body);
        if (!booth || booth.length > 40) fail(422, 'Enter a booth code.');
        const [[alreadyAssigned]] = await db.execute(
          'SELECT id FROM ops_booth_allocations WHERE event_id=? AND booth_code=?',
          [eventId, booth],
        );
        if (alreadyAssigned) fail(409, 'This booth already has a service provider profile for this edition.');

        if (bookingId) {
          const [[booking]] = await db.execute(
            'SELECT company,booth_code,event_year,status FROM service_bookings WHERE id=?',
            [bookingId],
          );
          if (
            !booking ||
            booking.status !== 'paid' ||
            booking.booth_code !== booth ||
            edition.forum !== 'india' ||
            String(booking.event_year) !==
              new Intl.DateTimeFormat('en', { timeZone: edition.timezone, year: 'numeric' }).format(
                edition.starts_at,
              )
          )
            fail(422, 'Choose a paid booth booking for this event and booth.');
        }
        const [org] = await db.execute(
          'INSERT INTO ops_provider_organisations(public_id,name) VALUES (?,?)',
          [crypto.randomUUID(), details.company_name],
        );
        await db.execute(
          'INSERT INTO ops_provider_profiles(event_id,organisation_id,details) VALUES (?,?,?)',
          [eventId, org.insertId, JSON.stringify(details)],
        );
        const [allocation] = await db.execute(
          'INSERT INTO ops_booth_allocations(event_id,organisation_id,booth_code,capacity,legacy_booking_id) VALUES (?,?,?,?,?)',
          [eventId, org.insertId, booth, capacity, bookingId],
        );
        await audit(db, req.operationsActor, eventId, 'provider_created', 'organisation', org.insertId, {
          allocation_id: allocation.insertId,
          source_booth_code: sourceCode || null,
        });
        return { organisation_id: org.insertId, allocation_id: allocation.insertId };
      });
      res.status(201).json(created);
    }),
  );
  router.put(
    '/admin/editions/:eventId/providers/:organisationId',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        org = id(req.params.organisationId),
        details = profileInput(req.body),
        approval = req.body.approval_status;
      if (!['draft', 'pending', 'approved', 'rejected'].includes(approval))
        fail(422, 'Choose a profile approval status.');
      await transaction(async (db) => {
        await db.execute('SELECT id FROM ops_event_editions WHERE id=? FOR UPDATE', [eventId]);
        const [changed] = await db.execute(
          `UPDATE ops_provider_profiles SET details=?,approval_status=?,approved_by=?,approved_details=CASE WHEN ?='approved' THEN ? ELSE approved_details END WHERE event_id=? AND organisation_id=?`,
          [
            JSON.stringify(details),
            approval,
            approval === 'approved' ? req.operationsActor.id : null,
            approval,
            JSON.stringify(details),
            eventId,
            org,
          ],
        );
        if (!changed.affectedRows) fail(404, 'Provider not found.');
        if (approval === 'approved') {
          const [operators] = await db.execute(
            'SELECT DISTINCT account_id FROM ops_operator_memberships WHERE event_id=? AND organisation_id=? AND is_active=1',
            [eventId, org],
          );
          for (const operator of operators)
            await queueProviderWelcome(db, eventId, operator.account_id, req.operationsActor.id);
        }
        await audit(db, req.operationsActor, eventId, 'provider_reviewed', 'organisation', org, {
          approval_status: approval,
        });
      });
      res.json({ ok: true });
    }),
  );
  router.post(
    '/admin/editions/:eventId/operators',
    requireCsrf,
    wrap(async (req, res) => {
      const eventId = id(req.params.eventId),
        allocationId = id(req.body.allocation_id),
        accountId = id(req.body.account_id),
        capacity = capacityValue(req.body.capacity);
      const result = await transaction(async (db) => {
        await db.execute('SELECT id FROM ops_event_editions WHERE id=? FOR UPDATE', [eventId]);
        const [[b]] = await db.execute(
          'SELECT organisation_id FROM ops_booth_allocations WHERE id=? AND event_id=?',
          [allocationId, eventId],
        );
        const [[account]] = await db.execute('SELECT id FROM provider_accounts WHERE id=? AND is_active=1', [
          accountId,
        ]);
        if (!b || !account) fail(422, 'Choose an active account and booth in this edition.');
        const [made] = await db.execute(
          'INSERT INTO ops_operator_memberships(event_id,organisation_id,allocation_id,account_id,capacity) VALUES (?,?,?,?,?)',
          [eventId, b.organisation_id, allocationId, accountId, capacity],
        );
        await audit(
          db,
          req.operationsActor,
          eventId,
          'operator_assigned',
          'operator_membership',
          made.insertId,
          { account_id: accountId, allocation_id: allocationId },
        );
        const emailQueued = await queueProviderWelcome(db, eventId, accountId, req.operationsActor.id);
        return { id: made.insertId, email_queued: emailQueued };
      });
      res.status(201).json(result);
    }),
  );
  for (const role of ['admin', 'rm'])
    router.get(
      `/${role}/editions/:eventId/provider-directory`,
      wrap(async (req, res) => {
        const eventId = id(req.params.eventId);
        if (role === 'rm') {
          const [m] = await sql(
            'SELECT id FROM ops_staff_memberships WHERE event_id=? AND admin_user_id=? AND is_active=1',
            [eventId, req.operationsActor.id],
          );
          if (!m) fail(403, 'Edition not assigned.');
        }
        res.json(
          (
            await sql(
              "SELECT pr.organisation_id,COALESCE(pr.approved_details,pr.details) AS details,b.booth_code FROM ops_provider_profiles pr LEFT JOIN ops_booth_allocations b ON b.event_id=pr.event_id AND b.organisation_id=pr.organisation_id WHERE pr.event_id=? AND (pr.approved_details IS NOT NULL OR pr.approval_status='approved') ORDER BY pr.id",
              [eventId],
            )
          ).map((r) => ({ ...r, details: json(r.details) })),
        );
      }),
    );
}

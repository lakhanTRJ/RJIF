import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { pool, query } from '../src/db.js';
import { operationsPool, operationsQuery as sql, withOperationsConnection } from '../src/operations/db.js';
import { issueIndividualPass, resolvePass } from '../src/operations/passes.js';
import { startMeeting, completeMeeting, captureVisit } from '../src/operations/meetings.js';
import { recordAttendance } from '../src/operations/attendance.js';
const uuid = () => crypto.randomUUID();
test(
  'live operations serialise attendance and cross-booth walk-ins, enforce capacities across devices, preserve repeat visits and edition isolation',
  { skip: process.env.RJIF_OPERATIONS_INTEGRATION !== '1' },
  async () => {
    assert.equal(config.db.database, 'rjif_operations_test');
    assert.equal(config.env, 'test');
    assert.equal(Number(config.db.port), 3313);
    const suffix = uuid().slice(0, 8),
      staff = [],
      events = [],
      organisations = [],
      accounts = [],
      allocations = [],
      memberships = [],
      delegates = [],
      passes = [];
    const previous = config.eventOperationsEnabled;
    let gateId, actor, gateActor;
    try {
      config.eventOperationsEnabled = true;
      for (const role of ['administrator', 'event_staff']) {
        const made = await query(
          'INSERT INTO admin_users(email,password_hash,role,is_active) VALUES (?,?,?,1)',
          [`${role}-${suffix}@example.invalid`, await bcrypt.hash('Isolated-live-test-2027!', 4), role],
        );
        staff.push(made.insertId);
      }
      actor = { id: staff[0], role: 'administrator', is_active: 1 };
      gateActor = { id: staff[1], role: 'event_staff', is_active: 1 };
      for (const forum of ['india', 'south']) {
        const made = await sql(
          "INSERT INTO ops_event_editions(public_id,forum,edition_key,name,starts_at,ends_at,timezone,venue,status,ops_enabled,created_by) VALUES (?,?,?,'Synthetic live test',UTC_TIMESTAMP()-INTERVAL 1 DAY,UTC_TIMESTAMP()+INTERVAL 1 DAY,'UTC','Test','open',1,?)",
          [uuid(), forum, `live-${suffix}`, staff[0]],
        );
        events.push(made.insertId);
        await sql(
          'INSERT INTO ops_event_days(event_id,local_date,opens_at,closes_at) VALUES (?,UTC_DATE(),UTC_TIMESTAMP()-INTERVAL 1 DAY,UTC_TIMESTAMP()+INTERVAL 1 DAY)',
          [made.insertId],
        );
      }
      const gate = await sql("INSERT INTO ops_gates(event_id,name) VALUES (?,'Synthetic gate')", [events[0]]);
      gateId = gate.insertId;
      await sql('INSERT INTO ops_staff_memberships(event_id,admin_user_id,gate_id) VALUES (?,?,?)', [
        events[0],
        staff[1],
        gateId,
      ]);
      for (let n = 0; n < 2; n++) {
        const org = await sql('INSERT INTO ops_provider_organisations(public_id,name) VALUES (?,?)', [
          uuid(),
          `Provider ${n}`,
        ]);
        organisations.push(org.insertId);
        await sql(
          "INSERT INTO ops_provider_profiles(event_id,organisation_id,details,approval_status) VALUES (?,?,'{}','approved')",
          [events[0], org.insertId],
        );
        const booth = await sql(
          'INSERT INTO ops_booth_allocations(event_id,organisation_id,booth_code,capacity) VALUES (?,?,?,1)',
          [events[0], org.insertId, `T-${n}`],
        );
        allocations.push(booth.insertId);
        const account = await query(
          "INSERT INTO provider_accounts(email,company_name,company_key,password_hash,booth_code,event_year) VALUES (?,? ,?,?,'BR-1',2027)",
          [
            `operator-${n}-${suffix}@example.invalid`,
            `Provider ${n}`,
            crypto.randomBytes(32).toString('hex'),
            await bcrypt.hash('Isolated-live-test-2027!', 4),
          ],
        );
        accounts.push(account.insertId);
        const membership = await sql(
          'INSERT INTO ops_operator_memberships(event_id,organisation_id,allocation_id,account_id,capacity) VALUES (?,?,?,?,1)',
          [events[0], org.insertId, booth.insertId, account.insertId],
        );
        memberships.push(membership.insertId);
      }
      for (let n = 0; n < 4; n++) {
        const participant = await sql(
          "INSERT INTO ops_participants(public_id,event_id,full_name,company,approval_status) VALUES (?,?,?,'Synthetic jeweller','approved')",
          [uuid(), events[0], `Delegate ${n}`],
        );
        delegates.push(participant.insertId);
        passes.push(await issueIndividualPass(events[0], participant.insertId, actor));
      }
      const gateScan = (index, direction, key = uuid()) =>
        recordAttendance({
          eventId: events[0],
          actor: gateActor,
          credential: passes[index].token,
          direction,
          gateId,
          requestKey: key,
        });
      await assert.rejects(gateScan(0, 'out'), { status: 409 });
      const parallel = await Promise.all([gateScan(0, 'in'), gateScan(0, 'in')]);
      assert.deepEqual(parallel.map((r) => r.result).sort(), ['already_inside', 'checked_in']);
      assert.equal(
        (
          await sql(
            "SELECT COUNT(*) AS n FROM ops_attendance_movements WHERE participant_id=? AND direction='in'",
            [delegates[0]],
          )
        )[0].n,
        1,
      );
      const key = uuid(),
        out = await gateScan(0, 'out', key);
      assert.equal((await gateScan(0, 'out', key)).movement_id, out.movement_id);
      await assert.rejects(gateScan(0, 'in', key), { status: 409 });
      assert.equal((await gateScan(0, 'in')).result, 'checked_in');
      await assert.rejects(
        recordAttendance({
          eventId: events[1],
          actor: gateActor,
          credential: passes[0].token,
          direction: 'in',
          gateId,
          requestKey: uuid(),
        }),
        { status: 403 },
      );
      await assert.rejects(
        withOperationsConnection((db) => resolvePass(db, events[1], passes[0].token)),
        { status: 404 },
      );
      const providerActor = (n) => ({ kind: 'provider', id: accounts[n], is_active: 1 });
      const start = (n, delegate, key = uuid()) =>
        startMeeting({
          eventId: events[0],
          actor: providerActor(n),
          membershipId: memberships[n],
          credential: passes[delegate].token,
          requestKey: key,
        });
      // A booth scan can preview; only Start Meeting mutates attendance and meeting state.
      const app = createApp(),
        operatorA = request.agent(app),
        operatorB = request.agent(app),
        device2 = request.agent(app);
      for (const [n, agent] of [
        [0, operatorA],
        [1, operatorB],
        [0, device2],
      ])
        assert.equal(
          (
            await agent.post('/api/provider/login').send({
              email: `operator-${n}-${suffix}@example.invalid`,
              password: 'Isolated-live-test-2027!',
            })
          ).status,
          200,
        );
      const csrf = (await operatorA.get('/api/ops/provider/session')).body.csrfToken;
      assert.equal((await operatorA.get('/api/provider/session')).body.operationsReady, true);
      await sql('UPDATE ops_operator_memberships SET is_active=0 WHERE id=?', [memberships[0]]);
      assert.equal((await operatorA.get('/api/provider/session')).body.operationsReady, false);
      await sql('UPDATE ops_operator_memberships SET is_active=1 WHERE id=?', [memberships[0]]);

      const preview = await operatorA
        .post('/api/ops/provider/meetings/preview')
        .set('X-CSRF-Token', csrf)
        .send({ event_id: events[0], membership_id: memberships[0], credential: passes[1].token });
      assert.equal(preview.status, 200, JSON.stringify(preview.body));
      assert.equal(
        (await sql('SELECT COUNT(*) AS n FROM ops_meetings WHERE event_id=?', [events[0]]))[0].n,
        0,
      );
      assert.equal(
        (await sql('SELECT COUNT(*) AS n FROM ops_presence WHERE participant_id=?', [delegates[1]]))[0].n,
        0,
      );
      const first = await start(0, 1);
      assert.equal(first.attendance, 'checked_in');
      assert.equal((await start(0, 1)).result, 'already_in_progress');
      const next = await start(1, 1);
      assert.deepEqual(next.previous_meetings_completed, [first.meeting_id]);
      assert.equal(
        (await sql('SELECT status FROM ops_meetings WHERE id=?', [first.meeting_id]))[0].status,
        'completed',
      );
      const occupancy = await start(0, 2);
      await assert.rejects(start(0, 1), { status: 409 });
      assert.equal(
        (await sql('SELECT status FROM ops_meetings WHERE id=?', [next.meeting_id]))[0].status,
        'in_progress',
      );
      await assert.rejects(start(0, 3), { status: 409 });
      assert.equal(
        (await sql('SELECT COUNT(*) AS n FROM ops_presence WHERE participant_id=?', [delegates[3]]))[0].n,
        0,
      );
      // Different organisations cannot list each other's meetings.
      assert.equal(
        (
          await operatorB.get(
            `/api/ops/provider/editions/${events[0]}/companies/${organisations[0]}/meetings`,
          )
        ).status,
        404,
      );
      const finish = (n, meetingId, feedback = {}, requestKey = uuid()) =>
        completeMeeting({
          eventId: events[0],
          actor: providerActor(n),
          membershipId: memberships[n],
          meetingId,
          feedback,
          requestKey,
        });
      await assert.rejects(finish(1, occupancy.meeting_id), { status: 404 });
      await assert.rejects(finish(0, occupancy.meeting_id, { rating: 6 }), { status: 422 });
      assert.equal(
        (
          await finish(0, occupancy.meeting_id, {
            rating: 5,
            outcome: 'Highly interested',
            follow_up: 'Send catalogue',
          })
        ).status,
        'completed',
      );
      const repeat = await start(0, 2);
      assert.notEqual(repeat.meeting_id, occupancy.meeting_id);
      await finish(0, repeat.meeting_id, { notes: 'Send the catalogue after the event.' });
      const [noted] = await sql('SELECT notes,rating FROM ops_meetings WHERE id=?', [repeat.meeting_id]);
      assert.equal(noted.notes, 'Send the catalogue after the event.');
      assert.equal(noted.rating, null);
      await finish(1, next.meeting_id);
      // Two devices share one account capacity even when booth capacity is unlimited.
      await sql('UPDATE ops_booth_allocations SET capacity=NULL WHERE id=?', [allocations[0]]);
      const concurrent = await Promise.allSettled([start(0, 0), start(0, 3)]);
      assert.equal(concurrent.filter((r) => r.status === 'fulfilled').length, 1);
      assert.equal(concurrent.find((r) => r.status === 'rejected').reason.status, 409);
      const ongoing = concurrent.find((r) => r.status === 'fulfilled').value;
      const cancelKey = uuid();
      const cancelled = await completeMeeting({
        eventId: events[0],
        actor: providerActor(0),
        membershipId: memberships[0],
        meetingId: ongoing.meeting_id,
        requestKey: cancelKey,
        cancel: true,
        reason: 'Test cancellation',
      });
      assert.equal(cancelled.status, 'cancelled');
      assert.equal(
        (
          await completeMeeting({
            eventId: events[0],
            actor: providerActor(0),
            membershipId: memberships[0],
            meetingId: ongoing.meeting_id,
            requestKey: cancelKey,
            cancel: true,
            reason: 'Test cancellation',
          })
        ).status,
        'cancelled',
      );
      // Representative passes work at gates, but never start delegate BSM meetings.
      const rep = await sql(
        "INSERT INTO ops_participants(public_id,event_id,category,full_name,approval_status) VALUES (?,?,'provider_representative','Representative','approved')",
        [uuid(), events[0]],
      );
      delegates.push(rep.insertId);
      await sql('INSERT INTO ops_representatives(participant_id,organisation_id) VALUES (?,?)', [
        rep.insertId,
        organisations[0],
      ]);
      const repPass = await issueIndividualPass(events[0], rep.insertId, actor);
      assert.equal(
        (
          await recordAttendance({
            eventId: events[0],
            actor: gateActor,
            credential: repPass.token,
            direction: 'in',
            gateId,
            requestKey: uuid(),
          })
        ).result,
        'checked_in',
      );
      await assert.rejects(
        startMeeting({
          eventId: events[0],
          actor: providerActor(0),
          membershipId: memberships[0],
          credential: repPass.token,
          requestKey: uuid(),
        }),
        { status: 422 },
      );
      // Single-scan captures are final immediately, without start/end or capacity occupancy.
      const fresh = await sql(
        "INSERT INTO ops_participants(public_id,event_id,full_name,company,approval_status) VALUES (?,?,'Single scan delegate','Capture company','approved')",
        [uuid(), events[0]],
      );
      delegates.push(fresh.insertId);
      const capturedPass = await issueIndividualPass(events[0], fresh.insertId, actor);
      const capture = (requestKey = uuid()) =>
        captureVisit({
          eventId: events[0],
          actor: providerActor(0),
          membershipId: memberships[0],
          credential: capturedPass.token,
          requestKey,
        });
      const captured = await Promise.all([capture(), capture()]);
      assert.equal(captured[0].meeting_id, captured[1].meeting_id);
      assert.deepEqual(captured.map((r) => r.result).sort(), ['already_captured', 'captured']);
      const [record] = await sql('SELECT status,duration_seconds,ended_at FROM ops_meetings WHERE id=?', [
        captured[0].meeting_id,
      ]);
      assert.equal(record.status, 'completed');
      assert.equal(record.duration_seconds, 0);
      assert.ok(record.ended_at);
      assert.equal(
        (await sql('SELECT is_inside FROM ops_presence WHERE participant_id=?', [fresh.insertId]))[0]
          .is_inside,
        1,
      );
      assert.equal(
        (await sql('SELECT COUNT(*) AS n FROM ops_meetings WHERE participant_id=?', [fresh.insertId]))[0].n,
        1,
      );
      await finish(0, captured[0].meeting_id, { notes: 'Single scan follow-up' });
      assert.equal((await capture()).notes, 'Single scan follow-up');
      const httpCapture = await operatorA
        .post('/api/ops/provider/meetings/capture')
        .set('X-CSRF-Token', csrf)
        .send({
          event_id: events[0],
          membership_id: memberships[0],
          credential: capturedPass.token,
          request_key: uuid(),
        });
      assert.equal(httpCapture.status, 200, JSON.stringify(httpCapture.body));
      assert.equal(httpCapture.body.meeting_id, captured[0].meeting_id);
      const adminAgent = request.agent(app);
      assert.equal(
        (
          await adminAgent
            .post('/api/admin/login')
            .send({ email: `administrator-${suffix}@example.invalid`, password: 'Isolated-live-test-2027!' })
        ).status,
        200,
      );
      const overview = (await adminAgent.get(`/api/ops/admin/editions/${events[0]}/overview`)).body;
      const [expectedNotes] = await sql(
        "SELECT COUNT(*) AS n FROM ops_meetings WHERE event_id=? AND status='completed' AND TRIM(COALESCE(notes,''))=''",
        [events[0]],
      );
      assert.equal(Number(overview.meetings.notes_pending), Number(expectedNotes.n));
      const activity = (await adminAgent.get(`/api/ops/admin/participants/${fresh.insertId}/activity`)).body;
      assert.equal(activity.meetings[0].notes, 'Single scan follow-up');
      assert.equal(activity.providers_visited, 1);
      const providerCounts = (
        await operatorA.get(`/api/ops/provider/editions/${events[0]}/companies/${organisations[0]}/meetings`)
      ).body.totals;
      assert.ok(
        providerCounts.some((t) => t.status === 'completed' && Number.isFinite(Number(t.notes_pending))),
      );

      await assert.rejects(
        captureVisit({
          eventId: events[0],
          actor: providerActor(0),
          membershipId: memberships[0],
          credential: repPass.token,
          requestKey: uuid(),
        }),
        { status: 422 },
      );
      await sql("UPDATE ops_passes SET status='revoked' WHERE id=?", [passes[3].id]);
      await assert.rejects(gateScan(3, 'in'), { status: 403 });
      await assert.rejects(
        captureVisit({
          eventId: events[0],
          actor: providerActor(0),
          membershipId: memberships[0],
          credential: passes[3].token,
          requestKey: uuid(),
        }),
        { status: 403 },
      );
      await sql(
        'UPDATE ops_event_days SET closes_at=UTC_TIMESTAMP()-INTERVAL 1 HOUR,opens_at=UTC_TIMESTAMP()-INTERVAL 2 HOUR WHERE event_id=?',
        [events[0]],
      );
      await assert.rejects(gateScan(0, 'out'), { status: 409 });
    } finally {
      for (const eventId of events) {
        await sql(
          'DELETE a FROM ops_notification_attempts a JOIN ops_notification_jobs j ON j.id=a.job_id WHERE j.event_id=?',
          [eventId],
        );
        await sql('DELETE FROM ops_notification_jobs WHERE event_id=?', [eventId]);
        await sql(
          'DELETE h FROM ops_meeting_history h JOIN ops_meetings m ON m.id=h.meeting_id WHERE m.event_id=?',
          [eventId],
        );
        for (const table of [
          'ops_request_results',
          'ops_meetings',
          'ops_attendance_movements',
          'ops_presence',
          'ops_passes',
        ])
          await sql(`DELETE FROM ${table} WHERE event_id=?`, [eventId]);
        for (const p of delegates) await sql('DELETE FROM ops_representatives WHERE participant_id=?', [p]);
        await sql('DELETE FROM ops_participants WHERE event_id=?', [eventId]);
        for (const table of [
          'ops_operator_memberships',
          'ops_booth_allocations',
          'ops_provider_profiles',
          'ops_audit_log',
          'ops_staff_memberships',
          'ops_gates',
          'ops_event_days',
        ])
          await sql(`DELETE FROM ${table} WHERE event_id=?`, [eventId]);
        await sql('DELETE FROM ops_event_editions WHERE id=?', [eventId]);
      }
      for (const org of organisations) await sql('DELETE FROM ops_provider_organisations WHERE id=?', [org]);
      for (const a of accounts) await query('DELETE FROM provider_accounts WHERE id=?', [a]);
      for (const u of staff) await query('DELETE FROM admin_users WHERE id=?', [u]);
      config.eventOperationsEnabled = previous;
      await operationsPool.end();
      await pool.end();
    }
  },
);

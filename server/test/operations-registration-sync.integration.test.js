import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { config } from '../src/config.js';
import { pool, query } from '../src/db.js';
import { operationsPool, operationsQuery as sql } from '../src/operations/db.js';
import { syncIssuedOrder, reconcileIssuedOrders } from '../src/operations/registrationSync.js';
import { issuePassesForOrder, passToken, sha256 } from '../src/passService.js';
const uuid = () => crypto.randomUUID();
test(
  'paid and approved complimentary registrations auto-link to draft editions without activating operations, preserve holds and recover older valid orders',
  { skip: process.env.RJIF_OPERATIONS_INTEGRATION !== '1' },
  async () => {
    assert.equal(config.env, 'test');
    assert.equal(config.db.database, 'rjif_operations_test');
    assert.equal(Number(config.db.port), 3313);
    const suffix = uuid().slice(0, 8),
      events = [],
      products = [],
      orders = [],
      previous = config.eventOperationsEnabled;
    let adminId;
    try {
      config.eventOperationsEnabled = true;
      const admin = await query(
        "INSERT INTO admin_users(email,password_hash,role,is_active) VALUES (?,?,'administrator',1)",
        [`sync-${suffix}@example.invalid`, await bcrypt.hash('Synthetic-sync-test-password!', 4)],
      );
      adminId = admin.insertId;
      async function edition(forum = 'india', year = 2041, status = 'draft', enabled = 0) {
        const row = await sql(
          'INSERT INTO ops_event_editions(public_id,forum,edition_key,name,starts_at,ends_at,timezone,venue,status,ops_enabled,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
          [
            uuid(),
            forum,
            `sync-${suffix}-${events.length}`,
            'Synthetic draft sync',
            `${year}-01-07 03:30:00`,
            `${year}-01-07 15:30:00`,
            'Asia/Kolkata',
            'Synthetic',
            status,
            enabled,
            adminId,
          ],
        );
        events.push(row.insertId);
        return row.insertId;
      }
      const india = await edition(),
        south = await edition('south'),
        closed = await edition('india', 2043, 'closed', 1);
      for (const forum of ['india', 'south']) {
        const row = await query(
          "INSERT INTO commerce_products(code,kind,forum,name,sale_price_paise) VALUES (?,'delegate_pass',?,'Synthetic auto sync',10000)",
          [`sync-${forum}-${suffix}`, forum],
        );
        products.push(row.insertId);
      }
      async function order({
        forum = 'india',
        year = 2041,
        status = 'paid',
        approval = null,
        total = 11800,
        method = 'razorpay',
        orphan = false,
        cancelled = false,
        archived = false,
      } = {}) {
        const row = await query(
          'INSERT INTO commerce_orders(public_id,product_id,subtotal_paise,total_paise,customer_name,company,email,phone,billing_address,status,complimentary_approval,payment_method,consented_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP())',
          [
            uuid(),
            products[forum === 'india' ? 0 : 1],
            total,
            total,
            'Synthetic billing',
            'Synthetic company',
            'sync@example.invalid',
            '9000000000',
            'Synthetic address',
            status,
            approval,
            method,
          ],
        );
        const id = row.insertId;
        orders.push(id);
        const attendee = await query(
          "INSERT INTO order_attendees(order_id,attendee_number,full_name,email,phone) VALUES (?,1,?,'guest@example.invalid','9000000001')",
          [id, `Synthetic delegate ${id}`],
        );
        const number = `${forum === 'south' ? 'RJSF' : 'RJIF'}-${year}-SYNC-${suffix}-${id}`,
          token = passToken(number);
        await query(
          'INSERT INTO digital_passes(order_id,attendee_id,pass_number,qr_token_hash,status) VALUES (?,?,?,?,?)',
          [id, orphan ? null : attendee.insertId, number, sha256(token), cancelled ? 'cancelled' : 'active'],
        );
        if (archived) await query('UPDATE commerce_orders SET archived_at=UTC_TIMESTAMP() WHERE id=?', [id]);
        return { id, attendee: attendee.insertId, number };
      }
      const paid = await order(),
        free = await order({ total: 0, approval: 'approved', method: 'complimentary' }),
        manual = await order({ method: 'neft' }),
        southOrder = await order({ forum: 'south' });
      const blocked = [
        await order({ status: 'pending', total: 0, approval: 'pending' }),
        await order({ status: 'payment_created' }),
        await order({ year: 2042 }),
        await order({ year: 2043 }),
        await order({ archived: true }),
        await order({ cancelled: true }),
      ];
      const commerceBefore = await query('SELECT * FROM commerce_orders WHERE id=?', [paid.id]),
        qrBefore = await query('SELECT * FROM digital_passes WHERE order_id=?', [paid.id]);
      await issuePassesForOrder(paid.id);
      assert.equal(
        (
          await sql('SELECT COUNT(*) n FROM ops_participants WHERE event_id=? AND legacy_attendee_id=?', [
            india,
            paid.attendee,
          ])
        )[0].n,
        1,
      );
      assert.equal((await syncIssuedOrder(paid.id)).linked, 0);
      for (const item of [free, manual, southOrder]) assert.equal((await syncIssuedOrder(item.id)).linked, 1);
      assert.equal(
        (
          await sql('SELECT registration_type FROM ops_participants WHERE legacy_attendee_id=?', [
            free.attendee,
          ])
        )[0].registration_type,
        'complimentary',
      );
      assert.equal(
        (
          await sql('SELECT registration_type FROM ops_participants WHERE legacy_attendee_id=?', [
            manual.attendee,
          ])
        )[0].registration_type,
        'manual',
      );
      assert.equal(
        (
          await sql('SELECT event_id FROM ops_participants WHERE legacy_attendee_id=?', [southOrder.attendee])
        )[0].event_id,
        south,
      );
      for (const item of blocked) assert.equal((await syncIssuedOrder(item.id)).linked, 0);
      await sql(
        "UPDATE ops_participants SET full_name='Corrected profile',approval_status='pending',approval_mode='admin' WHERE legacy_attendee_id=?",
        [paid.attendee],
      );
      await syncIssuedOrder(paid.id);
      const [held] = await sql(
        'SELECT full_name,approval_status FROM ops_participants WHERE legacy_attendee_id=?',
        [paid.attendee],
      );
      assert.equal(held.full_name, 'Corrected profile');
      assert.equal(held.approval_status, 'pending');
      assert.deepEqual(await query('SELECT * FROM commerce_orders WHERE id=?', [paid.id]), commerceBefore);
      assert.deepEqual(await query('SELECT * FROM digital_passes WHERE order_id=?', [paid.id]), qrBefore);
      const [draft] = await sql('SELECT status,ops_enabled FROM ops_event_editions WHERE id=?', [india]);
      assert.equal(draft.status, 'draft');
      assert.equal(draft.ops_enabled, 0);
      for (const table of [
        'ops_presence',
        'ops_attendance_movements',
        'ops_meetings',
        'ops_notification_jobs',
      ])
        assert.equal((await sql(`SELECT COUNT(*) n FROM ${table} WHERE event_id=?`, [india]))[0].n, 0);
      const duplicate = await edition(),
        ambiguous = await order();
      assert.equal((await syncIssuedOrder(ambiguous.id)).reason, 'ambiguous_edition');
      await sql("UPDATE ops_event_editions SET status='closed' WHERE id=?", [duplicate]);
      assert.equal((await syncIssuedOrder(ambiguous.id)).linked, 1);
      // An explicitly active edition retains ownership even if an additional draft exists.
      const extraDraft = await edition();
      await sql("UPDATE ops_event_editions SET status='open',ops_enabled=1 WHERE id=?", [india]);
      const activeOrder = await order();
      assert.equal((await syncIssuedOrder(activeOrder.id)).linked, 1);
      assert.equal(
        (
          await sql('SELECT event_id FROM ops_participants WHERE legacy_attendee_id=?', [
            activeOrder.attendee,
          ])
        )[0].event_id,
        india,
      );
      await sql("UPDATE ops_event_editions SET status='closed' WHERE id=?", [extraDraft]);
      await sql("UPDATE ops_event_editions SET status='draft',ops_enabled=0 WHERE id=?", [india]);
      // More than one batch of unreconciled orphaned passes must not starve an older valid paid order.
      const backlog = await order();
      for (let n = 0; n < 51; n++) await order({ orphan: true });
      await reconcileIssuedOrders({ eventId: india });
      await reconcileIssuedOrders({ eventId: india });
      assert.equal(
        (
          await sql('SELECT COUNT(*) n FROM ops_participants WHERE legacy_attendee_id=?', [backlog.attendee])
        )[0].n,
        1,
      );
      assert.equal(
        (await sql('SELECT ops_enabled FROM ops_event_editions WHERE id=?', [india]))[0].ops_enabled,
        0,
      );
      assert.equal((await sql('SELECT COUNT(*) n FROM ops_participants WHERE event_id=?', [closed]))[0].n, 0);
      config.eventOperationsEnabled = false;
      const disabled = await order();
      assert.equal((await syncIssuedOrder(disabled.id)).linked, 0);
    } finally {
      for (const id of events) {
        for (const table of ['ops_passes', 'ops_participants', 'ops_audit_log'])
          await sql(`DELETE FROM ${table} WHERE event_id=?`, [id]);
        await sql('DELETE FROM ops_event_editions WHERE id=?', [id]);
      }
      for (const id of orders) {
        await query('DELETE FROM digital_passes WHERE order_id=?', [id]);
        await query('DELETE FROM commerce_orders WHERE id=?', [id]);
      }
      for (const id of products) await query('DELETE FROM commerce_products WHERE id=?', [id]);
      if (adminId) await query('DELETE FROM admin_users WHERE id=?', [adminId]);
      config.eventOperationsEnabled = previous;
      await operationsPool.end();
      await pool.end();
    }
  },
);

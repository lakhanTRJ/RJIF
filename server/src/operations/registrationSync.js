import crypto from 'node:crypto';
import { config } from '../config.js';
import { transaction, audit } from './transactions.js';
import { operationsQuery as sql } from './db.js';
import { eventDateKey } from './policy.js';
import { linkLegacyPasses } from './passes.js';
const syncEditionWhere = "((status='draft' AND ops_enabled=0) OR (status='open' AND ops_enabled=1))";
function matchingPasses(event, forum, passes) {
  const prefix = forum === 'south' ? 'RJSF' : 'RJIF';
  return (
    event.forum === forum &&
    passes.every((pass) =>
      pass.pass_number.startsWith(`${prefix}-${eventDateKey(event.starts_at, event.timezone).slice(0, 4)}-`),
    )
  );
}
export async function syncIssuedOrder(orderId) {
  if (!config.eventOperationsEnabled) return { linked: 0 };
  return transaction(async (db) => {
    const [[order]] = await db.execute(
      "SELECT o.*,p.forum FROM commerce_orders o JOIN commerce_products p ON p.id=o.product_id WHERE o.id=? AND p.kind='delegate_pass' AND o.status='paid' AND o.archived_at IS NULL AND (o.complimentary_approval IS NULL OR o.complimentary_approval='approved')",
      [orderId],
    );
    if (!order) return { linked: 0 };
    const [passes] = await db.execute(
      'SELECT id,attendee_id,pass_number,status FROM digital_passes WHERE order_id=?',
      [orderId],
    );
    if (
      !passes.length ||
      passes.some((p) => !p.attendee_id) ||
      !passes.some((p) => ['active', 'checked_in'].includes(p.status))
    )
      return { linked: 0 };
    const [editions] = await db.execute(
      `SELECT * FROM ops_event_editions WHERE forum=? AND ${syncEditionWhere} ORDER BY id`,
      [order.forum],
    );
    const matching = editions.filter((event) => matchingPasses(event, order.forum, passes));
    const active = matching.filter((event) => event.status === 'open' && Number(event.ops_enabled) === 1);
    const candidates = active.length ? active : matching;
    if (candidates.length !== 1)
      return { linked: 0, reason: candidates.length ? 'ambiguous_edition' : 'no_matching_edition' };
    const event = candidates[0];
    const [[current]] = await db.execute(
      `SELECT * FROM ops_event_editions WHERE id=? AND ${syncEditionWhere} FOR UPDATE`,
      [event.id],
    );
    if (!current || !matchingPasses(current, order.forum, passes)) return { linked: 0 };
    const [mapped] = await db.execute(
      `SELECT DISTINCT event_id FROM ops_passes WHERE legacy_pass_id IN (${passes.map(() => '?').join(',')})`,
      passes.map((pass) => pass.id),
    );
    if (mapped.some((row) => Number(row.event_id) !== Number(event.id)))
      return { linked: 0, reason: 'already_linked_elsewhere' };
    const [attendees] = await db.execute('SELECT * FROM order_attendees WHERE order_id=? ORDER BY id', [
      orderId,
    ]);
    if (
      passes.some((pass) => !attendees.some((attendee) => Number(attendee.id) === Number(pass.attendee_id)))
    )
      return { linked: 0, reason: 'invalid_attendee_link' };
    let linked = 0;
    for (const a of attendees) {
      const [[exists]] = await db.execute(
        'SELECT id FROM ops_participants WHERE event_id=? AND legacy_attendee_id=?',
        [event.id, a.id],
      );
      if (!exists) {
        await db.execute(
          "INSERT INTO ops_participants(public_id,event_id,legacy_attendee_id,registration_type,approval_status,full_name,company,email,mobile,approval_mode) VALUES (?,?,?,?,'approved',?,?,?,?,'commerce')",
          [
            crypto.randomUUID(),
            event.id,
            a.id,
            Number(order.total_paise) === 0
              ? 'complimentary'
              : ['neft', 'rtgs', 'bank_transfer', 'cash', 'cheque', 'upi', 'other'].includes(
                    order.payment_method,
                  )
                ? 'manual'
                : 'paid',
            a.full_name,
            order.company || '',
            a.email,
            a.phone,
          ],
        );
        linked++;
      }
      await db.execute(
        "UPDATE ops_participants SET approval_status='approved' WHERE event_id=? AND legacy_attendee_id=? AND approval_mode='commerce'",
        [event.id, a.id],
      );
      await linkLegacyPasses(db, event.id, a.id);
    }
    if (linked)
      await audit(db, { id: null, kind: 'staff' }, event.id, 'issued_registration_linked', 'order', orderId, {
        linked,
      });
    return { linked };
  });
}
let running = false;
let reconciliationCursor = null;
let reconciliationScope = null;
export async function reconcileIssuedOrders({ eventId = null } = {}) {
  if (running || !config.eventOperationsEnabled) return;
  running = true;
  if (reconciliationScope !== eventId) {
    reconciliationCursor = null;
    reconciliationScope = eventId;
  }
  try {
    const editions = await sql(
      `SELECT forum,starts_at,timezone FROM ops_event_editions WHERE ${syncEditionWhere} ${eventId === null ? '' : 'AND id=?'}`,
      eventId === null ? [] : [eventId],
    );
    if (!editions.length) {
      reconciliationCursor = null;
      return;
    }
    const patterns = [
      ...new Set(
        editions.map(
          (e) =>
            `${e.forum === 'south' ? 'RJSF' : 'RJIF'}-${eventDateKey(e.starts_at, e.timezone).slice(0, 4)}-%`,
        ),
      ),
    ];
    const selectBatch = () =>
      sql(
        `SELECT DISTINCT d.order_id FROM digital_passes d JOIN commerce_orders o ON o.id=d.order_id JOIN commerce_products cp ON cp.id=o.product_id WHERE cp.kind='delegate_pass' AND o.status='paid' AND o.archived_at IS NULL AND (o.complimentary_approval IS NULL OR o.complimentary_approval='approved') AND d.status IN ('active','checked_in') AND (NOT EXISTS(SELECT 1 FROM ops_passes ps WHERE ps.legacy_pass_id=d.id) OR EXISTS(SELECT 1 FROM ops_participants p JOIN order_attendees a ON a.id=p.legacy_attendee_id WHERE a.order_id=d.order_id AND p.approval_mode='commerce' AND p.approval_status='pending')) AND (${patterns.map(() => 'd.pass_number LIKE ?').join(' OR ')}) ${reconciliationCursor === null ? '' : 'AND d.order_id<?'} ORDER BY d.order_id DESC LIMIT 50`,
        [...patterns, ...(reconciliationCursor === null ? [] : [reconciliationCursor])],
      );
    let rows = await selectBatch();
    if (!rows.length && reconciliationCursor !== null) {
      reconciliationCursor = null;
      rows = await selectBatch();
    }
    reconciliationCursor = rows.length ? rows.at(-1).order_id : null;
    for (const row of rows) {
      try {
        await syncIssuedOrder(row.order_id);
      } catch (error) {
        console.error(
          JSON.stringify({
            level: 'error',
            type: 'operations_registration_sync',
            code: error.code || 'order_link_pending',
            order_id: row.order_id,
          }),
        );
      }
    }
  } finally {
    running = false;
  }
}
export function startRegistrationSyncWorker() {
  let stopped = false;
  const run = () => {
    if (!stopped)
      reconcileIssuedOrders().catch(() =>
        console.error(
          JSON.stringify({ level: 'error', type: 'operations_registration_sync', code: 'sync_unavailable' }),
        ),
      );
  };
  const timer = setInterval(run, 15000);
  timer.unref();
  run();
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}

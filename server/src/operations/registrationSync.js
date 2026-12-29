import crypto from 'node:crypto';
import { config } from '../config.js';
import { transaction, audit } from './transactions.js';
import { operationsQuery as sql } from './db.js';
import { eventDateKey } from './policy.js';
import { linkLegacyPasses } from './passes.js';
export async function syncIssuedOrder(orderId) {
  if (!config.eventOperationsEnabled) return { linked: 0 };
  return transaction(async (db) => {
    const [[order]] = await db.execute(
      "SELECT o.*,p.forum FROM commerce_orders o JOIN commerce_products p ON p.id=o.product_id WHERE o.id=? AND p.kind='delegate_pass' AND o.status='paid' AND (o.complimentary_approval IS NULL OR o.complimentary_approval='approved')",
      [orderId],
    );
    if (!order) return { linked: 0 };
    const [passes] = await db.execute(
      'SELECT id,attendee_id,pass_number FROM digital_passes WHERE order_id=?',
      [orderId],
    );
    if (!passes.length || passes.some((p) => !p.attendee_id)) return { linked: 0 };
    const [editions] = await db.execute(
      "SELECT * FROM ops_event_editions WHERE forum=? AND ops_enabled=1 AND status='open' ORDER BY id",
      [order.forum],
    );
    const prefix = order.forum === 'south' ? 'RJSF' : 'RJIF';
    const matches = editions.filter((e) =>
      passes.every((p) =>
        p.pass_number.startsWith(`${prefix}-${eventDateKey(e.starts_at, e.timezone).slice(0, 4)}-`),
      ),
    );
    if (matches.length !== 1) return { linked: 0 };
    const event = matches[0];
    const [[current]] = await db.execute(
      'SELECT ops_enabled,status FROM ops_event_editions WHERE id=? FOR UPDATE',
      [event.id],
    );
    if (!current.ops_enabled || current.status !== 'open') return { linked: 0 };
    const [attendees] = await db.execute('SELECT * FROM order_attendees WHERE order_id=? ORDER BY id', [
      orderId,
    ]);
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
export async function reconcileIssuedOrders() {
  if (running || !config.eventOperationsEnabled) return;
  running = true;
  try {
    const editions = await sql(
      "SELECT forum,starts_at,timezone FROM ops_event_editions WHERE ops_enabled=1 AND status='open'",
    );
    if (!editions.length) return;
    const patterns = editions.map(
      (e) =>
        `${e.forum === 'south' ? 'RJSF' : 'RJIF'}-${eventDateKey(e.starts_at, e.timezone).slice(0, 4)}-%`,
    );
    const rows = await sql(
      `SELECT DISTINCT d.order_id FROM digital_passes d WHERE (NOT EXISTS(SELECT 1 FROM ops_passes ps WHERE ps.legacy_pass_id=d.id) OR EXISTS(SELECT 1 FROM ops_participants p JOIN order_attendees a ON a.id=p.legacy_attendee_id JOIN commerce_orders o ON o.id=a.order_id WHERE a.order_id=d.order_id AND p.approval_mode='commerce' AND p.approval_status='pending' AND o.status='paid')) AND (${patterns.map(() => 'd.pass_number LIKE ?').join(' OR ')}) ORDER BY d.order_id DESC LIMIT 50`,
      patterns,
    );
    for (const row of rows) await syncIssuedOrder(row.order_id);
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

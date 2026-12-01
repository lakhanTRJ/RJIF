export const companyKey = (value) =>
  String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
const fail = (message) => {
  throw Object.assign(new Error(message), { status: 409 });
};
export function validateCompanyPassLimit(value = 2) {
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > 20)
    throw Object.assign(new Error('Maximum passes per company must be a whole number from 1 to 20.'), {
      status: 422,
    });
  return limit;
}
export async function checkCompanyCapacity(db, productId, key, quantity, excludedId = 0, maximum = 2) {
  const limit = validateCompanyPassLimit(maximum);
  if (!key || !Number.isInteger(quantity) || quantity < 1 || quantity > limit)
    fail(`Each company may request a maximum of ${limit} complimentary passes.`);
  const [[used]] = await db.execute(
    "SELECT COALESCE(SUM(quantity),0) AS total FROM commerce_orders WHERE product_id=? AND complimentary_company_key=? AND complimentary_approval IN ('pending','approved') AND id<>?",
    [productId, key, excludedId],
  );
  if (Number(used.total) + quantity > limit)
    fail(`This company already has requests or approvals for its maximum of ${limit} passes.`);
}
export async function reviewComplimentary(db, orderId, action, adminId) {
  if (!['approve', 'reject'].includes(action)) fail('Choose approve or reject.');
  const [[lookup]] = await db.execute('SELECT product_id FROM commerce_orders WHERE id=?', [orderId]);
  if (!lookup) fail('Registration not found.');
  const [[product]] = await db.execute(
    'SELECT id,company_pass_limit FROM commerce_products WHERE id=? FOR UPDATE',
    [lookup.product_id],
  );
  const [[order]] = await db.execute('SELECT * FROM commerce_orders WHERE id=? FOR UPDATE', [orderId]);
  if (order.archived_at || Number(order.total_paise) !== 0 || !order.complimentary_approval)
    fail('This is not an approval-based complimentary request.');
  const next = action === 'approve' ? 'approved' : 'rejected';
  if (order.complimentary_approval === next) return order;
  if (order.complimentary_approval !== 'pending') fail('This request has already been reviewed.');
  if (action === 'approve')
    await checkCompanyCapacity(
      db,
      order.product_id,
      order.complimentary_company_key,
      Number(order.quantity),
      order.id,
      product.company_pass_limit ?? 2,
    );
  await db.execute(
    'UPDATE commerce_orders SET complimentary_approval=?,status=?,paid_at=?,complimentary_reviewed_by=?,complimentary_reviewed_at=NOW() WHERE id=?',
    [
      next,
      action === 'approve' ? 'paid' : 'cancelled',
      action === 'approve' ? new Date() : null,
      adminId,
      order.id,
    ],
  );
  if (action === 'reject')
    await db.execute(
      'UPDATE commerce_products SET redemption_count=GREATEST(0,redemption_count-?) WHERE id=?',
      [order.quantity, order.product_id],
    );
  await db.execute(
    'INSERT INTO admin_audit_log (admin_user_id,action,entity_type,entity_id,metadata) VALUES (?,?,?,?,?)',
    [
      adminId,
      'complimentary_' + action,
      'commerce_order',
      String(order.id),
      JSON.stringify({ company: order.company, quantity: order.quantity }),
    ],
  );
  return order;
}

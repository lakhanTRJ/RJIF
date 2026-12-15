import crypto from 'node:crypto';
import { waivedAwardPricing } from './awardInvitations.js';

// The caller holds the verified invitation lock and commits this entire operation.
export async function registerWaivedAward(db, invitation, applicationId) {
  if (!invitation?.feeWaived || Number(invitation.applicationId) !== Number(applicationId))
    throw Object.assign(new Error('A verified fee waiver is required.'), { status: 403 });
  const [[application]] = await db.execute('SELECT * FROM award_applications WHERE id=? FOR UPDATE', [
    applicationId,
  ]);
  if (!application || application.archived_at || !['payment_pending', 'paid'].includes(application.status))
    throw Object.assign(new Error('This application is unavailable.'), { status: 409 });
  const [[previous]] = await db.execute(
    "SELECT id,total_paise,status FROM commerce_orders WHERE award_application_id=? AND status IN ('pending','payment_created','paid') FOR UPDATE",
    [applicationId],
  );
  if (previous && (Number(previous.total_paise) !== 0 || previous.status !== 'paid'))
    throw Object.assign(
      new Error('This application already has a payment in progress. Contact the organiser.'),
      { status: 409 },
    );
  if (!previous) {
    const [[product]] = await db.execute(
      "SELECT * FROM commerce_products WHERE code='awards-registration' AND kind='award_fee' AND is_active=1 FOR UPDATE",
    );
    if (!product) throw Object.assign(new Error('Awards registration is unavailable.'), { status: 409 });
    const pricing = waivedAwardPricing(product.sale_price_paise, product.tax_rate);
    const [order] = await db.execute(
      "INSERT INTO commerce_orders (public_id,product_id,award_application_id,quantity,subtotal_paise,tax_paise,total_paise,currency,customer_name,company,email,phone,gstin,billing_address,status,consented_at,policy_version,paid_at,discount_percent,discount_paise,discount_reason) VALUES (?,?,?,1,0,0,0,?,?,?,?,?,?,?,'paid',NOW(),'invitation-waiver',NOW(),100,?,'Private invitation fee waiver')",
      [
        crypto.randomUUID(),
        product.id,
        applicationId,
        product.currency,
        application.full_name,
        application.company,
        application.email,
        application.mobile,
        application.gstin,
        application.billing_address || '',
        pricing.discount,
      ],
    );
    const categories =
      typeof application.categories === 'string'
        ? JSON.parse(application.categories)
        : application.categories;
    await db.execute(
      "INSERT INTO email_jobs (kind,dedupe_key,order_id,recipient,payload) VALUES ('form_notification',?,?,?,?)",
      [
        `award:${order.insertId}:confirmed`,
        order.insertId,
        application.email,
        JSON.stringify({
          subject: 'Your Business Excellence Awards registration',
          text: [
            `Dear ${application.full_name},`,
            '',
            'Your Business Excellence Awards registration is confirmed.',
            `Application reference: ${application.public_id}`,
            'Selected categories:',
            ...categories.map((category) => `- ${category}`),
          ].join('\n'),
        }),
      ],
    );
  }
  await db.execute("UPDATE award_applications SET status='paid' WHERE id=?", [applicationId]);
  return { applicationId: application.public_id, status: 'confirmed' };
}

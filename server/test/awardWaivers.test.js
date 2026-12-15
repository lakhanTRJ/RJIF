import test from 'node:test';
import assert from 'node:assert/strict';
import { awardWaiver, waivedAwardPricing } from '../src/awardInvitations.js';
import { awardPricing } from '../../client/src/awardPricing.js';

const application = { id: 12, email: 'invited@example.com', event_year: 2027 };
const proof = { id: 7, verifiedUntil: Date.now() + 60000 };
function database({
  waived = 1,
  available = true,
  email = application.email,
  status = 'payment_pending',
  id = 7,
} = {}) {
  return {
    async execute(sql, values) {
      if (sql.includes('WHERE application_id=')) {
        assert.deepEqual(values, [12]);
        return [[{ id: 7, fee_waived: waived }]];
      }
      assert.deepEqual(values, [proof.id, 2027]);
      assert.match(sql, /revoked_at IS NULL AND i.expires_at>NOW\(\) FOR UPDATE/);
      return [
        available ? [{ id, email, fee_waived: 1, application_id: 12, public_id: 'application', status }] : [],
      ];
    },
  };
}
test('only a verified active invitation bound to the application recipient grants a waiver', async () => {
  assert.equal(await awardWaiver(database(), proof, application), true);
  assert.equal(await awardWaiver(database({ waived: 0 }), null, application), false);
  for (const invalidProof of [null, { ...proof, verifiedUntil: 0 }])
    await assert.rejects(awardWaiver(database(), invalidProof, application), { status: 403 });
  for (const options of [{ available: false }, { email: 'other@example.com' }, { id: 8 }])
    await assert.rejects(awardWaiver(database(options), proof, application), { status: 403 });
  await assert.rejects(awardWaiver(database(), proof, application, 'other@example.com'), { status: 403 });
  await assert.rejects(awardWaiver(database({ status: 'paid' }), proof, application), { status: 409 });
});
test('a waiver produces zero fee and GST while standard and subscriber pricing remain unchanged', () => {
  assert.deepEqual(waivedAwardPricing(5000000, 18), {
    base: 5000000,
    discountPercent: 100,
    discount: 5000000,
    subtotal: 0,
    tax: 0,
    total: 0,
    feeWaived: true,
  });
  assert.equal(awardPricing(5000000, 18).total, 5900000);
  assert.equal(awardPricing(5000000, 18, 50).total, 2950000);
  assert.throws(() => awardPricing(5000000, 18, 100));
  assert.throws(() => waivedAwardPricing(0, 18));
});

test('free invitations register directly, queue one price-free confirmation and reuse the same registration', async () => {
  const { registerWaivedAward } = await import('../src/awardWaiverRegistration.js');
  let previous;
  const writes = [];
  const db = {
    async execute(sql, params = []) {
      assert.equal((sql.match(/\?/g) || []).length, params.length);
      if (sql.startsWith('SELECT * FROM award_applications'))
        return [
          [
            {
              ...application,
              public_id: 'reference',
              status: previous ? 'paid' : 'payment_pending',
              full_name: 'Recipient',
              company: 'Company',
              mobile: '9999999999',
              gstin: null,
              billing_address: null,
              categories: '["Category A"]',
            },
          ],
        ];
      if (sql.startsWith('SELECT id,total_paise')) return [previous ? [previous] : []];
      if (sql.startsWith('SELECT * FROM commerce_products'))
        return [[{ id: 3, sale_price_paise: 5000000, tax_rate: 18, currency: 'INR' }]];
      writes.push({ sql, params });
      if (sql.startsWith('INSERT INTO commerce_orders')) {
        assert.equal(params[9], '');
        previous = { id: 4, status: 'paid', total_paise: 0 };
        return [{ insertId: 4 }];
      }
      return [{ affectedRows: 1 }];
    },
  };
  const invite = { feeWaived: true, applicationId: 12 };
  const result = await registerWaivedAward(db, invite, 12);
  assert.deepEqual(result, { applicationId: 'reference', status: 'confirmed' });
  assert.equal(result.checkoutUrl, undefined);
  const email = JSON.parse(writes.find((write) => write.sql.startsWith('INSERT INTO email_jobs')).params[3]);
  assert.match(email.text, /Category A/);
  assert.doesNotMatch(email.text, /50000|50,000|GST|price|payment/i);
  assert.deepEqual(await registerWaivedAward(db, invite, 12), result);
  assert.equal(writes.filter((write) => write.sql.startsWith('INSERT INTO commerce_orders')).length, 1);
  assert.equal(writes.filter((write) => write.sql.startsWith('INSERT INTO email_jobs')).length, 1);
  await assert.rejects(registerWaivedAward(db, { feeWaived: false, applicationId: 12 }, 12), { status: 403 });
  await assert.rejects(registerWaivedAward(db, { feeWaived: true, applicationId: 13 }, 12), { status: 403 });
  previous = { id: 4, status: 'payment_created', total_paise: 5900000 };
  await assert.rejects(registerWaivedAward(db, invite, 12), { status: 409 });
});

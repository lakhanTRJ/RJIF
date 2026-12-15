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

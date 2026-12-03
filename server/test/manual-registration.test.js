import test from 'node:test';
import assert from 'node:assert/strict';
import { validateManualRegistration } from '../src/manualRegistration.js';

const product = {
  kind: 'delegate_pass',
  is_active: 1,
  sale_price_paise: 750000,
  member_count: 1,
  tax_rate: 18,
};
const body = () => ({
  quantity: 1,
  payment_method: 'neft',
  payment_reference: 'UTR123',
  paid_at: new Date().toISOString(),
  customer_name: 'A Person',
  company: 'Company',
  email: 'a@example.com',
  phone: '9000000000',
  billing_address: 'Mumbai',
  amount_received: '8850',
  attendees: [{ full_name: 'A Person', email: 'a@example.com', phone: '9000000000' }],
  confirmed: true,
});
test('manual payments calculate the full price on the server and require the received amount', () => {
  assert.equal(validateManualRegistration(body(), product).total, 885000);
  assert.throws(
    () => validateManualRegistration({ ...body(), amount_received: '7500' }, product),
    /full total/,
  );
});
test('manual registrations require every attendee, confirmed funds and a valid paid delegate product', () => {
  assert.throws(() => validateManualRegistration({ ...body(), attendees: [] }, product), /attendee details/);
  assert.throws(() => validateManualRegistration({ ...body(), confirmed: false }, product), /Confirm/);
  assert.throws(() => validateManualRegistration(body(), { ...product, kind: 'award_fee' }), /delegate pass/);
  assert.throws(() => validateManualRegistration({ ...body(), quantity: 1.5 }, product), /Quantity/);
  assert.throws(() => validateManualRegistration({ ...body(), payment_reference: '' }, product), /reference/);
});

test('agreed offline price adds GST, scales by quantity and records the override', () => {
  const input = {
    ...body(),
    unit_price_override: '6000',
    price_override_reason: 'NEFT paid during offer',
    amount_received: '7080',
  };
  const result = validateManualRegistration(input, product);
  assert.equal(result.subtotal, 600000);
  assert.equal(result.tax, 108000);
  assert.equal(result.total, 708000);
  assert.deepEqual(result.priceOverride, {
    current_unit_price_paise: 750000,
    agreed_unit_price_paise: 600000,
    reason: 'NEFT paid during offer',
  });
  assert.match(result.notes, /NEFT paid during offer/);
  assert.equal(product.sale_price_paise, 750000);
  const multiple = validateManualRegistration(
    { ...input, quantity: 2, amount_received: '14160', attendees: [...input.attendees, ...input.attendees] },
    product,
  );
  assert.equal(multiple.total, 1416000);
  assert.equal(multiple.attendees.length, 2);
  assert.throws(
    () => validateManualRegistration({ ...input, amount_received: '6000' }, product),
    /full total/,
  );
});

test('offline price overrides reject invalid prices, missing reasons and forged totals', () => {
  const input = {
    ...body(),
    unit_price_override: '6000',
    price_override_reason: 'Earlier offer',
    amount_received: '7080',
  };
  for (const unit_price_override of ['0', '-1', 'NaN', 'Infinity', '6e3', '6000.001', '10000001', ' ']) {
    assert.throws(() => validateManualRegistration({ ...input, unit_price_override }, product), {
      status: 422,
    });
  }
  assert.throws(
    () => validateManualRegistration({ ...input, price_override_reason: ' ' }, product),
    /reason/,
  );
  assert.throws(
    () => validateManualRegistration({ ...input, amount_received: '7080.001' }, product),
    /full total/,
  );
  assert.throws(() => validateManualRegistration({ ...input, confirmed: false }, product), /Confirm/);
  assert.equal(
    validateManualRegistration({ ...body(), subtotal: 1, tax: 0, total: 1 }, product).total,
    885000,
  );
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  serviceBooking,
  serviceChecklist,
  serviceContact,
  serviceBooths,
} from '../src/serviceProviderRules.js';

const contact = {
  company: 'Preview Company',
  full_name: 'Preview Person',
  email: 'test@service-preview.invalid',
  phone: '9876543210',
  gstin: '27ABCDE1234F1Z5',
};
test('booth pricing is owned by server and includes priced add-ons before GST', () => {
  const input = {
    ...contact,
    payment_method: 'razorpay',
    addons: ['dive', 'social'],
    idempotency_key: 'test-booking-attempt-1234',
    total_paise: 1,
  };
  const priced = serviceBooking(input, { tier: 'blue' });
  assert.equal(priced.subtotal, 12000000);
  assert.equal(priced.total, 14160000);
  assert.equal(serviceBooking({ ...input, addons: [] }, { tier: 'blue', price_paise: 10000000 }).total, 11800000);
  assert.throws(() => serviceBooking({ ...input, addons: ['dive', 'dive'] }, { tier: 'blue' }), {
    status: 422,
  });
  assert.throws(() => serviceBooking({ ...input, addons: ['tab'] }, { tier: 'blue' }), { status: 422 });
  assert.throws(() => serviceBooking(input, { tier: 'orange' }), { status: 422 });
});
test('GSTIN is optional and checklist accepts details without email, GSTIN or booth', () => {
  assert.equal(serviceContact({ ...contact, gstin: '27abcde1234f1z5' }).gstin, contact.gstin);
  assert.equal(serviceContact({ ...contact, gstin: '' }).gstin, '');
  assert.throws(() => serviceContact({ ...contact, gstin: contact.gstin + 'EXTRA' }), { status: 422 });
  const input = {
    ...contact,
    booth_code: 'BR-8',
    company_profile: 'A jewellery service provider.',
    pass_names: 'Person One\nPerson Two',
    needs_power: 'no',
    needs_screen: 'yes',
  };
  assert.equal(serviceChecklist(input).details.pass_names.length, 2);
  const minimal = serviceChecklist({ ...input, email: undefined, gstin: undefined, booth_code: undefined });
  assert.equal(minimal.booth_code, null);
  assert.equal(minimal.email, '');
  assert.equal(minimal.gstin, '');
  assert.throws(() => serviceChecklist({ ...input, pass_names: 'One\nTwo\nThree\nFour' }), { status: 422 });
  assert.throws(() => serviceChecklist({ ...input, company_profile: 'word '.repeat(151) }), { status: 422 });
  assert.equal(serviceBooths.length, 40);
  assert.equal(new Set(serviceBooths.map((row) => row.code)).size, 40);
});

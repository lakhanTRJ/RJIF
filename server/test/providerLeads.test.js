import test from 'node:test';
import assert from 'node:assert/strict';
import { assertLeadPass } from '../src/providerLeadRules.js';
import { canTrackMetaPage } from '../../client/src/metaPixel.js';
import { isUtilityPage } from '../src/seo.js';
const pass = {
  status: 'active',
  order_status: 'paid',
  forum: 'india',
  pass_number: 'RJIF-2027-ABC',
  full_name: 'Visitor',
  company: 'Retailer',
  email: 'person@example.com',
  phone: '9000000000',
};
test('provider capture requires explicit consent and valid paid pass for the correct forum and year', () => {
  assert.equal(assertLeadPass(pass, { event_year: 2027 }, true).phone, '9000000000');
  assert.equal(
    assertLeadPass({ ...pass, status: 'checked_in' }, { event_year: 2027 }, true).full_name,
    'Visitor',
  );
  for (const consent of [false, undefined, 'true'])
    assert.throws(() => assertLeadPass(pass, { event_year: 2027 }, consent), /permission/);
  for (const changed of [
    null,
    { ...pass, status: 'cancelled' },
    { ...pass, order_status: 'refunded' },
    { ...pass, forum: 'south' },
    { ...pass, pass_number: 'RJIF-2028-ABC' },
  ])
    assert.throws(() => assertLeadPass(changed, { event_year: 2027 }, true), { status: 422 });
  assert.deepEqual(Object.keys(assertLeadPass(pass, { event_year: 2027 }, true)), [
    'full_name',
    'company',
    'email',
    'phone',
  ]);
});
test('provider portal is private and excluded from advertising tracking', () => {
  assert.equal(isUtilityPage('/provider/'), true);
  assert.equal(canTrackMetaPage(new URL('https://retailjewellerindiaforum.com/provider/')), false);
});

test('bundled QR decoder reads the signed pass QR without browser-specific detector APIs', async () => {
  const { default: QRCode } = await import('qrcode');
  const { default: jsQR } = await import('jsqr');
  const value = 'https://retailjewellerindiaforum.com/delegate-pass/?token=synthetic-signed-pass';
  const qr = QRCode.create(value, { errorCorrectionLevel: 'M' }),
    scale = 5,
    border = 4,
    size = (qr.modules.size + border * 2) * scale;
  const rgba = new Uint8ClampedArray(size * size * 4);
  rgba.fill(255);
  for (let y = 0; y < qr.modules.size; y++)
    for (let x = 0; x < qr.modules.size; x++)
      if (qr.modules.get(y, x))
        for (let dy = 0; dy < scale; dy++)
          for (let dx = 0; dx < scale; dx++) {
            const i = (((y + border) * scale + dy) * size + (x + border) * scale + dx) * 4;
            rgba[i] = rgba[i + 1] = rgba[i + 2] = 0;
          }
  assert.equal(jsQR(rgba, size, size).data, value);
});

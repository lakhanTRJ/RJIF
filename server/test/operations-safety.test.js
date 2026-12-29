import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { normalisePhotograph } from '../src/operations/photos.js';
import { csvCell, reportRows } from '../src/operations/reports.js';
test('private photographs reject malformed signatures and strip metadata while normalising WebP', async () => {
  await assert.rejects(
    normalisePhotograph({ mimetype: 'image/png', buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]) }),
    { status: 422 },
  );
  await assert.rejects(
    normalisePhotograph({ mimetype: 'image/jpeg', buffer: Buffer.from('<script>invalid</script>') }),
    { status: 422 },
  );
  const webp = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#d01020' } })
    .webp()
    .toBuffer();
  const image = await normalisePhotograph({ mimetype: 'image/webp', buffer: webp });
  assert.equal(image.mimetype, 'image/jpeg');
  const metadata = await sharp(image.buffer).metadata();
  assert.equal(metadata.format, 'jpeg');
  assert.equal(metadata.exif, undefined);
});
test('CSV cells neutralise formulas and preserve quotes and line breaks', () => {
  for (const value of ['=1+1', '+123', '-123', '@SUM(A1)', '  =1'])
    assert.ok(csvCell(value).startsWith('"\''));
  assert.equal(csvCell('A"B\nC'), '"A""B\nC"');
});
test('provider export allowlist rejects directory and feedback exports before querying data', async () => {
  for (const kind of [
    'delegates',
    'providers',
    'representatives',
    'delegate-feedback',
    'engagement',
    'attendance',
    'follow-ups',
  ])
    await assert.rejects(reportRows(1, kind, {}, 1), { status: 403 });
});

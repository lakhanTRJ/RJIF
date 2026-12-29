import test from 'node:test';
import assert from 'node:assert/strict';
import PDFDocument from 'pdfkit';
import { drawPassText } from '../src/passPdfLayout.js';

test('wrapped delegate names leave measured space before the company text', () => {
  const doc = new PDFDocument({ size: 'A5', margin: 40 });
  doc.resume();
  const name = drawPassText(doc, 'Alexandria Christopher Montgomery', {
    x: 40,
    y: 180,
    width: doc.page.width - 80,
    fontSize: 23,
    minFontSize: 11,
    maxHeight: 60,
  });
  assert.ok(name.height > 30, 'The regression name must wrap onto multiple lines.');
  const companyTop = Math.max(215, name.bottom + 10);
  assert.ok(companyTop >= doc.y + 9);
  const company = drawPassText(doc, 'Global Jewellery Private Limited', {
    x: 40,
    y: companyTop,
    width: doc.page.width - 80,
    fontSize: 12,
    minFontSize: 9,
    maxHeight: 42,
  });
  const qrTop = Math.max(245, company.bottom + 16),
    qrSize = Math.min(210, 455 - qrTop);
  assert.ok(qrTop >= doc.y + 15);
  assert.ok(qrSize >= 140);
  assert.ok(qrTop + qrSize <= 455);
  doc.end();
});
test('maximum-length name and company fit the photo-pass identity area without overflowing the QR region', () => {
  const doc = new PDFDocument({ size: 'A5', margin: 30 });
  doc.resume();
  const name = drawPassText(doc, 'Alexandra Montgomery '.repeat(13).slice(0, 255), {
    x: 30,
    y: 238,
    width: 360,
    fontSize: 19,
    minFontSize: 11,
    maxHeight: 44,
  });
  assert.ok(doc.y <= 283);
  assert.ok(name.fontSize < 19);
  const company = drawPassText(doc, 'International Jewellery Group '.repeat(9).slice(0, 255), {
    x: 30,
    y: name.bottom + 6,
    width: 360,
    fontSize: 11,
    minFontSize: 8.5,
    maxHeight: 28,
  });
  assert.ok(doc.y <= company.bottom + 1);
  const categoryTop = company.bottom + 8,
    qrTop = categoryTop + 22,
    footer = doc.page.height - 65,
    qrSize = Math.min(180, footer - 36 - qrTop);
  assert.ok(qrSize >= 140);
  assert.ok(qrTop + qrSize + 20 < footer);
  doc.end();
});

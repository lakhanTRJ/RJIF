import test from 'node:test';
import assert from 'node:assert/strict';
import readExcelFile from 'read-excel-file/node';
import { unzipSync } from 'fflate';
import { registrationWorkbook } from '../src/registrationExports.js';

test('registration export is a valid workbook with typed amounts, text identifiers and separate attendees', async () => {
  const buffer = await registrationWorkbook('registrations', {
    orders: [
      {
        public_id: 'order-1',
        customer_name: '=HYPERLINK("bad")',
        phone: '+919876543210',
        payment_reference: '000123',
        quantity: 1,
        subtotal_paise: 2500000,
        discount_percent: '50.00',
        discount_paise: 2500000,
        tax_paise: 450000,
        total_paise: 2950000,
        created_at: new Date('2026-10-26T00:00:00Z'),
        status: 'paid',
        coordinator_name: 'Priya Shah',
      },
    ],
    attendees: [
      {
        order_reference: 'order-1',
        attendee_number: 1,
        full_name: 'Guest',
        phone: '0012345',
        coordinator_name: 'Priya Shah',
      },
    ],
  });
  const workbook = await readExcelFile(buffer);
  assert.deepEqual(
    workbook.map((s) => s.sheet),
    ['Registrations', 'Attendees'],
  );
  const rows = workbook[0].data,
    col = (header) => rows[0].indexOf(header),
    cell = (header) => rows[1][col(header)];
  assert.equal(cell('Coordinated by'), 'Priya Shah');
  const attendeeRows = workbook.find((s) => s.sheet === 'Attendees').data;
  assert.equal(attendeeRows[1][attendeeRows[0].indexOf('Coordinated by')], 'Priya Shah');
  assert.equal(cell('Mobile'), '+919876543210');
  assert.equal(cell('UTR / receipt reference'), '000123');
  assert.equal(cell('Name'), '=HYPERLINK("bad")');
  assert.equal(typeof cell('Name'), 'string');
  assert.equal(cell('Total (INR)'), 29500);
  assert.equal(cell('Discount (%)'), 0.5);
  assert.equal(cell('Created (IST)').toISOString(), '2026-10-26T05:30:00.000Z');
  const xml = Buffer.from(unzipSync(buffer)['xl/worksheets/sheet1.xml']).toString();
  assert.match(xml, /<pane[^>]*ySplit="1"/);
  const column = String.fromCharCode(65 + col('Name'));
  assert.match(xml, new RegExp(`<c[^>]*r="${column}2"[^>]*t="(?:s|inlineStr)"`));
});
test('awards export retains unpaid applications and parses selected categories', async () => {
  const buffer = await registrationWorkbook('awards', {
    applications: [
      {
        application_reference: 'app-1',
        categories: '["Marketing","Digital"]',
        full_name: 'Applicant',
        application_status: 'payment_pending',
        total_paise: null,
      },
    ],
    orders: [],
  });
  const workbook = await readExcelFile(buffer),
    rows = workbook.find((s) => s.sheet === 'Awards applications').data,
    col = (header) => rows[0].indexOf(header);
  assert.equal(rows[1][col('Selected categories')], 'Marketing; Digital');
  assert.equal(rows[1][col('Total (INR)')], null);
  assert.equal(workbook.find((s) => s.sheet === 'Awards payments').data.length, 1);
});

test('coordinator export leaves unassigned cells blank and keeps formula-like names as plain text', async () => {
  const label = '=HYPERLINK("example.invalid")';
  const buffer = await registrationWorkbook('registrations', {
    orders: [
      { public_id: 'assigned', quantity: 1, coordinator_name: label },
      { public_id: 'unassigned', quantity: 1 },
    ],
    attendees: [],
  });
  const workbook = await readExcelFile(buffer),
    rows = workbook[0].data,
    index = rows[0].indexOf('Coordinated by');
  assert.ok(index >= 0);
  assert.equal(rows[1][index], label);
  assert.equal(rows[2][index], null);
  const xml = Buffer.from(unzipSync(buffer)['xl/worksheets/sheet1.xml']).toString();
  assert.ok(!xml.includes('<f>'));
});

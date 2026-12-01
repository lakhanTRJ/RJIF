import test from 'node:test';
import assert from 'node:assert/strict';
import {
  companyKey,
  checkCompanyCapacity,
  reviewComplimentary,
  validateCompanyPassLimit,
} from '../src/complimentaryApprovals.js';

test('company matching ignores punctuation and case, while capacity includes pending requests', async () => {
  assert.equal(companyKey(' Acme JEWELS Pvt. Ltd. '), companyKey('acme jewels pvt ltd'));
  const db = { execute: async () => [[{ total: 1 }]] };
  await checkCompanyCapacity(db, 1, 'acme', 1);
  for (const quantity of [0, 2, 3, 1.5])
    await assert.rejects(checkCompanyCapacity(db, 1, 'acme', quantity), { status: 409 });
  await assert.rejects(checkCompanyCapacity(db, 1, '', 1), { status: 409 });
});
function database(overrides = {}, limit = 2) {
  const order = {
    id: 9,
    product_id: 4,
    quantity: 2,
    total_paise: 0,
    company: 'Acme',
    complimentary_company_key: 'acme',
    complimentary_approval: 'pending',
    ...overrides,
  };
  const writes = [];
  return {
    order,
    writes,
    async execute(sql, args) {
      if (sql.startsWith('SELECT product_id')) return [[{ product_id: 4 }]];
      if (sql.startsWith('SELECT id,company_pass_limit FROM commerce_products'))
        return [[{ id: 4, company_pass_limit: limit }]];
      if (sql.startsWith('SELECT * FROM commerce_orders')) return [[order]];
      if (sql.startsWith('SELECT COALESCE')) return [[{ total: 0 }]];
      writes.push({ sql, args });
      return [{ affectedRows: 1 }];
    },
  };
}
test('approval accepts only pending free requests, and rejection releases capacity without marking paid', async () => {
  const approved = database();
  await reviewComplimentary(approved, 9, 'approve', 1);
  const update = approved.writes.find((row) => row.sql.startsWith('UPDATE commerce_orders'));
  assert.equal(update.args[0], 'approved');
  assert.equal(update.args[1], 'paid');
  const rejected = database();
  await reviewComplimentary(rejected, 9, 'reject', 1);
  const cancellation = rejected.writes.find((row) => row.sql.startsWith('UPDATE commerce_orders'));
  assert.equal(cancellation.args[0], 'rejected');
  assert.equal(cancellation.args[1], 'cancelled');
  assert.equal(cancellation.args[2], null);
  assert.ok(rejected.writes.some((row) => row.sql.includes('redemption_count=GREATEST')));
  for (const override of [
    { total_paise: 100 },
    { complimentary_approval: null },
    { complimentary_approval: 'rejected' },
    { archived_at: new Date() },
  ]) {
    const db = database(override);
    await assert.rejects(reviewComplimentary(db, 9, 'approve', 1), { status: 409 });
    assert.equal(db.writes.length, 0);
  }
  const retry = database({ complimentary_approval: 'approved' });
  await reviewComplimentary(retry, 9, 'approve', 1);
  assert.equal(retry.writes.length, 0);
});

test('company limits support one and three and approval rechecks the current saved maximum', async () => {
  const db = { execute: async () => [[{ total: 0 }]] };
  await checkCompanyCapacity(db, 1, 'acme', 3, 0, 3);
  await checkCompanyCapacity(db, 1, 'acme', 1, 0, 1);
  await assert.rejects(checkCompanyCapacity(db, 1, 'acme', 2, 0, 1), { status: 409 });
  for (const value of [0, -1, 1.5, 21, ''])
    assert.throws(() => validateCompanyPassLimit(value), { status: 422 });
  const lowered = database({}, 1);
  await assert.rejects(reviewComplimentary(lowered, 9, 'approve', 1), { status: 409 });
  assert.equal(lowered.writes.length, 0);
});

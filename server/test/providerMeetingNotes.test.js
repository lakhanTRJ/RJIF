import test from 'node:test';
import assert from 'node:assert/strict';
import { saveMeetingFeedback } from '../src/providerMeetings.js';
function fixture({ missing = false, active = false } = {}) {
  const writes = [];
  let committed = false,
    rolledBack = false;
  const db = {
    beginTransaction: async () => {},
    commit: async () => {
      committed = true;
    },
    rollback: async () => {
      rolledBack = true;
    },
    execute: async (sql, args) => {
      if (sql.includes('FROM provider_meetings')) {
        assert.deepEqual(args, [8, 'BR-1', 2027, 'company-key']);
        return [missing ? [] : [{ id: 8, lead_id: 9, ended_at: active ? null : new Date(), rating: 5 }]];
      }
      writes.push({ sql, args });
      return [[]];
    },
  };
  return {
    db,
    writes,
    get committed() {
      return committed;
    },
    get rolledBack() {
      return rolledBack;
    },
  };
}
const user = { id: 1, booth_code: 'BR-1', event_year: 2027, company_key: 'company-key' };
test('provider meeting notes save without a rating, preserve historic ratings and update the organiser lead record', async () => {
  const f = fixture();
  await saveMeetingFeedback(f.db, user, 8, '  Send catalogue  ');
  const update = f.writes.find((w) => w.sql.startsWith('UPDATE provider_meetings'));
  assert.ok(!update.sql.includes('rating='));
  assert.deepEqual(update.args, ['Send catalogue', 1, 8]);
  assert.deepEqual(f.writes.find((w) => w.sql.startsWith('UPDATE provider_leads')).args, [
    'Send catalogue',
    9,
  ]);
  assert.equal(f.committed, true);
});
test('notes require completed own-company meetings and valid nonempty text', async () => {
  for (const options of [{ missing: true }, { active: true }]) {
    const f = fixture(options);
    await assert.rejects(saveMeetingFeedback(f.db, user, 8, 'Notes'), {
      status: options.missing ? 404 : 409,
    });
    assert.equal(f.rolledBack, true);
    assert.ok(!f.writes.some((w) => w.sql.startsWith('UPDATE')));
  }
  for (const value of ['', '  ', 'x'.repeat(2001), null])
    await assert.rejects(saveMeetingFeedback(fixture().db, user, 8, value), { status: 422 });
  for (const rating of [null, 0, 6, '5'])
    await assert.rejects(saveMeetingFeedback(fixture().db, user, 8, 'Notes', rating), { status: 422 });
});

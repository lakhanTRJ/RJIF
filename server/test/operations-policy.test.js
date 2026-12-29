import { canTrackAnalyticsPage } from '../../client/src/googleAnalytics.js';
import { canTrackMetaPage } from '../../client/src/metaPixel.js';
import { isUtilityPage } from '../src/seo.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { editionInput, eventDateKey, requireOperationRole } from '../src/operations/policy.js';
import { requireAdmin } from '../src/security.js';
import { safeRequestPath } from '../src/requestLogging.js';
const input = {
  forum: 'india',
  edition_key: '2027',
  name: 'India Forum 2027',
  venue: 'Grand Hyatt, Mumbai',
  timezone: 'Asia/Kolkata',
  starts_at: '2027-01-06T08:00:00+05:30',
  ends_at: '2027-01-06T21:00:00+05:30',
};
test('editions require real explicit dates and a valid timezone, and cannot be activated prematurely', () => {
  const edition = editionInput(input);
  assert.equal(edition.starts_at.toISOString(), '2027-01-06T02:30:00.000Z');
  for (const patch of [
    { timezone: 'Invalid/Zone' },
    { starts_at: '2027-02-30T10:00:00Z' },
    { starts_at: '2027-01-06 08:00:00' },
    { ends_at: '2027-01-05T23:00:00Z' },
    { forum: 'other' },
    { edition_key: '2027/south' },
    { name: '' },
    { ops_enabled: true },
    { status: 'open' },
  ])
    assert.throws(() => editionInput({ ...input, ...patch }));
  assert.equal(eventDateKey(new Date('2027-01-05T20:00:00Z'), 'Asia/Kolkata'), '2027-01-06');
  assert.equal(eventDateKey(new Date('2027-01-05T20:00:00Z'), 'America/New_York'), '2027-01-05');
});
test('operations permissions deny CMS roles and require an explicitly allowed active actor', () => {
  for (const role of ['editor', 'article_publisher', 'unknown'])
    assert.throws(() => requireOperationRole({ id: 1, is_active: 1, role }, ['administrator']), {
      status: 403,
    });
  assert.throws(
    () => requireOperationRole({ id: 1, is_active: 0, role: 'administrator' }, ['administrator']),
    { status: 401 },
  );
  assert.throws(
    () => requireOperationRole({ id: 1, is_active: 1, role: 'relationship_manager' }, ['administrator']),
    { status: 403 },
  );
  assert.doesNotThrow(() =>
    requireOperationRole({ id: 1, is_active: 1, role: 'relationship_manager' }, ['relationship_manager']),
  );
});
test('relationship manager sessions cannot read or change legacy customer or CMS data', () => {
  for (const route of [
    '/api/admin/registrations',
    '/api/admin/awards',
    '/api/admin/media',
    '/api/admin/forums/india',
    '/api/admin/team-accounts',
  ]) {
    let status;
    const res = {
      status(value) {
        status = value;
        return this;
      },
      json() {},
    };
    requireAdmin(
      { session: { adminId: 1, role: 'relationship_manager' }, originalUrl: route, method: 'GET' },
      res,
      () => {
        throw new Error('Unexpected legacy API access');
      },
    );
    assert.equal(status, 403);
  }
});
test('HTTP log paths redact private credentials, customer searches and email path segments', () => {
  assert.equal(
    safeRequestPath('/api/public/passes/secret-credential/pdf?token=another-secret'),
    '/api/public/passes/[private]/pdf',
  );
  assert.equal(
    safeRequestPath('/api/admin/check-in/search?q=private@example.com'),
    '/api/admin/check-in/search',
  );
  assert.equal(safeRequestPath('/delegate-pass/?token=secret#invite=another'), '/delegate-pass/');
  assert.equal(safeRequestPath('/api/public/account-access/secret'), '/api/public/account-access/[private]');
  assert.equal(safeRequestPath('/api/user/private@example.com'), '/api/user/[private]');
});

test('operational portals and individual pass/feedback pages are private to crawlers and trackers', () => {
  for (const path of [
    '/relationship-manager/',
    '/operations/',
    '/gate/',
    '/event-pass/',
    '/meeting-feedback/',
    '/activate-account/',
  ]) {
    const url = new URL(path, 'https://retailjewellerindiaforum.com');
    assert.equal(canTrackAnalyticsPage(url), false);
    assert.equal(canTrackMetaPage(url), false);
    assert.equal(isUtilityPage(path), true);
  }
});

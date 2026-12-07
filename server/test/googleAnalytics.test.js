import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GA_MEASUREMENT_ID,
  canTrackAnalyticsPage,
  createAnalyticsTracker,
} from '../../client/src/googleAnalytics.js';
test('Google Analytics excludes private, invitation, provider and local pages', () => {
  for (const path of [
    '/admin/login',
    '/provider/',
    '/checkout/',
    '/registration/',
    '/delegate-pass/',
    '/my-account/',
    '/service-provider/',
    '/business-excellence-awards/#invite=secret',
    '/business-excellence-awards/?invite=secret',
    '/?email=person@example.com',
  ])
    assert.equal(canTrackAnalyticsPage(new URL('https://retailjewellerindiaforum.com' + path)), false, path);
  assert.equal(canTrackAnalyticsPage(new URL('http://localhost:5173/')), false);
  assert.equal(
    canTrackAnalyticsPage(new URL('https://retailjewellerindiaforum.com/?utm_source=campaign')),
    true,
  );
});
test('Google Analytics loads once, tracks public SPA pages once, and never queues private URLs', () => {
  const scripts = [],
    win = { location: { href: 'https://retailjewellerindiaforum.com/?utm_source=demo' } },
    doc = {
      title: 'India Forum',
      referrer: 'https://example.com/private?token=secret',
      createElement: () => ({}),
      head: { appendChild: (s) => scripts.push(s) },
    };
  const track = createAnalyticsTracker(win, doc);
  track();
  track();
  win.location.href = 'https://retailjewellerindiaforum.com/#speakers';
  track();
  win.location.href = 'https://retailjewellerindiaforum.com/blog/';
  track();
  assert.equal(scripts.length, 1);
  assert.match(scripts[0].src, /G-S0CVYCPBYK/);
  const events = win.dataLayer.map((x) => Array.from(x));
  assert.equal(events.filter((x) => x[0] === 'event').length, 2);
  assert.equal(events.find((x) => x[0] === 'config')[2].send_page_view, false);
  win.location.href = 'https://retailjewellerindiaforum.com/provider/';
  track();
  assert.equal(win[`ga-disable-${GA_MEASUREMENT_ID}`], true);
  const length = win.dataLayer.length;
  win.location.href = 'https://retailjewellerindiaforum.com/business-excellence-awards/#invite=private';
  track();
  assert.equal(win.dataLayer.length, length);
  assert.doesNotMatch(JSON.stringify(events), /token=|secret|utm_source|#speakers/);
  win.location.href = 'https://retailjewellerindiaforum.com/';
  track();
  assert.equal(win[`ga-disable-${GA_MEASUREMENT_ID}`], false);
  assert.equal(scripts.length, 1);
});

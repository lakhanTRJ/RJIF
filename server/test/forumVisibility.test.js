import test from 'node:test';
import assert from 'node:assert/strict';
import { isSouthForumPath } from '../../client/src/forumVisibility.js';
test('South Forum visibility matches only its public pages, preserving admin and registration access', () => {
  for (const path of [
    '/conference-south',
    '/conference-south/',
    '/exhibition-south/',
    '/south-forum-speakers/',
    '/previous-edition-highlights-south/',
    '/felicitation/',
    '/conference-south/?x=1',
  ])
    assert.equal(isSouthForumPath(path), true, path);
  for (const path of [
    '/',
    '/blog/south-retail-story/',
    '/admin/home',
    '/checkout/',
    '/registration/',
    '/delegate-pass/',
    '/business-excellence-awards/',
  ])
    assert.equal(isSouthForumPath(path), false, path);
});

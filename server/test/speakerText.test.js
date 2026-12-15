import test from 'node:test';
import assert from 'node:assert/strict';
import { speakerText, sortSpeakers } from '../../client/src/speakerText.js';

test('pasted mathematical bold names and roles use ordinary text and the website font', () => {
  assert.equal(speakerText('𝐃𝐡𝐫𝐮𝐯 𝐂𝐡𝐚𝐰𝐥𝐚'), 'Dhruv Chawla');
  assert.equal(speakerText('𝐃𝐢𝐫𝐞𝐜𝐭𝐨𝐫, 𝐑𝐢𝐠𝐡𝐭 𝐆𝐨𝐥𝐝'), 'Director, Right Gold');
  assert.equal(speakerText('Anand Pednekar'), 'Anand Pednekar');
  assert.equal(speakerText('आनंद · Müller & Sons'), 'आनंद · Müller & Sons');
});

test('speaker names sort alphabetically regardless of styled text, case or manual order', () => {
  const speakers = [
    { id: 1, name: 'Vikash Soni', sort_order: 0 },
    { id: 2, name: '𝐃𝐡𝐫𝐮𝐯 𝐂𝐡𝐚𝐰𝐥𝐚', sort_order: 1 },
    { id: 3, name: 'anand Pednekar', sort_order: 100 },
    { id: 4, name: 'Khushboo Ranawat', sort_order: 0 },
  ];
  assert.deepEqual(
    sortSpeakers(speakers).map((s) => s.id),
    [3, 2, 4, 1],
  );
  assert.deepEqual(
    speakers.map((s) => s.id),
    [1, 2, 3, 4],
  );
});

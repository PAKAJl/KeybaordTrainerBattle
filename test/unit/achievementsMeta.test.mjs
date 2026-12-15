import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  ACHIEVEMENTS,
  TOTAL_ACHIEVEMENTS,
  achievementMeta,
  sortAchievementIds
} from '../../public/lib/achievements.mjs';

const require = createRequire(import.meta.url);
const { ACHIEVEMENTS: SERVER_RULES } = require('../../server/services/achievements.js');

test('client achievement metadata ids match server rule ids exactly', () => {
  const clientIds = ACHIEVEMENTS.map((a) => a.id).sort();
  const serverIds = SERVER_RULES.map((a) => a.id).sort();
  assert.deepEqual(clientIds, serverIds);
  assert.equal(TOTAL_ACHIEVEMENTS, ACHIEVEMENTS.length);
});

test('every metadata entry has a unique id, icon, title and description', () => {
  const seen = new Set();
  for (const item of ACHIEVEMENTS) {
    assert.equal(typeof item.id, 'string');
    assert.ok(item.id.length > 0);
    assert.equal(seen.has(item.id), false, `duplicate id ${item.id}`);
    seen.add(item.id);
    assert.ok(typeof item.icon === 'string' && item.icon.length > 0);
    assert.ok(typeof item.title === 'string' && item.title.length > 0);
    assert.ok(typeof item.desc === 'string' && item.desc.length > 0);
  }
});

test('achievementMeta returns known metadata and a safe fallback', () => {
  const known = ACHIEVEMENTS[0];
  assert.equal(achievementMeta(known.id), known);
  assert.deepEqual(achievementMeta('future-id'), {
    id: 'future-id',
    icon: '🏆',
    title: 'future-id',
    desc: ''
  });
});

test('sortAchievementIds orders ids canonically and keeps unknown ids at the end', () => {
  assert.deepEqual(sortAchievementIds(['the-end', 'first', 'streak3', 'double']), [
    'first',
    'double',
    'the-end',
    'streak3'
  ]);
  assert.deepEqual(
    sortAchievementIds([{ id: 'hero' }, { id: 'unknown-b' }, { id: 'first' }, { id: 'unknown-a' }]),
    ['first', 'hero', 'unknown-a', 'unknown-b']
  );
  assert.deepEqual(sortAchievementIds([]), []);
  assert.deepEqual(sortAchievementIds(null), []);
});

test('sortAchievementIds does not mutate the input array', () => {
  const input = ['hero', 'first'];
  const sorted = sortAchievementIds(input);
  assert.deepEqual(input, ['hero', 'first']);
  assert.deepEqual(sorted, ['first', 'hero']);
});

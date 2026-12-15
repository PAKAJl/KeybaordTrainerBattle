import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterTexts,
  estimateSeconds,
  formatEstimate,
  countChars,
  DEFAULT_TYPING_CPM
} from '../../public/lib/texts.mjs';

const TEXTS = [
  { title: 'Разминка', content: 'мама мыла раму', lang: 'ru', level: 'easy' },
  { title: 'The Fox', content: 'quick brown fox', lang: 'en', level: 'medium' },
  { title: 'Сложный диктант', content: 'съешь же ещё этих мягких булок', lang: 'ru', level: 'hard' }
];

test('filterTexts returns everything by default', () => {
  assert.equal(filterTexts(TEXTS).length, 3);
  assert.equal(filterTexts(TEXTS, {}).length, 3);
});

test('filterTexts filters by language and level', () => {
  assert.deepEqual(
    filterTexts(TEXTS, { lang: 'ru' }).map((x) => x.title),
    ['Разминка', 'Сложный диктант']
  );
  assert.deepEqual(
    filterTexts(TEXTS, { lang: 'ru', level: 'easy' }).map((x) => x.title),
    ['Разминка']
  );
  assert.equal(filterTexts(TEXTS, { level: 'medium' }).length, 1);
});

test('filterTexts searches title and content case-insensitively', () => {
  assert.deepEqual(
    filterTexts(TEXTS, { search: 'FOX' }).map((x) => x.title),
    ['The Fox']
  );
  assert.deepEqual(
    filterTexts(TEXTS, { search: '  раму ' }).map((x) => x.title),
    ['Разминка']
  );
  assert.equal(filterTexts(TEXTS, { search: 'нет такого' }).length, 0);
});

test('filterTexts handles invalid input safely', () => {
  assert.deepEqual(filterTexts(null), []);
  assert.deepEqual(filterTexts([null, undefined, TEXTS[0]]).length, 1);
});

test('estimateSeconds scales linearly with length and respects defaults', () => {
  const hundred = 'а'.repeat(100);
  assert.equal(estimateSeconds(hundred, 100), 60);
  assert.equal(estimateSeconds(hundred, DEFAULT_TYPING_CPM), 50);
  assert.equal(estimateSeconds(''), 0);
  assert.equal(estimateSeconds(null), 0);
  // Non-positive / invalid speed falls back to the default
  assert.equal(estimateSeconds(hundred, 0), 50);
  assert.equal(estimateSeconds(hundred, 'abc'), 50);
});

test('estimateSeconds counts code points, not UTF-16 units', () => {
  const emoji = '😀'.repeat(50);
  assert.equal(estimateSeconds(emoji, 120), 25);
});

test('formatEstimate rounds to human-friendly values', () => {
  assert.equal(formatEstimate(0), '');
  assert.equal(formatEstimate(20), '<1 мин');
  assert.equal(formatEstimate(50), '~1 мин');
  assert.equal(formatEstimate(120), '~2 мин');
  assert.equal(formatEstimate(3600), '~1 ч');
  assert.equal(formatEstimate(3900), '~1 ч 5 мин');
});

test('countChars counts code points', () => {
  assert.equal(countChars('abc'), 3);
  assert.equal(countChars('😀😀'), 2);
  assert.equal(countChars(null), 0);
});

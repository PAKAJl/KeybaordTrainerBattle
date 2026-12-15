import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeHtml,
  formatDuration,
  LANG_LABELS,
  LEVEL_LABELS
} from '../../public/lib/utils.mjs';

test('escapeHtml escapes all HTML-sensitive characters', () => {
  assert.equal(escapeHtml('<b>a & "b" \'c\'</b>'), '&lt;b&gt;a &amp; &quot;b&quot; &#39;c&#39;&lt;/b&gt;');
  assert.equal(escapeHtml('plain text 123'), 'plain text 123');
  assert.equal(escapeHtml('a > b && c < d'), 'a &gt; b &amp;&amp; c &lt; d');
});

test('escapeHtml stringifies non-string input safely', () => {
  assert.equal(escapeHtml(42), '42');
  assert.equal(escapeHtml(null), 'null');
  assert.equal(escapeHtml(undefined), 'undefined');
});

test('escapeHtml does not double-escape ampersands in already-escaped entities', () => {
  // Input is raw text, so "&lt;" must become "&amp;lt;" (no false entity pass-through)
  assert.equal(escapeHtml('&lt;'), '&amp;lt;');
});

test('label dictionaries cover all supported languages and levels', () => {
  assert.deepEqual(LANG_LABELS, { ru: 'рус', en: 'eng' });
  assert.deepEqual(LEVEL_LABELS, { easy: 'лёгкий', medium: 'средний', hard: 'сложный' });
});

test('formatDuration renders seconds under a minute as-is', () => {
  assert.equal(formatDuration(0), '0с');
  assert.equal(formatDuration(45), '45с');
  assert.equal(formatDuration(59), '59с');
  assert.equal(formatDuration(45.4), '45с');
});

test('formatDuration renders minutes and seconds', () => {
  assert.equal(formatDuration(60), '1 мин');
  assert.equal(formatDuration(65), '1 мин 5 с');
  assert.equal(formatDuration(125), '2 мин 5 с');
  assert.equal(formatDuration(120), '2 мин');
});

test('formatDuration handles invalid and negative values', () => {
  assert.equal(formatDuration(-10), '0с');
  assert.equal(formatDuration(undefined), '0с');
  assert.equal(formatDuration(null), '0с');
  assert.equal(formatDuration('abc'), '0с');
  assert.equal(formatDuration('90'), '1 мин 30 с');
});

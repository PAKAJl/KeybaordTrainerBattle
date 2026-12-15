import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  KEYBOARD_LAYOUTS,
  getLayoutRows,
  buildKeyIndex,
  detectLayoutMismatch
} from '../../public/lib/layout.mjs';

const RU_LETTERS = 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя';
const EN_LETTERS = 'abcdefghijklmnopqrstuvwxyz';

test('both layouts are defined with non-empty rows', () => {
  for (const lang of ['ru', 'en']) {
    assert.ok(Array.isArray(KEYBOARD_LAYOUTS[lang]));
    assert.ok(KEYBOARD_LAYOUTS[lang].length >= 5);
    for (const row of KEYBOARD_LAYOUTS[lang]) {
      assert.ok(row.length > 0);
      for (const key of row) assert.equal(typeof key.id, 'string');
    }
  }
});

test('getLayoutRows falls back to English for unknown languages', () => {
  assert.equal(getLayoutRows('ru'), KEYBOARD_LAYOUTS.ru);
  assert.equal(getLayoutRows('en'), KEYBOARD_LAYOUTS.en);
  assert.equal(getLayoutRows('de'), KEYBOARD_LAYOUTS.en);
  assert.equal(getLayoutRows(undefined), KEYBOARD_LAYOUTS.en);
});

test('buildKeyIndex("en") maps base chars without Shift and shifted chars with Shift', () => {
  const index = buildKeyIndex('en');
  assert.deepEqual(index.a, { id: 'KeyA', shift: false });
  assert.deepEqual(index.A, { id: 'KeyA', shift: true });
  assert.deepEqual(index.q, { id: 'KeyQ', shift: false });
  assert.deepEqual(index.Q, { id: 'KeyQ', shift: true });
  assert.deepEqual(index['!'], { id: 'Digit1', shift: true });
  assert.deepEqual(index['1'], { id: 'Digit1', shift: false });
  assert.deepEqual(index['/'], { id: 'Slash', shift: false });
  assert.deepEqual(index['?'], { id: 'Slash', shift: true });
  assert.deepEqual(index['\\'], { id: 'Backslash', shift: false });
  assert.deepEqual(index['|'], { id: 'Backslash', shift: true });
});

test('buildKeyIndex("ru") maps Cyrillic letters and punctuation', () => {
  const index = buildKeyIndex('ru');
  assert.deepEqual(index['й'], { id: 'KeyQ', shift: false });
  assert.deepEqual(index['Й'], { id: 'KeyQ', shift: true });
  assert.deepEqual(index['а'], { id: 'KeyF', shift: false });
  assert.deepEqual(index['А'], { id: 'KeyF', shift: true });
  assert.deepEqual(index['я'], { id: 'KeyZ', shift: false });
  assert.deepEqual(index['Я'], { id: 'KeyZ', shift: true });
  assert.deepEqual(index['ё'], { id: 'Backquote', shift: false });
  assert.deepEqual(index['Ё'], { id: 'Backquote', shift: true });
  assert.deepEqual(index['.'], { id: 'Slash', shift: false });
  assert.deepEqual(index[','], { id: 'Slash', shift: true });
  // In the ru layout the "/" sign is Shift+Backslash (first registration wins)
  assert.deepEqual(index['/'], { id: 'Backslash', shift: true });
  assert.deepEqual(index['№'], { id: 'Digit3', shift: true });
});

test('every alphabet letter is mapped in its layout', () => {
  const en = buildKeyIndex('en');
  for (const ch of EN_LETTERS) {
    assert.ok(en[ch], `en lowercase ${ch} missing`);
    assert.ok(en[ch.toUpperCase()], `en uppercase ${ch.toUpperCase()} missing`);
  }

  const ru = buildKeyIndex('ru');
  for (const ch of RU_LETTERS) {
    assert.ok(ru[ch], `ru lowercase ${ch} missing`);
    assert.ok(ru[ch.toUpperCase()], `ru uppercase ${ch.toUpperCase()} missing`);
  }
});

test('digits, space and newline are mapped in both layouts', () => {
  for (const lang of ['ru', 'en']) {
    const index = buildKeyIndex(lang);
    for (const digit of '0123456789') {
      assert.deepEqual(index[digit], { id: `Digit${digit}`, shift: false });
    }
    assert.deepEqual(index[' '], { id: 'Space', shift: false });
    assert.deepEqual(index['\n'], { id: 'Enter', shift: false });
  }
});

test('an unknown language falls back to the English layout', () => {
  assert.deepEqual(buildKeyIndex('xx'), buildKeyIndex('en'));
});

// ---------------- detectLayoutMismatch ----------------

test('detectLayoutMismatch detects English layout while typing Russian text', () => {
  const result = detectLayoutMismatch({ code: 'KeyF', key: 'f', expected: 'а', textLang: 'ru' });
  assert.deepEqual(result, { mismatch: true, expectedLang: 'ru' });

  // uppercase and other rows
  assert.deepEqual(
    detectLayoutMismatch({ code: 'KeyF', key: 'F', expected: 'А', textLang: 'ru' }),
    { mismatch: true, expectedLang: 'ru' }
  );
  assert.deepEqual(
    detectLayoutMismatch({ code: 'KeyQ', key: 'q', expected: 'й', textLang: 'ru' }),
    { mismatch: true, expectedLang: 'ru' }
  );
  assert.deepEqual(
    detectLayoutMismatch({ code: 'Backquote', key: '`', expected: 'ё', textLang: 'ru' }),
    { mismatch: true, expectedLang: 'ru' }
  );
});

test('detectLayoutMismatch detects Russian layout while typing English text', () => {
  assert.deepEqual(
    detectLayoutMismatch({ code: 'KeyF', key: 'а', expected: 'f', textLang: 'en' }),
    { mismatch: true, expectedLang: 'en' }
  );
  assert.deepEqual(
    detectLayoutMismatch({ code: 'KeyA', key: 'ф', expected: 'a', textLang: 'en' }),
    { mismatch: true, expectedLang: 'en' }
  );
  assert.deepEqual(
    detectLayoutMismatch({ code: 'KeyQ', key: 'й', expected: 'q', textLang: 'en' }),
    { mismatch: true, expectedLang: 'en' }
  );
});

test('detectLayoutMismatch handles punctuation that differs between layouts', () => {
  // ru: Shift+Slash is "," while en layout gives "/" on the same key
  assert.deepEqual(
    detectLayoutMismatch({ code: 'Slash', key: '/', expected: ',', textLang: 'ru' }),
    { mismatch: true, expectedLang: 'ru' }
  );
  // en: Slash is "/" while ru layout gives "." on the same key
  assert.deepEqual(
    detectLayoutMismatch({ code: 'Slash', key: '.', expected: '/', textLang: 'en' }),
    { mismatch: true, expectedLang: 'en' }
  );
  // ru: Period is "ю", en layout gives "." on the same key
  assert.deepEqual(
    detectLayoutMismatch({ code: 'Period', key: '.', expected: 'ю', textLang: 'ru' }),
    { mismatch: true, expectedLang: 'ru' }
  );
  // ru: Shift+Period is "Ю", en: Shift+Period is ">"
  assert.deepEqual(
    detectLayoutMismatch({ code: 'Period', key: '>', expected: 'Ю', textLang: 'ru' }),
    { mismatch: true, expectedLang: 'ru' }
  );
});

test('detectLayoutMismatch ignores digits, looks-alikes and random wrong keys', () => {
  // Digits are on the same keys in both layouts
  assert.deepEqual(
    detectLayoutMismatch({ code: 'Digit1', key: '2', expected: '1', textLang: 'ru' }),
    { mismatch: false, expectedLang: null }
  );
  // A wrong character from the correct layout is just a typo
  assert.deepEqual(
    detectLayoutMismatch({ code: 'KeyQ', key: 'q', expected: 'а', textLang: 'ru' }),
    { mismatch: false, expectedLang: null }
  );
  // Typing the expected character is never a mismatch
  assert.deepEqual(
    detectLayoutMismatch({ code: 'KeyF', key: 'а', expected: 'а', textLang: 'ru' }),
    { mismatch: false, expectedLang: null }
  );
  // Space/Enter have no layout-specific characters
  assert.deepEqual(
    detectLayoutMismatch({ code: 'Space', key: ' ', expected: 'а', textLang: 'ru' }),
    { mismatch: false, expectedLang: null }
  );
});

test('detectLayoutMismatch tolerates missing or unknown input', () => {
  assert.deepEqual(detectLayoutMismatch(), { mismatch: false, expectedLang: null });
  assert.deepEqual(detectLayoutMismatch({}), { mismatch: false, expectedLang: null });
  assert.deepEqual(
    detectLayoutMismatch({ code: 'KeyF', key: '', expected: 'а', textLang: 'ru' }),
    { mismatch: false, expectedLang: null }
  );
  assert.deepEqual(
    detectLayoutMismatch({ code: 'UnknownKey', key: 'f', expected: 'а', textLang: 'ru' }),
    { mismatch: false, expectedLang: null }
  );
  assert.deepEqual(
    detectLayoutMismatch({ code: 'KeyF', key: 'f', expected: 'а' }),
    { mismatch: true, expectedLang: 'ru' }
  );
});

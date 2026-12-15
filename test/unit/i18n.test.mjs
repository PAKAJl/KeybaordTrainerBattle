import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DICTS,
  SUPPORTED_LOCALES,
  DEFAULT_LOCALE,
  getLocale,
  setLocale,
  initLocale,
  t
} from '../../public/lib/i18n.mjs';

test('supported locales include ru and en, default is ru', () => {
  assert.deepEqual(SUPPORTED_LOCALES.sort(), ['en', 'ru']);
  assert.equal(DEFAULT_LOCALE, 'ru');
});

test('ru and en dictionaries have exactly the same keys and non-empty values', () => {
  const ruKeys = Object.keys(DICTS.ru).sort();
  const enKeys = Object.keys(DICTS.en).sort();
  assert.deepEqual(enKeys, ruKeys);

  for (const locale of SUPPORTED_LOCALES) {
    for (const [key, value] of Object.entries(DICTS[locale])) {
      assert.equal(typeof value, 'string', `${locale}.${key} must be a string`);
      assert.ok(value.trim().length > 0, `${locale}.${key} must not be empty`);
    }
  }
});

test('placeholders in ru and en match for every key', () => {
  const placeholders = (str) => (str.match(/\{(\w+)\}/g) || []).sort();
  for (const key of Object.keys(DICTS.ru)) {
    assert.deepEqual(placeholders(DICTS.en[key]), placeholders(DICTS.ru[key]), `placeholders differ for ${key}`);
  }
});

test('t() translates the active locale and falls back to ru', () => {
  try {
    initLocale();
    assert.equal(getLocale(), 'ru');
    assert.equal(t('common.cancel'), 'Отмена');
    assert.equal(t('admin.deleteText.title'), 'Удаление текста');

    setLocale('en');
    assert.equal(getLocale(), 'en');
    assert.equal(t('common.cancel'), 'Cancel');
    assert.equal(t('admin.deleteText.title'), 'Delete text');
  } finally {
    setLocale('ru');
  }
});

test('t() substitutes parameters and leaves unknown ones intact', () => {
  try {
    setLocale('ru');
    assert.equal(t('admin.deleteText.message', { title: 'Урок 1' }), 'Удалить текст «Урок 1»?');

    setLocale('en');
    assert.equal(t('admin.deleteText.message', { title: 'Lesson 1' }), 'Delete the text “Lesson 1”?');
    assert.equal(t('admin.deleteText.message', {}), 'Delete the text “{title}”?');
  } finally {
    setLocale('ru');
  }
});

test('t() returns the key itself for unknown keys', () => {
  assert.equal(t('does.not.exist'), 'does.not.exist');
});

test('missing keys in the active dictionary fall back to ru', () => {
  DICTS.ru['test.onlyRu'] = 'Только по-русски';
  try {
    setLocale('en');
    assert.equal(t('test.onlyRu'), 'Только по-русски');
  } finally {
    delete DICTS.ru['test.onlyRu'];
    setLocale('ru');
  }
});

test('setLocale ignores unsupported locales and returns the current one', () => {
  try {
    setLocale('en');
    assert.equal(setLocale('de'), 'en');
    assert.equal(getLocale(), 'en');
    assert.equal(setLocale('ru'), 'ru');
    assert.equal(getLocale(), 'ru');
  } finally {
    setLocale('ru');
  }
});

test('initLocale resets to the default when storage is unavailable', () => {
  try {
    setLocale('en');
    assert.equal(initLocale(), 'ru');
    assert.equal(getLocale(), 'ru');
  } finally {
    setLocale('ru');
  }
});

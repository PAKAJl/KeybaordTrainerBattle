// Physical key layouts for the on-screen keyboard hint (ru / en).
// Each key: { id: KeyboardEvent.code, base, shift } or { label, width, modifier }.

export const KEYBOARD_LAYOUTS = {
  en: [
    [
      { id: 'Backquote', base: '`', shift: '~' },
      { id: 'Digit1', base: '1', shift: '!' },
      { id: 'Digit2', base: '2', shift: '@' },
      { id: 'Digit3', base: '3', shift: '#' },
      { id: 'Digit4', base: '4', shift: '$' },
      { id: 'Digit5', base: '5', shift: '%' },
      { id: 'Digit6', base: '6', shift: '^' },
      { id: 'Digit7', base: '7', shift: '&' },
      { id: 'Digit8', base: '8', shift: '*' },
      { id: 'Digit9', base: '9', shift: '(' },
      { id: 'Digit0', base: '0', shift: ')' },
      { id: 'Minus', base: '-', shift: '_' },
      { id: 'Equal', base: '=', shift: '+' },
      { id: 'Backspace', label: '⌫', width: 2 }
    ],
    [
      { id: 'KeyQ', base: 'q', shift: 'Q' },
      { id: 'KeyW', base: 'w', shift: 'W' },
      { id: 'KeyE', base: 'e', shift: 'E' },
      { id: 'KeyR', base: 'r', shift: 'R' },
      { id: 'KeyT', base: 't', shift: 'T' },
      { id: 'KeyY', base: 'y', shift: 'Y' },
      { id: 'KeyU', base: 'u', shift: 'U' },
      { id: 'KeyI', base: 'i', shift: 'I' },
      { id: 'KeyO', base: 'o', shift: 'O' },
      { id: 'KeyP', base: 'p', shift: 'P' },
      { id: 'BracketLeft', base: '[', shift: '{' },
      { id: 'BracketRight', base: ']', shift: '}' },
      { id: 'Backslash', base: '\\', shift: '|' }
    ],
    [
      { id: 'KeyA', base: 'a', shift: 'A' },
      { id: 'KeyS', base: 's', shift: 'S' },
      { id: 'KeyD', base: 'd', shift: 'D' },
      { id: 'KeyF', base: 'f', shift: 'F' },
      { id: 'KeyG', base: 'g', shift: 'G' },
      { id: 'KeyH', base: 'h', shift: 'H' },
      { id: 'KeyJ', base: 'j', shift: 'J' },
      { id: 'KeyK', base: 'k', shift: 'K' },
      { id: 'KeyL', base: 'l', shift: 'L' },
      { id: 'Semicolon', base: ';', shift: ':' },
      { id: 'Quote', base: "'", shift: '"' },
      { id: 'Enter', label: 'Enter', width: 2.5 }
    ],
    [
      { id: 'ShiftLeft', label: 'Shift', width: 2.2, modifier: 'shift' },
      { id: 'KeyZ', base: 'z', shift: 'Z' },
      { id: 'KeyX', base: 'x', shift: 'X' },
      { id: 'KeyC', base: 'c', shift: 'C' },
      { id: 'KeyV', base: 'v', shift: 'V' },
      { id: 'KeyB', base: 'b', shift: 'B' },
      { id: 'KeyN', base: 'n', shift: 'N' },
      { id: 'KeyM', base: 'm', shift: 'M' },
      { id: 'Comma', base: ',', shift: '<' },
      { id: 'Period', base: '.', shift: '>' },
      { id: 'Slash', base: '/', shift: '?' },
      { id: 'ShiftRight', label: 'Shift', width: 2.2, modifier: 'shift' }
    ],
    [{ id: 'Space', label: 'Пробел', width: 9 }]
  ],
  ru: [
    [
      { id: 'Backquote', base: 'ё', shift: 'Ё' },
      { id: 'Digit1', base: '1', shift: '!' },
      { id: 'Digit2', base: '2', shift: '"' },
      { id: 'Digit3', base: '3', shift: '№' },
      { id: 'Digit4', base: '4', shift: ';' },
      { id: 'Digit5', base: '5', shift: '%' },
      { id: 'Digit6', base: '6', shift: ':' },
      { id: 'Digit7', base: '7', shift: '?' },
      { id: 'Digit8', base: '8', shift: '*' },
      { id: 'Digit9', base: '9', shift: '(' },
      { id: 'Digit0', base: '0', shift: ')' },
      { id: 'Minus', base: '-', shift: '_' },
      { id: 'Equal', base: '=', shift: '+' },
      { id: 'Backspace', label: '⌫', width: 2 }
    ],
    [
      { id: 'KeyQ', base: 'й', shift: 'Й' },
      { id: 'KeyW', base: 'ц', shift: 'Ц' },
      { id: 'KeyE', base: 'у', shift: 'У' },
      { id: 'KeyR', base: 'к', shift: 'К' },
      { id: 'KeyT', base: 'е', shift: 'Е' },
      { id: 'KeyY', base: 'н', shift: 'Н' },
      { id: 'KeyU', base: 'г', shift: 'Г' },
      { id: 'KeyI', base: 'ш', shift: 'Ш' },
      { id: 'KeyO', base: 'щ', shift: 'Щ' },
      { id: 'KeyP', base: 'з', shift: 'З' },
      { id: 'BracketLeft', base: 'х', shift: 'Х' },
      { id: 'BracketRight', base: 'ъ', shift: 'Ъ' },
      { id: 'Backslash', base: '\\', shift: '/' }
    ],
    [
      { id: 'KeyA', base: 'ф', shift: 'Ф' },
      { id: 'KeyS', base: 'ы', shift: 'Ы' },
      { id: 'KeyD', base: 'в', shift: 'В' },
      { id: 'KeyF', base: 'а', shift: 'А' },
      { id: 'KeyG', base: 'п', shift: 'П' },
      { id: 'KeyH', base: 'р', shift: 'Р' },
      { id: 'KeyJ', base: 'о', shift: 'О' },
      { id: 'KeyK', base: 'л', shift: 'Л' },
      { id: 'KeyL', base: 'д', shift: 'Д' },
      { id: 'Semicolon', base: 'ж', shift: 'Ж' },
      { id: 'Quote', base: 'э', shift: 'Э' },
      { id: 'Enter', label: 'Enter', width: 2.5 }
    ],
    [
      { id: 'ShiftLeft', label: 'Shift', width: 2.2, modifier: 'shift' },
      { id: 'KeyZ', base: 'я', shift: 'Я' },
      { id: 'KeyX', base: 'ч', shift: 'Ч' },
      { id: 'KeyC', base: 'с', shift: 'С' },
      { id: 'KeyV', base: 'м', shift: 'М' },
      { id: 'KeyB', base: 'и', shift: 'И' },
      { id: 'KeyN', base: 'т', shift: 'Т' },
      { id: 'KeyM', base: 'ь', shift: 'Ь' },
      { id: 'Comma', base: 'б', shift: 'Б' },
      { id: 'Period', base: 'ю', shift: 'Ю' },
      { id: 'Slash', base: '.', shift: ',' },
      { id: 'ShiftRight', label: 'Shift', width: 2.2, modifier: 'shift' }
    ],
    [{ id: 'Space', label: 'Пробел', width: 9 }]
  ]
};

// Returns rows for a language, falling back to English.
export function getLayoutRows(lang) {
  return KEYBOARD_LAYOUTS[lang] || KEYBOARD_LAYOUTS.en;
}

// Maps a produced character to the physical key and whether Shift is needed.
// Characters are split by code point ([...ch]) so surrogate pairs are not broken.
// First registration wins (matches the original render order).
export function buildKeyIndex(lang) {
  const rows = getLayoutRows(lang);
  const index = {};

  function register(ch, id, shift) {
    if (!ch || [...ch].length !== 1) return;
    if (!(ch in index)) index[ch] = { id, shift };
  }

  for (const row of rows) {
    for (const key of row) {
      if (key.base) register(key.base, key.id, false);
      if (key.shift) register(key.shift, key.id, true);
    }
  }

  index['\n'] = { id: 'Enter', shift: false };
  index[' '] = { id: 'Space', shift: false };
  return index;
}

function getKeyByCode(lang, code) {
  for (const row of getLayoutRows(lang)) {
    for (const key of row) {
      if (key.id === code) return key;
    }
  }
  return null;
}

function keyChars(key) {
  return [key.base, key.shift].filter((c) => typeof c === 'string' && c.length > 0);
}

// Heuristic for the wrong keyboard layout: the typed character belongs to the
// other layout (ru <-> en) on the same physical key as the expected character.
export function detectLayoutMismatch({ code, key, expected, textLang } = {}) {
  const no = { mismatch: false, expectedLang: null };
  if (!code || typeof key !== 'string' || key.length === 0) return no;
  if (typeof expected !== 'string' || expected.length === 0) return no;

  const targetLang = textLang === 'en' ? 'en' : 'ru';
  const otherLang = targetLang === 'en' ? 'ru' : 'en';
  const targetKey = getKeyByCode(targetLang, code);
  const otherKey = getKeyByCode(otherLang, code);
  if (!targetKey || !otherKey) return no;

  const targetChars = keyChars(targetKey);
  const otherChars = keyChars(otherKey);
  if (key === expected) return no;
  if (!targetChars.includes(expected)) return no;
  if (!otherChars.includes(key)) return no;

  return { mismatch: true, expectedLang: targetLang };
}

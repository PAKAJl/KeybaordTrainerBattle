// On-screen keyboard hint: renders the layout and highlights the next key.
import { KEYBOARD_LAYOUTS, buildKeyIndex } from '../public/lib/layout.mjs';

export function createKeyboard(keyboardEl) {
  let keyIndex = buildKeyIndex('en');

  function render(lang) {
    const rows = KEYBOARD_LAYOUTS[lang] || KEYBOARD_LAYOUTS.en;
    keyboardEl.innerHTML = '';
    keyIndex = buildKeyIndex(lang);

    rows.forEach((row) => {
      const rowEl = document.createElement('div');
      rowEl.className = 'keyboard-row';
      row.forEach((k) => {
        const keyEl = document.createElement('div');
        keyEl.className = 'key';
        keyEl.dataset.key = k.id;
        if (k.width) {
          keyEl.style.flexGrow = k.width;
          if (!k.base) keyEl.classList.add('wide');
        }
        if (k.modifier) keyEl.dataset.modifier = k.modifier;
        keyEl.textContent = k.label || k.base || '';
        rowEl.appendChild(keyEl);
      });
      keyboardEl.appendChild(rowEl);
    });

    keyboardEl.classList.remove('hidden');
  }

  function clearHighlights() {
    keyboardEl.querySelectorAll('.key.active, .key.shift-active').forEach((el) => {
      el.classList.remove('active', 'shift-active');
    });
  }

  // Highlights the key that produces `ch`; does nothing for unknown characters.
  function highlightChar(ch) {
    clearHighlights();
    const hit = keyIndex[ch];
    if (!hit) return;

    const keyEl = keyboardEl.querySelector(`.key[data-key="${hit.id}"]`);
    if (keyEl) keyEl.classList.add('active');
    if (hit.shift) {
      keyboardEl.querySelectorAll('.key[data-modifier="shift"]').forEach((el) => {
        el.classList.add('shift-active');
      });
    }
  }

  return { render, highlightChar, clearHighlights };
}

/* Keyboard Trainer Battle — student interface */
(() => {
  const $ = (id) => document.getElementById(id);

  const screens = {
    login: $('screen-login'),
    texts: $('screen-texts'),
    trainer: $('screen-trainer'),
    result: $('screen-result')
  };

  const LEVEL_LABELS = { easy: 'лёгкий', medium: 'средний', hard: 'сложный' };

  let user = KT.store.get('kt_user'); // { userId, alias }
  let texts = [];
  let currentText = null;

  // ---- Trainer state ----
  let target = '';
  let index = 0;
  let correctTotal = 0;
  const counted = new Set();
  let errors = 0;
  let startedAt = null;
  let finished = false;
  let roundActive = false;
  let combo = 0; // consecutive correct keystrokes
  let lastDealtDamage = 0;

  // ---- Socket ----
  const socket = io();
  let pendingChars = 0;

  function show(name) {
    Object.values(screens).forEach((s) => s.classList.add('hidden'));
    screens[name].classList.remove('hidden');
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }

  // ================= Auth =================
  function initLogin() {
    if (user) { enterTexts(); return; }
    show('login');
    const tryLogin = async () => {
      const alias = $('login-alias').value.trim();
      const code = $('login-code').value.trim();
      $('login-error').textContent = '';
      if (!alias || !code) { $('login-error').textContent = 'Введите псевдоним и код'; return; }
      try {
        $('login-btn').disabled = true;
        const data = await KT.api('/api/users/login', { method: 'POST', body: JSON.stringify({ alias, code }) });
        user = data;
        KT.store.set('kt_user', data);
        enterTexts();
      } catch (err) { $('login-error').textContent = err.message; }
      finally { $('login-btn').disabled = false; }
    };
    $('login-btn').addEventListener('click', tryLogin);
    $('login-code').addEventListener('keydown', (e) => e.key === 'Enter' && tryLogin());
    $('login-alias').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('login-code').focus(); });
  }

  $('logout-btn').addEventListener('click', () => { KT.store.remove('kt_user'); user = null; show('login'); });

  // ================= Texts =================
  async function enterTexts() {
    show('texts');
    $('texts-alias').textContent = user.alias;
    if (!texts.length) {
      try { texts = await KT.api('/api/texts'); } catch (err) { texts = []; console.error(err); }
    }
    const grid = $('texts-list');
    grid.innerHTML = '';
    texts.forEach((t) => {
      const card = document.createElement('div');
      card.className = 'text-card';
      card.innerHTML = `
        <div class="badges">
          <span class="badge ${t.lang}">${t.lang === 'ru' ? 'рус' : 'eng'}</span>
          <span class="badge ${t.level}">${LEVEL_LABELS[t.level] || t.level}</span>
        </div>
        <h3>${escapeHtml(t.title)}</h3>
        <p>${escapeHtml(t.content)}</p>`;
      card.addEventListener('click', () => startTrainer(t));
      grid.appendChild(card);
    });
  }

  // ================= Keyboard hint (kept) =================
  const KEYBOARD_LAYOUTS = {
    en: [
      [ { id: 'Backquote', base: '`', shift: '~' },{ id: 'Digit1', base: '1', shift: '!' },{ id: 'Digit2', base: '2', shift: '@' },{ id: 'Digit3', base: '3', shift: '#' },{ id: 'Digit4', base: '4', shift: '$' },{ id: 'Digit5', base: '5', shift: '%' },{ id: 'Digit6', base: '6', shift: '^' },{ id: 'Digit7', base: '7', shift: '&' },{ id: 'Digit8', base: '8', shift: '*' },{ id: 'Digit9', base: '9', shift: '(' },{ id: 'Digit0', base: '0', shift: ')' },{ id: 'Minus', base: '-', shift: '_' },{ id: 'Equal', base: '=', shift: '+' },{ id: 'Backspace', label: '⌫', width: 2 } ],
      [ { id: 'KeyQ', base: 'q', shift: 'Q' },{ id: 'KeyW', base: 'w', shift: 'W' },{ id: 'KeyE', base: 'e', shift: 'E' },{ id: 'KeyR', base: 'r', shift: 'R' },{ id: 'KeyT', base: 't', shift: 'T' },{ id: 'KeyY', base: 'y', shift: 'Y' },{ id: 'KeyU', base: 'u', shift: 'U' },{ id: 'KeyI', base: 'i', shift: 'I' },{ id: 'KeyO', base: 'o', shift: 'O' },{ id: 'KeyP', base: 'p', shift: 'P' },{ id: 'BracketLeft', base: '[', shift: '{' },{ id: 'BracketRight', base: ']', shift: '}' },{ id: 'Backslash', base: '\\', shift: '|' } ],
      [ { id: 'KeyA', base: 'a', shift: 'A' },{ id: 'KeyS', base: 's', shift: 'S' },{ id: 'KeyD', base: 'd', shift: 'D' },{ id: 'KeyF', base: 'f', shift: 'F' },{ id: 'KeyG', base: 'g', shift: 'G' },{ id: 'KeyH', base: 'h', shift: 'H' },{ id: 'KeyJ', base: 'j', shift: 'J' },{ id: 'KeyK', base: 'k', shift: 'K' },{ id: 'KeyL', base: 'l', shift: 'L' },{ id: 'Semicolon', base: ';', shift: ':' },{ id: 'Quote', base: "'", shift: '"' },{ id: 'Enter', label: 'Enter', width: 2.5 } ],
      [ { id: 'ShiftLeft', label: 'Shift', width: 2.2, modifier: 'shift' },{ id: 'KeyZ', base: 'z', shift: 'Z' },{ id: 'KeyX', base: 'x', shift: 'X' },{ id: 'KeyC', base: 'c', shift: 'C' },{ id: 'KeyV', base: 'v', shift: 'V' },{ id: 'KeyB', base: 'b', shift: 'B' },{ id: 'KeyN', base: 'n', shift: 'N' },{ id: 'KeyM', base: 'm', shift: 'M' },{ id: 'Comma', base: ',', shift: '<' },{ id: 'Period', base: '.', shift: '>' },{ id: 'Slash', base: '/', shift: '?' },{ id: 'ShiftRight', label: 'Shift', width: 2.2, modifier: 'shift' } ],
      [ { id: 'Space', label: 'Пробел', width: 9 } ]
    ],
    ru: [
      [ { id: 'Backquote', base: 'ё', shift: 'Ё' },{ id: 'Digit1', base: '1', shift: '!' },{ id: 'Digit2', base: '2', shift: '"' },{ id: 'Digit3', base: '3', shift: '№' },{ id: 'Digit4', base: '4', shift: ';' },{ id: 'Digit5', base: '5', shift: '%' },{ id: 'Digit6', base: '6', shift: ':' },{ id: 'Digit7', base: '7', shift: '?' },{ id: 'Digit8', base: '8', shift: '*' },{ id: 'Digit9', base: '9', shift: '(' },{ id: 'Digit0', base: '0', shift: ')' },{ id: 'Minus', base: '-', shift: '_' },{ id: 'Equal', base: '=', shift: '+' },{ id: 'Backspace', label: '⌫', width: 2 } ],
      [ { id: 'KeyQ', base: 'й', shift: 'Й' },{ id: 'KeyW', base: 'ц', shift: 'Ц' },{ id: 'KeyE', base: 'у', shift: 'У' },{ id: 'KeyR', base: 'к', shift: 'К' },{ id: 'KeyT', base: 'е', shift: 'Е' },{ id: 'KeyY', base: 'н', shift: 'Н' },{ id: 'KeyU', base: 'г', shift: 'Г' },{ id: 'KeyI', base: 'ш', shift: 'Ш' },{ id: 'KeyO', base: 'щ', shift: 'Щ' },{ id: 'KeyP', base: 'з', shift: 'З' },{ id: 'BracketLeft', base: 'х', shift: 'Х' },{ id: 'BracketRight', base: 'ъ', shift: 'Ъ' },{ id: 'Backslash', base: '\\', shift: '/' } ],
      [ { id: 'KeyA', base: 'ф', shift: 'Ф' },{ id: 'KeyS', base: 'ы', shift: 'Ы' },{ id: 'KeyD', base: 'в', shift: 'В' },{ id: 'KeyF', base: 'а', shift: 'А' },{ id: 'KeyG', base: 'п', shift: 'П' },{ id: 'KeyH', base: 'р', shift: 'Р' },{ id: 'KeyJ', base: 'о', shift: 'О' },{ id: 'KeyK', base: 'л', shift: 'Л' },{ id: 'KeyL', base: 'д', shift: 'Д' },{ id: 'Semicolon', base: 'ж', shift: 'Ж' },{ id: 'Quote', base: 'э', shift: 'Э' },{ id: 'Enter', label: 'Enter', width: 2.5 } ],
      [ { id: 'ShiftLeft', label: 'Shift', width: 2.2, modifier: 'shift' },{ id: 'KeyZ', base: 'я', shift: 'Я' },{ id: 'KeyX', base: 'ч', shift: 'Ч' },{ id: 'KeyC', base: 'с', shift: 'С' },{ id: 'KeyV', base: 'м', shift: 'М' },{ id: 'KeyB', base: 'и', shift: 'И' },{ id: 'KeyN', base: 'т', shift: 'Т' },{ id: 'KeyM', base: 'ь', shift: 'Ь' },{ id: 'Comma', base: 'б', shift: 'Б' },{ id: 'Period', base: 'ю', shift: 'Ю' },{ id: 'Slash', base: '.', shift: ',' },{ id: 'ShiftRight', label: 'Shift', width: 2.2, modifier: 'shift' } ],
      [ { id: 'Space', label: 'Пробел', width: 9 } ]
    ]
  };
  let keyIndex = {};
  function registerKey(ch, id, shift) { if (!ch || [...ch].length !== 1) return; if (!(ch in keyIndex)) keyIndex[ch] = { id, shift }; }
  function renderKeyboard(lang) {
    const rows = KEYBOARD_LAYOUTS[lang] || KEYBOARD_LAYOUTS.en;
    const kb = $('keyboard');
    kb.innerHTML = '';
    keyIndex = {};
    rows.forEach((row) => {
      const rowEl = document.createElement('div');
      rowEl.className = 'keyboard-row';
      row.forEach((k) => {
        const keyEl = document.createElement('div');
        keyEl.className = 'key';
        keyEl.dataset.key = k.id;
        if (k.width) { keyEl.style.flexGrow = k.width; if (!k.base) keyEl.classList.add('wide'); }
        if (k.modifier) keyEl.dataset.modifier = k.modifier;
        keyEl.textContent = k.label || k.base || '';
        rowEl.appendChild(keyEl);
        if (k.base) registerKey(k.base, k.id, false);
        if (k.shift) registerKey(k.shift, k.id, true);
      });
      kb.appendChild(rowEl);
    });
    keyIndex['\n'] = { id: 'Enter', shift: false };
    keyIndex[' '] = { id: 'Space', shift: false };
    kb.classList.remove('hidden');
  }
  function updateKeyHint() {
    const kb = $('keyboard');
    if (!kb) return;
    kb.querySelectorAll('.key.active, .key.shift-active').forEach((el) => el.classList.remove('active', 'shift-active'));
    if (finished || index >= target.length) return;
    const hit = keyIndex[target[index]];
    if (!hit) return;
    const keyEl = kb.querySelector(`.key[data-key="${hit.id}"]`);
    if (keyEl) keyEl.classList.add('active');
    if (hit.shift) kb.querySelectorAll('.key[data-modifier="shift"]').forEach((el) => el.classList.add('shift-active'));
  }

  // ================= Combo / Achievements (kept) =================
  function renderCombo(anim) {
    const el = $('combo');
    if (!el) return;
    el.textContent = `Комбо x${combo}`;
    el.classList.remove('combo-pop', 'combo-shake');
    void el.offsetWidth;
    if (combo > 0) { el.classList.remove('hidden'); if (anim === 'pop') el.classList.add('combo-pop'); }
    else if (anim === 'shake') { el.classList.remove('hidden'); el.classList.add('combo-shake'); }
    else { el.classList.add('hidden'); }
  }
  $('combo').addEventListener('animationend', (e) => { if (e.animationName === 'combo-shake' && combo === 0) $('combo').classList.add('hidden'); });

  const ACHIEVEMENTS = [
    { id: 'first', icon: '🔤', title: 'Первый символ', desc: 'Верный символ', check: (s) => s.chars >= 1 },
    { id: 'typist', icon: '⌨️', title: 'Печатор', desc: '10 символов', check: (s) => s.chars >= 10 },
    { id: 'skilled', icon: '🛠️', title: 'Умелец', desc: '100 символов', check: (s) => s.chars >= 100 },
    { id: 'hero', icon: '🦸', title: 'Клавиатурный герой', desc: '500 символов', check: (s) => s.chars >= 500 },
    { id: 'double', icon: '✌️', title: 'Двойное комбо', desc: 'Комбо ×2', check: (s) => s.combo >= 2 },
    { id: 'flawless', icon: '🎯', title: 'Безошибочник', desc: 'Комбо ×10', check: (s) => s.combo >= 10 },
    { id: 'balance', icon: '⚖️', title: 'Идеальный баланс', desc: 'Комбо ×25', check: (s) => s.combo >= 25 },
    { id: 'the-end', icon: '🏁', title: 'Это конец?', desc: 'Допечатать текст до конца', check: (s) => s.completed }
  ];
  let ach = { chars: 0, completed: false, earned: new Set() };
  function checkAchievements() {
    const state = { chars: ach.chars, combo, completed: ach.completed };
    for (const a of ACHIEVEMENTS) { if (ach.earned.has(a.id)) continue; if (a.check(state)) { ach.earned.add(a.id); showToast(a); } }
  }
  function showToast(a) {
    const box = $('ach-toasts'); if (!box) return;
    while (box.children.length >= 4) box.firstElementChild.remove();
    const el = document.createElement('div'); el.className = 'ach-toast';
    el.innerHTML = '<span class="toast-icon"></span><div class="toast-body"><span class="toast-label">Достижение</span><b></b><span class="toast-desc"></span></div>';
    el.querySelector('.toast-icon').textContent = a.icon; el.querySelector('b').textContent = a.title; el.querySelector('.toast-desc').textContent = a.desc;
    box.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, 2600);
  }
  function renderResultAchievements() {
    const wrap = $('result-achievements'); const list = $('result-ach-list'); list.innerHTML = '';
    const earned = ACHIEVEMENTS.filter((a) => ach.earned.has(a.id));
    if (!earned.length) { wrap.classList.add('hidden'); return; }
    $('result-ach-count').textContent = `${earned.length} из ${ACHIEVEMENTS.length}`;
    earned.forEach((a) => { const chip = document.createElement('span'); chip.className = 'ach-badge'; chip.textContent = `${a.icon} ${a.title}`; list.appendChild(chip); });
    wrap.classList.remove('hidden');
  }

  // ================= Damage =================
  function computeDamagePreview() {
    const cpm = computeCpm();
    const accuracyFactor = computeAccuracy() / 100;
    const dmg = (cpm + combo) * accuracyFactor;
    return Math.round(dmg * 10) / 10;
  }
  function formatDmg(n) {
    const num = Number(n) || 0;
    if (Math.abs(num - Math.round(num)) < 0.05) return String(Math.round(num));
    return num.toFixed(1);
  }
  function renderDamageStat() { $('stat-damage').textContent = formatDmg(lastDealtDamage || computeDamagePreview()); }

  // ================= Inventory / Items =================
  let inventory = [];
  const RARITY_LABELS = { common: 'Обычный', uncommon: 'Необычный', rare: 'Редкий', unique: 'Уникальный', legendary: 'Легендарный' };
  const RARITY_COLORS = { common: '#d7dbe8', uncommon: '#55ef7a', rare: '#5aa2ff', unique: '#c46bff', legendary: '#ffd166' };

  function fmtMult(v) {
    const n = Number(v);
    if (!n) return '';
    const pct = Math.round((n - 1) * 100);
    return (pct >= 0 ? '+' : '') + pct + '%';
  }
  function itemBonusLines(item) {
    const lines = [];
    if (Number(item.damageAdd)) lines.push(`<span class="tt-line">Урон: <b>+${formatDmg(item.damageAdd)}</b></span>`);
    if (Number(item.damageMultiplier)) lines.push(`<span class="tt-line">Множитель урона: <b>${fmtMult(item.damageMultiplier)}</b></span>`);
    if (Number(item.autoDamagePerSec)) lines.push(`<span class="tt-line">Автоурон: <b>+${formatDmg(item.autoDamagePerSec)}/сек</b></span>`);
    if (Number(item.autoDamageMultiplier)) lines.push(`<span class="tt-line">Множитель автоурона: <b>${fmtMult(item.autoDamageMultiplier)}</b></span>`);
    if (Number(item.critChanceAdd)) lines.push(`<span class="tt-line">Шанс крита: <b>+${Math.round(Number(item.critChanceAdd) * 100)}%</b></span>`);
    if (Number(item.critMultiplier)) lines.push(`<span class="tt-line">Множитель крита: <b>${fmtMult(item.critMultiplier)}</b></span>`);
    if (!lines.length) lines.push('<span class="tt-line muted">Нет бонусов</span>');
    return lines.join('');
  }

  function renderInventory() {
    const bar = $('inventory-bar');
    if (!bar) return;
    bar.innerHTML = '';
    $('inventory-count').textContent = String(inventory.length);
    inventory.forEach((item) => {
      const slot = document.createElement('div');
      slot.className = `item-slot rarity-${item.rarity || 'common'}`;
      slot.innerHTML = `
        <img src="${escapeHtml(item.image || '')}" alt="${escapeHtml(item.name || '')}">
        <div class="item-tooltip">
          <div class="tt-name">${escapeHtml(item.name || 'Предмет')}</div>
          <div class="tt-rarity">${escapeHtml(RARITY_LABELS[item.rarity] || item.rarity || '')}</div>
          ${itemBonusLines(item)}
        </div>`;
      bar.appendChild(slot);
    });
  }

  function showDropEffect(item) {
    const rarity = item.rarity || 'common';
    const color = RARITY_COLORS[rarity] || '#d7dbe8';
    const intensity = { common: 0.08, uncommon: 0.14, rare: 0.2, unique: 0.28, legendary: 0.42 }[rarity] || 0.08;
    const flash = document.createElement('div');
    flash.className = 'screen-flash show';
    flash.style.background = `radial-gradient(circle at center, ${color}${Math.round(intensity * 255).toString(16).padStart(2,'0')} 0%, transparent 70%)`;
    document.body.appendChild(flash);
    setTimeout(() => flash.remove(), 800);

    const wrap = document.createElement('div');
    wrap.className = 'drop-fx';
    wrap.innerHTML = `
      <div class="drop-fx-card rarity-${escapeHtml(rarity)}">
        <img src="${escapeHtml(item.image || '')}" alt="">
        <div>
          <div class="drop-rarity" style="color:${color}">${escapeHtml(RARITY_LABELS[rarity] || rarity)}</div>
          <div class="drop-name" style="color:${color}">${escapeHtml(item.name || 'Предмет')}</div>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    const life = { common: 1800, uncommon: 1900, rare: 2000, unique: 2200, legendary: 2600 }[rarity] || 1800;
    setTimeout(() => wrap.remove(), life);
  }

  function showMergeEffect(item) {
    const rarity = item.rarity || 'common';
    const color = RARITY_COLORS[rarity] || '#d7dbe8';
    const flash = document.createElement('div');
    flash.className = 'screen-flash show';
    flash.style.background = `radial-gradient(circle at center, ${color}55 0%, transparent 70%)`;
    document.body.appendChild(flash);
    setTimeout(() => flash.remove(), 900);

    const wrap = document.createElement('div');
    wrap.className = 'drop-fx';
    wrap.innerHTML = `
      <div class="drop-fx-card rarity-${escapeHtml(rarity)}">
        <img src="${escapeHtml(item.image || '')}" alt="">
        <div>
          <div class="drop-rarity" style="color:${color}">Слияние! → ${escapeHtml(RARITY_LABELS[rarity] || rarity)}</div>
          <div class="drop-name" style="color:${color}">${escapeHtml(item.name || 'Предмет')}</div>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    setTimeout(() => wrap.remove(), 2400);
  }

  function resetInventory() { inventory = []; renderInventory(); }

  function spawnDamageFloat(damage, crit) {
    const container = $('damage-floats');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `damage-float${crit ? ' crit' : ''}`;
    el.textContent = `-${formatDmg(damage)}`;
    const x = 30 + Math.random() * 40;
    const y = 25 + Math.random() * 30;
    el.style.left = `${x}%`;
    el.style.top = `${y}%`;
    container.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  function triggerBossHitFx(crit) {
    const img = $('trainer-boss-image');
    if (!img) return;
    img.classList.remove('hit', 'crit-hit');
    void img.offsetWidth;
    img.classList.add(crit ? 'crit-hit' : 'hit');
    const fx = $('boss-hit-fx');
    if (!fx) return;
    fx.classList.remove('show', 'crit');
    void fx.offsetWidth;
    fx.classList.add('show');
    if (crit) fx.classList.add('crit');
  }

  // ================= Trainer =================
  function startTrainer(text) {
    currentText = text;
    target = text.content;
    index = 0;
    correctTotal = 0;
    counted.clear();
    errors = 0;
    startedAt = null;
    finished = false;
    pendingChars = 0;
    combo = 0;
    lastDealtDamage = 0;
    renderCombo();
    ach = { chars: 0, completed: false, earned: new Set() };

    renderTarget();
    renderKeyboard(text.lang);
    $('progress-fill').style.width = '0%';
    $('focus-hint').classList.add('hidden');
    $('boss-defeated-banner').classList.add('hidden');

    show('trainer');
    updateCursor();
    updateStats();
    document.addEventListener('keydown', onKey);
    $('tape-viewport').addEventListener('click', () => $('focus-hint').classList.add('hidden'));
    // sync boss visuals
    renderRoundBar(lastRoundState);
    // re-center after layout
    requestAnimationFrame(() => centerTape());
  }

  function renderTarget() {
    const box = $('target-text');
    box.innerHTML = '';
    [...target].forEach((ch, i) => {
      const span = document.createElement('span');
      span.className = 'char';
      span.dataset.i = i;
      if (ch === ' ') { span.textContent = '·'; span.classList.add('space-char'); }
      else if (ch === '\n') { span.textContent = '↵'; span.classList.add('nl-char'); }
      else { span.textContent = ch; }
      box.appendChild(span);
    });
  }

  function charEl(i) { return document.querySelector(`#target-text .char[data-i="${i}"]`); }

  function updateCursor() {
    document.querySelectorAll('#target-text .current').forEach((el) => el.classList.remove('current'));
    const el = charEl(index);
    if (el && !finished) el.classList.add('current');
    centerTape();
    updateKeyHint();
  }

  function centerTape() {
    const viewport = $('tape-viewport');
    const tape = $('target-text');
    const el = charEl(index);
    if (!viewport || !tape) return;
    if (!el) { tape.style.transform = 'translateX(0px)'; return; }
    const vpWidth = viewport.clientWidth;
    const charLeft = el.offsetLeft;
    const charWidth = el.offsetWidth;
    const offset = (vpWidth / 2) - (charLeft + charWidth / 2);
    tape.style.transform = `translateX(${offset}px)`;
  }

  window.addEventListener('resize', () => { if (!screens.trainer.classList.contains('hidden')) centerTape(); });

  function onKey(e) {
    if (screens.trainer.classList.contains('hidden')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') { finishTrainer(); return; }
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (index > 0) {
        index -= 1;
        combo = 0;
        renderCombo();
        const el = charEl(index);
        if (el) el.classList.remove('ok', 'bad');
        updateCursor();
        updateProgress();
        renderDamageStat();
      }
      return;
    }
    if (e.key.length !== 1 && e.key !== 'Enter') return;
    e.preventDefault();
    if (finished) return;

    const expected = target[index];
    const typed = e.key === 'Enter' ? '\n' : e.key;
    if (typed !== expected) {
      errors += 1;
      combo = 0;
      renderCombo('shake');
      const el = charEl(index);
      if (el) { el.classList.add('bad'); setTimeout(() => el.classList.remove('bad'), 180); }
      updateStats();
      return;
    }

    if (startedAt === null) startedAt = Date.now();
    const el = charEl(index);
    if (el) { el.classList.remove('bad'); el.classList.add('ok'); }
    if (!counted.has(index)) {
      counted.add(index);
      correctTotal += 1;
      ach.chars += 1;
      pendingChars += 1;
    }
    combo += 1;
    renderCombo('pop');
    checkAchievements();
    // preview damage stat (deterministic)
    lastDealtDamage = computeDamagePreview();
    renderDamageStat();
    flushRoundBatch();

    index += 1;
    updateCursor();
    updateProgress();
    updateStats();

    if (index >= target.length) finishTrainer();
  }

  function updateProgress() {
    const pct = target.length ? (index / target.length) * 100 : 0;
    $('progress-fill').style.width = `${pct}%`;
  }

  function elapsedSec() { if (!startedAt) return 0; return Math.max((Date.now() - startedAt) / 1000, 0.5); }
  function computeCpm() { return Math.round(correctTotal / (elapsedSec() / 60)); }
  function computeAccuracy() { const total = correctTotal + errors; return total ? Math.round((correctTotal / total) * 100) : 100; }
  function updateStats() {
    $('stat-cpm').textContent = startedAt ? computeCpm() : 0;
    $('stat-accuracy').textContent = `${computeAccuracy()}%`;
    $('stat-errors').textContent = errors;
    renderDamageStat();
  }

  // ---- Round reporting (batched) ----
  const FLUSH_MS = 180;
  let lastFlush = 0;
  function flushRoundBatch(force = false) {
    if (!user || pendingChars <= 0) return;
    const now = Date.now();
    if (!force && now - lastFlush < FLUSH_MS) return;
    lastFlush = now;
    socket.emit('type', {
      userId: user.userId,
      alias: user.alias,
      chars: pendingChars,
      cpm: computeCpm(),
      accuracy: computeAccuracy(),
      streak: combo
    });
    pendingChars = 0;
  }
  setInterval(() => flushRoundBatch(), FLUSH_MS);

  function finishTrainer() {
    if (finished) return;
    finished = true;
    if (index >= target.length) ach.completed = true;
    checkAchievements();
    updateKeyHint();
    combo = 0;
    renderCombo();
    flushRoundBatch(true);
    document.removeEventListener('keydown', onKey);

    const cpm = startedAt ? computeCpm() : 0;
    const accuracy = computeAccuracy();
    const duration = startedAt ? Math.round((Date.now() - startedAt) / 1000) : 0;

    KT.api('/api/results', {
      method: 'POST',
      body: JSON.stringify({ userId: user.userId, textId: currentText._id, cpm, accuracy, typedChars: correctTotal, errors, duration })
    }).catch(() => {});

    $('result-cpm').textContent = cpm;
    $('result-accuracy').textContent = `${accuracy}%`;
    $('result-chars').textContent = correctTotal;
    $('result-time').textContent = `${duration}с`;
    renderResultAchievements();
    show('result');
  }

  $('stop-btn').addEventListener('click', finishTrainer);
  $('again-btn').addEventListener('click', () => startTrainer(currentText));
  $('to-texts-btn').addEventListener('click', () => { currentText = null; enterTexts(); });
  $('back-btn').addEventListener('click', () => { finished = true; flushRoundBatch(true); document.removeEventListener('keydown', onKey); enterTexts(); });

  window.addEventListener('blur', () => { if (startedAt && !finished && !screens.trainer.classList.contains('hidden')) $('focus-hint').classList.remove('hidden'); });
  $('focus-hint').addEventListener('click', () => $('focus-hint').classList.add('hidden'));

  // ================= Round / Boss state =================
  let lastRoundState = null;
  function renderRoundBar(state) {
    lastRoundState = state;
    roundActive = Boolean(state && state.active);
    const boss = state && state.boss;
    let share = 0;
    if (state && user) {
      const me = (state.participants || []).find((p) => p.userId === user.userId);
      if (me) {
        share = me.share;
        if (Array.isArray(me.items)) { inventory = me.items; renderInventory(); }
      } else if (!state.active && !state.victory) {
        // no active session / not in participants - keep as is
      }
    }
    if (!boss && !roundActive) {
      // when there's no session at all, clear inventory
      // but keep if we just don't have boss in payload; be conservative
    }

    const bars = [
      { bar: 'round-bar', img: 'round-boss-img', name: 'round-boss-name', fill: 'round-boss-hp-fill', hp: 'round-boss-hp-text', share: 'round-my-share', live: null },
      { bar: 'trainer-round', img: 'trainer-boss-img', name: 'trainer-boss-name', fill: 'trainer-boss-hp-fill', hp: 'trainer-boss-hp-text', share: 'trainer-round-share', live: 'trainer-boss-live' }
    ];
    bars.forEach((b) => {
      const bar = $(b.bar);
      if (!boss) { bar.classList.add('hidden'); return; }
      bar.classList.remove('hidden');
      $(b.img).src = boss.image || '';
      $(b.img).style.visibility = boss.image ? 'visible' : 'hidden';
      $(b.name).textContent = boss.name || 'Босс';
      const maxHp = Number(boss.maxHp) || 0;
      const hp = Math.max(0, Number(boss.hp) || 0);
      const pct = maxHp > 0 ? (hp / maxHp) * 100 : 0;
      $(b.fill).style.width = `${pct}%`;
      $(b.fill).classList.toggle('low', pct <= 25);
      $(b.fill).classList.toggle('mid', pct > 25 && pct <= 55);
      $(b.hp).textContent = `${formatNum(hp)} / ${formatNum(maxHp)} HP`;
      $(b.share).textContent = `${share}%`;
      if (b.live) {
        if (state && state.victory) { $(b.live).textContent = '🏆 ПОБЕЖДЁН'; $(b.live).classList.add('victory-text'); }
        else if (state && state.active) { $(b.live).textContent = '● БОЙ АКТИВЕН'; $(b.live).classList.remove('victory-text'); }
        else { $(b.live).textContent = '● СЕССИЯ'; $(b.live).classList.remove('victory-text'); }
      }
    });

    // trainer boss visual
    const tImg = $('trainer-boss-image');
    const visual = document.querySelector('.boss-visual');
    if (boss) {
      if (visual) visual.classList.remove('hidden');
      if (boss.image) { tImg.src = boss.image; tImg.style.visibility = 'visible'; }
      else { tImg.removeAttribute('src'); tImg.style.visibility = 'hidden'; }
    } else {
      if (visual) visual.classList.add('hidden');
      tImg.removeAttribute('src');
    }
    const arena = document.querySelector('.battle-arena');
    if (arena) arena.classList.toggle('no-boss', !boss);
    const banner = $('boss-defeated-banner');
    if (state && state.victory) banner.classList.remove('hidden'); else banner.classList.add('hidden');
  }

  function formatNum(n) {
    const num = Number(n) || 0;
    if (Math.abs(num - Math.round(num)) < 0.05) return Math.round(num).toLocaleString('ru-RU');
    return num.toLocaleString('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }

  socket.on('round:state', renderRoundBar);
  socket.on('round:started', (state) => { resetInventory(); renderRoundBar(state); });
  socket.on('tick', (state) => renderRoundBar(state));
  socket.on('round:finished', () => { resetInventory(); renderRoundBar({ active: false, victory: false, boss: null, participants: [] }); });
  socket.on('boss:defeated', (state) => { renderRoundBar(state); });

  socket.on('boss:hit', (payload) => {
    // Sync HP via round bar render on next tick is enough, but update immediately
    if (lastRoundState && lastRoundState.boss) {
      lastRoundState.boss.hp = payload.bossHp;
      lastRoundState.boss.maxHp = payload.bossMaxHp;
      lastRoundState.boss.defeated = payload.defeated;
      const maxHp = Number(payload.bossMaxHp) || 0;
      const hp = Math.max(0, Number(payload.bossHp) || 0);
      const pct = maxHp > 0 ? (hp / maxHp) * 100 : 0;
      ['round-boss-hp-fill', 'trainer-boss-hp-fill'].forEach((id) => {
        const el = $(id); if (!el) return;
        el.style.width = `${pct}%`;
        el.classList.toggle('low', pct <= 25);
        el.classList.toggle('mid', pct > 25 && pct <= 55);
      });
      const txt = `${formatNum(hp)} / ${formatNum(maxHp)} HP`;
      const a = $('round-boss-hp-text'); if (a) a.textContent = txt;
      const b = $('trainer-boss-hp-text'); if (b) b.textContent = txt;
    }

    // Only show float/FX for my own hits (and when trainer visible)
    if (!user || payload.userId !== user.userId) return;
    if (screens.trainer.classList.contains('hidden')) return;
    const hits = Math.max(1, Number(payload.hits) || 1);
    lastDealtDamage = Math.round(((Number(payload.damage) || 0) / hits) * 10) / 10;
    renderDamageStat();
    spawnDamageFloat(payload.damage, payload.crit);
    triggerBossHitFx(payload.crit);
  });

  socket.on('boss:auto', (payload) => {
    if (!payload) return;
    if (lastRoundState && lastRoundState.boss) {
      lastRoundState.boss.hp = payload.bossHp;
      lastRoundState.boss.maxHp = payload.bossMaxHp;
    }
    const maxHp = Number(payload.bossMaxHp) || 0;
    const hp = Math.max(0, Number(payload.bossHp) || 0);
    const pct = maxHp > 0 ? (hp / maxHp) * 100 : 0;
    ['round-boss-hp-fill', 'trainer-boss-hp-fill'].forEach((id) => {
      const el = $(id); if (!el) return;
      el.style.width = `${pct}%`;
      el.classList.toggle('low', pct <= 25);
      el.classList.toggle('mid', pct > 25 && pct <= 55);
    });
    const txt = `${formatNum(hp)} / ${formatNum(maxHp)} HP`;
    const a = $('round-boss-hp-text'); if (a) a.textContent = txt;
    const b = $('trainer-boss-hp-text'); if (b) b.textContent = txt;
  });

  socket.on('item:drop', ({ userId, item }) => {
    if (!user || userId !== user.userId || !item) return;
    // avoid duplicates (tick resync may already include it)
    if (!inventory.some((i) => i.uid === item.uid)) {
      inventory.push(item);
      renderInventory();
    }
    showDropEffect(item);
  });

  socket.on('item:merge', ({ userId, consumed, item }) => {
    if (!user || userId !== user.userId || !item) return;
    const consumedSet = new Set(consumed || []);
    inventory = inventory.filter((i) => !consumedSet.has(i.uid));
    if (!inventory.some((i) => i.uid === item.uid)) inventory.push(item);
    renderInventory();
    showMergeEffect(item);
  });

  // admin changed the text list
  socket.on('texts:changed', () => { if (!screens.texts.classList.contains('hidden')) { texts = []; enterTexts(); } });

  // ================= Boot =================
  initLogin();
})();

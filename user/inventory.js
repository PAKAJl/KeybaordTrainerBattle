// Battle inventory UI, item effects and battle-specific number formatting.
import { escapeHtml, formatDmg, formatNum } from '../public/lib/utils.mjs';

export { formatDmg, formatNum };

export const RARITY_LABELS = {
  common: 'Обычный',
  uncommon: 'Необычный',
  rare: 'Редкий',
  unique: 'Уникальный',
  legendary: 'Легендарный'
};

const RARITY_COLORS = {
  common: '#d7dbe8',
  uncommon: '#55ef7a',
  rare: '#5aa2ff',
  unique: '#c46bff',
  legendary: '#ffd166'
};

function fmtMult(v) {
  const n = Number(v);
  if (!n) return '';
  const pct = Math.round((n - 1) * 100);
  return `${pct >= 0 ? '+' : ''}${pct}%`;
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

export function showDropEffect(item) {
  const rarity = item.rarity || 'common';
  const color = RARITY_COLORS[rarity] || '#d7dbe8';
  const intensity = { common: 0.08, uncommon: 0.14, rare: 0.2, unique: 0.28, legendary: 0.42 }[rarity] || 0.08;
  const flash = document.createElement('div');
  flash.className = 'screen-flash show';
  flash.style.background = `radial-gradient(circle at center, ${color}${Math.round(intensity * 255).toString(16).padStart(2, '0')} 0%, transparent 70%)`;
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

export function showMergeEffect(item) {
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

// Owns the student's current inventory and renders the inventory bar.
export function createInventoryUI() {
  let items = [];

  function render() {
    const bar = document.getElementById('inventory-bar');
    if (!bar) return;
    bar.innerHTML = '';
    const countEl = document.getElementById('inventory-count');
    if (countEl) countEl.textContent = String(items.length);
    items.forEach((item) => {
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

  // Replaces the inventory with the server state (tick resync).
  function set(list) {
    items = Array.isArray(list) ? list.slice() : [];
    render();
  }

  // Adds an item if it is not present yet (returns true when added).
  function add(item) {
    if (!item) return false;
    if (items.some((i) => i.uid === item.uid)) return false;
    items.push(item);
    render();
    return true;
  }

  // Applies a merge: removes consumed uids and adds the upgraded item.
  function merge(consumed, item) {
    const consumedSet = new Set(consumed || []);
    items = items.filter((i) => !consumedSet.has(i.uid));
    if (item && !items.some((i) => i.uid === item.uid)) items.push(item);
    render();
  }

  function reset() {
    items = [];
    render();
  }

  return { set, add, merge, reset, render, list: () => items };
}

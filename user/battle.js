// Boss battle UI: round bar, boss arena, HP, inventory, loot drops and hit effects.
import { escapeHtml } from '../public/lib/utils.mjs';

const RARITY_LABELS = {
  common: 'Обычный',
  uncommon: 'Необычный',
  rare: 'Редкий',
  unique: 'Уникальный',
  legendary: 'Легендарный'
};

const RARITY_CLASSES = ['common', 'uncommon', 'rare', 'unique', 'legendary'];

function round1(n) {
  return Math.round(n * 10) / 10;
}

function formatNum(n) {
  const num = Number(n) || 0;
  if (Math.abs(num - Math.round(num)) < 0.05) return Math.round(num).toLocaleString('ru-RU');
  return num.toLocaleString('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function formatDmg(n) {
  const num = Number(n) || 0;
  if (Math.abs(num - Math.round(num)) < 0.05) return String(Math.round(num));
  return num.toFixed(1);
}

function fmtMult(v) {
  const n = Number(v);
  if (!n) return '';
  const pct = Math.round((n - 1) * 100);
  return `${pct >= 0 ? '+' : ''}${pct}%`;
}

function itemBonusLines(item) {
  const lines = [];
  if (Number(item.damageAdd)) lines.push({ label: 'Урон', value: `+${formatDmg(item.damageAdd)}` });
  if (Number(item.damageMultiplier)) {
    lines.push({ label: 'Множитель урона', value: fmtMult(item.damageMultiplier) });
  }
  if (Number(item.autoDamagePerSec)) {
    lines.push({ label: 'Автоурон', value: `+${formatDmg(item.autoDamagePerSec)}/сек` });
  }
  if (Number(item.autoDamageMultiplier)) {
    lines.push({ label: 'Множитель автоурона', value: fmtMult(item.autoDamageMultiplier) });
  }
  if (Number(item.critChanceAdd)) {
    lines.push({ label: 'Шанс крита', value: `+${Math.round(Number(item.critChanceAdd) * 100)}%` });
  }
  if (Number(item.critMultiplier)) {
    lines.push({ label: 'Множитель крита', value: fmtMult(item.critMultiplier) });
  }
  if (Number(item.streakMultiplier) > 1) {
    lines.push({ label: 'Множитель серии', value: fmtMult(item.streakMultiplier) });
  }
  if (Number(item.regenReduction)) {
    lines.push({
      label: 'Ослабление регена',
      value: `-${Math.round(Number(item.regenReduction) * 100)}%`
    });
  }
  if (Number(item.dropChanceMultiplier) > 1) {
    lines.push({ label: 'Шанс дропа', value: fmtMult(item.dropChanceMultiplier) });
  }
  return lines;
}

function rarityOf(item) {
  return RARITY_CLASSES.includes(item && item.rarity) ? item.rarity : 'common';
}

export function createBattleUi({ socket, getUser, screens }) {
  const $ = (id) => document.getElementById(id);

  let lastRoundState = null;
  let inventory = [];
  let lastInventorySig = '';
  const myStats = { damage: 0, crits: 0 };

  // ================= Inventory =================
  function renderInventory() {
    const wrap = $('inventory-wrap');
    const bar = $('inventory-bar');
    const count = $('inventory-count');
    if (!wrap || !bar) return;
    const bossSession = Boolean(
      lastRoundState &&
        lastRoundState.boss &&
        (lastRoundState.active || lastRoundState.victory)
    );
    // The item field ("поле для предметов") is part of the battle arena and
    // stays visible for the whole boss session, even while empty.
    wrap.classList.toggle('hidden', !bossSession);
    // Rebuilding the slots on every tick would drop hover/focus and flicker,
    // so only touch the DOM when the item set or session state actually changes.
    const sig = `${bossSession ? 1 : 0}|${inventory
      .map((item) => `${item.uid}:${item.rarity}`)
      .join('|')}`;
    if (sig === lastInventorySig) return;
    lastInventorySig = sig;
    bar.innerHTML = '';
    if (count) count.textContent = String(inventory.length);
    if (!inventory.length) {
      const empty = document.createElement('span');
      empty.className = 'inventory-empty';
      empty.textContent = 'Пока пусто — предметы выпадают за правильные нажатия';
      bar.appendChild(empty);
      return;
    }
    inventory.forEach((item) => {
      const rarity = rarityOf(item);
      const bonuses = itemBonusLines(item);
      const plain = bonuses.length
        ? bonuses.map((b) => `${b.label}: ${b.value}`).join(', ')
        : 'без бонусов';
      const slot = document.createElement('div');
      slot.className = `item-slot rarity-${rarity}`;
      slot.tabIndex = 0;
      slot.setAttribute(
        'aria-label',
        `${item.name || 'Предмет'}, ${RARITY_LABELS[rarity]}. ${plain}`
      );
      slot.innerHTML = `
        <img src="${escapeHtml(item.image || '')}" alt="" draggable="false">
        <div class="item-tooltip" role="tooltip">
          <div class="tt-name">${escapeHtml(item.name || 'Предмет')}</div>
          <div class="tt-rarity">${escapeHtml(RARITY_LABELS[rarity])}</div>
          ${
            bonuses.length
              ? bonuses
                  .map(
                    (b) =>
                      `<span class="tt-line">${escapeHtml(b.label)}: <b>${escapeHtml(b.value)}</b></span>`
                  )
                  .join('')
              : '<span class="tt-line muted">Нет бонусов</span>'
          }
        </div>`;
      bar.appendChild(slot);
    });
  }

  function resetInventory() {
    inventory = [];
    renderInventory();
  }

  function showDropEffect(item, merge = false) {
    const rarity = rarityOf(item);
    const flash = document.createElement('div');
    flash.className = 'screen-flash';
    flash.dataset.rarity = rarity;
    document.body.appendChild(flash);
    setTimeout(() => flash.remove(), 800);

    const life = merge ? 2400 : { common: 1800, uncommon: 1900, rare: 2000, unique: 2200, legendary: 2600 }[rarity] || 1800;
    const wrap = document.createElement('div');
    wrap.className = 'drop-fx';
    wrap.innerHTML = `
      <div class="drop-fx-card rarity-${rarity}">
        <img src="${escapeHtml(item.image || '')}" alt="">
        <div>
          <div class="drop-rarity">${merge ? 'Слияние! → ' : 'Новый предмет · '}${escapeHtml(RARITY_LABELS[rarity])}</div>
          <div class="drop-name">${escapeHtml(item.name || 'Предмет')}</div>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    setTimeout(() => wrap.remove(), life);
  }

  // ================= Boss visuals =================
  function setBarClass(el, cls, on) {
    if (el) el.classList.toggle(cls, Boolean(on));
  }

  function applyBossHp(hp, maxHp, defeated) {
    const max = Number(maxHp) || 0;
    const cur = Math.max(0, Number(hp) || 0);
    const pct = max > 0 ? (cur / max) * 100 : 0;
    const text = `${formatNum(cur)} / ${formatNum(max)} HP`;
    for (const [fillId, textId] of [
      ['round-boss-hp-fill', 'round-boss-hp-text'],
      ['trainer-boss-hp-fill', 'trainer-boss-hp-text']
    ]) {
      const fill = $(fillId);
      if (fill) {
        fill.style.width = `${pct}%`;
        fill.classList.toggle('low', pct <= 25);
        fill.classList.toggle('mid', pct > 25 && pct <= 55);
      }
      const textEl = $(textId);
      if (textEl) textEl.textContent = text;
    }
    const banner = $('boss-defeated-banner');
    if (banner) banner.classList.toggle('hidden', !defeated);
    setBarClass($('trainer-round'), 'victory', defeated);
    setBarClass($('round-bar'), 'victory', defeated);
  }

  function spawnDamageFloat(damage, crit) {
    const container = $('damage-floats');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `damage-float${crit ? ' crit' : ''}`;
    el.textContent = `-${formatDmg(damage)}${crit ? ' КРИТ!' : ''}`;
    el.style.left = `${35 + Math.random() * 30}%`;
    el.style.top = `${22 + Math.random() * 26}%`;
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

  // ================= Round state rendering =================
  function renderRoundBar(state) {
    lastRoundState = state || null;
    const boss = state && state.boss ? state.boss : null;
    const active = Boolean(state && state.active);
    const victory = Boolean(state && state.victory);
    const user = getUser();
    const me =
      state && user ? (state.participants || []).find((p) => p.userId === user.userId) : null;
    const share = me ? me.share : 0;

    if (active || victory || boss) {
      myStats.damage = me && Number.isFinite(Number(me.damage)) ? Number(me.damage) : myStats.damage;
      myStats.crits = me && Number.isFinite(Number(me.crits)) ? Number(me.crits) : myStats.crits;
    }

    const liveText = victory ? 'БОСС ПОВЕРЖЕН' : boss ? 'БОЙ АКТИВЕН' : 'СЕССИЯ АКТИВНА';

    // ---- Lobby bar ----
    const bar = $('round-bar');
    if (bar) {
      const show = Boolean(active || victory || boss);
      bar.classList.toggle('hidden', !show);
      bar.classList.toggle('classic', !boss);
      if (show) {
        bar.classList.toggle('victory', victory);
        const liveLabel = $('round-live-label');
        if (liveLabel) liveLabel.textContent = liveText;
        $('round-total').textContent = (Number(state.totalChars) || 0).toLocaleString('ru-RU');
        $('round-my-share').textContent = `${share}%`;
        const myDamageEl = $('round-my-damage');
        if (myDamageEl) myDamageEl.textContent = formatNum(me?.damage || 0);
        if (boss) {
          const img = $('round-boss-img');
          if (img && boss.image) img.src = boss.image;
          const name = $('round-boss-name');
          if (name) name.textContent = boss.name || 'Босс';
          const regen = $('round-boss-regen');
          if (regen) regen.textContent = `реген: ${formatNum(boss.regen || 0)}/сек`;
          applyBossHp(boss.hp, boss.maxHp, Boolean(boss.defeated || victory));
        }
      }
    }

    // ---- Trainer battle arena ----
    // The arena card is always visible (it hosts the typing tape); without a
    // boss it collapses to a single column and hides all boss-only pieces.
    const arenaCard = $('battle-arena');
    if (arenaCard) arenaCard.classList.toggle('classic', !boss);

    const arena = $('trainer-round');
    if (arena) {
      const show = Boolean(active || victory);
      arena.classList.toggle('hidden', !show);
      arena.classList.toggle('classic', !boss);
      if (show) {
        arena.classList.toggle('victory', victory);
        const live = $('trainer-boss-live');
        if (live) live.textContent = liveText;
        $('trainer-round-share').textContent = `${share}%`;
        $('trainer-round-total').textContent = (Number(state.totalChars) || 0).toLocaleString('ru-RU');
        const dmg = $('stat-damage');
        if (dmg) dmg.textContent = formatNum(me?.damage || 0);
        const crits = $('stat-crits');
        if (crits) crits.textContent = String(me?.crits || 0);
        if (boss) {
          for (const imgId of ['trainer-boss-image', 'trainer-boss-img']) {
            const img = $(imgId);
            if (img && boss.image) img.src = boss.image;
          }
          const name = $('trainer-boss-name');
          if (name) name.textContent = boss.name || 'Босс';
          const regen = $('trainer-boss-regen');
          if (regen) regen.textContent = `реген: ${formatNum(boss.regen || 0)}/сек`;
          applyBossHp(boss.hp, boss.maxHp, Boolean(boss.defeated || victory));
        }
      }
    }

    // ---- Inventory sync ----
    if (me && Array.isArray(me.items)) {
      inventory = me.items;
      renderInventory();
    } else if (!showAnySession(state)) {
      if (inventory.length) resetInventory();
      else renderInventory();
    } else {
      renderInventory();
    }
  }

  function showAnySession(state) {
    return Boolean(state && (state.active || state.victory || state.boss));
  }

  // ================= Socket wiring =================
  function init() {
    socket.on('round:state', renderRoundBar);
    socket.on('round:started', (state) => {
      resetInventory();
      myStats.damage = 0;
      myStats.crits = 0;
      renderRoundBar(state);
    });
    socket.on('tick', renderRoundBar);
    socket.on('round:finished', () => {
      resetInventory();
      myStats.damage = 0;
      myStats.crits = 0;
      renderRoundBar(null);
    });
    socket.on('boss:defeated', (state) => {
      renderRoundBar(state);
    });

    socket.on('boss:hit', (payload) => {
      if (!payload || !lastRoundState || !lastRoundState.boss) return;
      lastRoundState.boss.hp = payload.bossHp;
      lastRoundState.boss.maxHp = payload.bossMaxHp;
      lastRoundState.boss.defeated = payload.defeated;
      applyBossHp(payload.bossHp, payload.bossMaxHp, Boolean(payload.defeated));

      const user = getUser();
      if (!user || payload.userId !== user.userId) return;
      // On defeat the server already emitted boss:defeated with final totals.
      if (!payload.defeated) {
        myStats.damage = round1(myStats.damage + (Number(payload.damage) || 0));
        myStats.crits += Number(payload.crits) || 0;
        const dmg = $('stat-damage');
        if (dmg) dmg.textContent = formatNum(myStats.damage);
        const crits = $('stat-crits');
        if (crits) crits.textContent = String(myStats.crits);
        const lobbyDmg = $('round-my-damage');
        if (lobbyDmg) lobbyDmg.textContent = formatNum(myStats.damage);
      }
      if (screens.trainer.classList.contains('hidden')) return;
      spawnDamageFloat(payload.damage, payload.crit);
      triggerBossHitFx(payload.crit);
    });

    socket.on('boss:auto', (payload) => {
      if (!payload || !lastRoundState || !lastRoundState.boss) return;
      const hp = Number(payload.bossHp) || 0;
      lastRoundState.boss.hp = hp;
      lastRoundState.boss.maxHp = payload.bossMaxHp;
      applyBossHp(hp, payload.bossMaxHp, hp <= 0);
    });

    socket.on('item:drop', ({ userId, item } = {}) => {
      const user = getUser();
      if (!user || userId !== user.userId || !item) return;
      if (!inventory.some((i) => i.uid === item.uid)) {
        inventory.push(item);
        renderInventory();
      }
      showDropEffect(item);
    });

    socket.on('item:merge', ({ userId, consumed, item } = {}) => {
      const user = getUser();
      if (!user || userId !== user.userId || !item) return;
      const consumedSet = new Set(consumed || []);
      inventory = inventory.filter((i) => !consumedSet.has(i.uid));
      if (!inventory.some((i) => i.uid === item.uid)) inventory.push(item);
      renderInventory();
      showDropEffect(item, true);
    });
  }

  return { init, renderRoundBar };
}

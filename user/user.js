/* Keyboard Trainer Battle — student interface (entry point) */
import { store, api } from '../public/common.js';
import { escapeHtml, LEVEL_LABELS, LANG_LABELS } from '../public/lib/utils.mjs';
import { initLocale } from '../public/lib/i18n.mjs';
import { TOTAL_ACHIEVEMENTS, achievementMeta, sortAchievementIds } from '../public/lib/achievements.mjs';
import { createTrainer } from './trainer.js';
import { createInventoryUI, formatNum, showDropEffect, showMergeEffect } from './inventory.js';

(() => {
  const $ = (id) => document.getElementById(id);

  const screens = {
    login: $('screen-login'),
    texts: $('screen-texts'),
    trainer: $('screen-trainer'),
    result: $('screen-result')
  };

  let user = store.get('kt_user'); // { userId, alias, token }
  // Sessions saved before student tokens existed cannot use the progress API.
  if (user && !user.token) {
    store.remove('kt_user');
    user = null;
  }
  let texts = [];
  let currentText = null;
  let lastRoundState = null;

  const inventoryUI = createInventoryUI();

  // ---- Socket ----
  const socket = window.io({ auth: user && user.token ? { token: user.token } : {} });

  // Reconnects so the server picks up the current student token (or drops it).
  function connectSocket() {
    socket.disconnect();
    socket.auth = user && user.token ? { token: user.token } : {};
    socket.connect();
  }

  // ================= Screens =================
  function show(name) {
    Object.values(screens).forEach((s) => s.classList.add('hidden'));
    screens[name].classList.remove('hidden');
  }

  // ================= Auth =================
  let loginBound = false;

  function handleUnauthorized() {
    store.remove('kt_user');
    user = null;
    connectSocket();
    show('login');
    $('login-error').textContent = 'Сессия устарела — войдите заново';
  }

  async function tryLogin() {
    const alias = $('login-alias').value.trim();
    const code = $('login-code').value.trim();
    $('login-error').textContent = '';
    if (!alias || !code) {
      $('login-error').textContent = 'Введите псевдоним и код';
      return;
    }
    try {
      $('login-btn').disabled = true;
      const data = await api('/api/users/login', {
        method: 'POST',
        body: JSON.stringify({ alias, code })
      });
      user = data; // { userId, alias, token }
      store.set('kt_user', data);
      connectSocket(); // authenticate the realtime connection with the student token
      enterTexts();
    } catch (err) {
      $('login-error').textContent = err.message;
    } finally {
      $('login-btn').disabled = false;
    }
  }

  function bindLogin() {
    if (loginBound) return;
    loginBound = true;
    $('login-btn').addEventListener('click', tryLogin);
    $('login-code').addEventListener('keydown', (e) => e.key === 'Enter' && tryLogin());
    $('login-alias').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $('login-code').focus();
    });
  }

  function initLogin() {
    // Bind handlers even when a saved session skips the login screen, so that
    // logging out later still leaves a working login form.
    bindLogin();
    if (user) {
      enterTexts();
      return;
    }
    show('login');
  }

  $('logout-btn').addEventListener('click', () => {
    store.remove('kt_user');
    user = null;
    connectSocket();
    show('login');
  });

  // ================= Texts =================
  async function loadProgressSummary() {
    const el = $('progress-summary');
    if (!el) return;
    if (!user || !user.token) {
      el.classList.add('hidden');
      return;
    }
    try {
      const summary = await api('/api/results/summary', { token: user.token });
      const stats = (summary && summary.stats) || {};
      const earned = Array.isArray(summary && summary.achievements) ? summary.achievements.length : 0;
      const streak = Number(stats.streakDays) || 0;
      const totalChars = Number(stats.totalChars) || 0;
      el.textContent = `Достижения ${earned}/${TOTAL_ACHIEVEMENTS} · Серия ${streak} дн. · Всего символов ${totalChars.toLocaleString('ru-RU')}`;
      el.classList.remove('hidden');
    } catch (err) {
      el.classList.add('hidden');
      if (err && err.status === 401) handleUnauthorized();
    }
  }

  async function enterTexts() {
    show('texts');
    $('texts-alias').textContent = user.alias;
    loadProgressSummary();
    if (!texts.length) {
      try {
        texts = await api('/api/texts');
      } catch (err) {
        texts = [];
        console.error(err);
      }
    }
    const grid = $('texts-list');
    grid.innerHTML = '';
    texts.forEach((t) => {
      const card = document.createElement('div');
      card.className = 'text-card';
      card.innerHTML = `
        <div class="badges">
          <span class="badge ${t.lang}">${LANG_LABELS[t.lang] || t.lang}</span>
          <span class="badge ${t.level}">${LEVEL_LABELS[t.level] || t.level}</span>
        </div>
        <h3>${escapeHtml(t.title)}</h3>
        <p>${escapeHtml(t.content)}</p>`;
      card.addEventListener('click', () => startTrainer(t));
      grid.appendChild(card);
    });
  }

  // ================= Achievements UI (rules live on the server) =================
  function showToast(meta) {
    const box = $('ach-toasts');
    if (!box) return;
    while (box.children.length >= 4) box.firstElementChild.remove(); // cap the stack
    const el = document.createElement('div');
    el.className = 'ach-toast';
    el.innerHTML =
      '<span class="toast-icon"></span><div class="toast-body"><span class="toast-label">Достижение</span><b></b><span class="toast-desc"></span></div>';
    el.querySelector('.toast-icon').textContent = meta.icon;
    el.querySelector('b').textContent = meta.title;
    el.querySelector('.toast-desc').textContent = meta.desc;
    box.appendChild(el);
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 400); // slide-out duration
    }, 2600);
  }

  function hideResultAchievements() {
    $('result-achievements').classList.add('hidden');
    $('result-ach-list').innerHTML = '';
  }

  // Shows all achievements unlocked by the student and toasts for the new ones.
  function renderResultAchievements(list, newlyIds = []) {
    const wrap = $('result-achievements');
    const listEl = $('result-ach-list');
    listEl.innerHTML = '';
    const ids = (Array.isArray(list) ? list : []).map((item) =>
      typeof item === 'string' ? item : item && item.id
    );
    if (!ids.length) {
      wrap.classList.add('hidden');
      return;
    }
    $('result-ach-count').textContent = `${ids.length} из ${TOTAL_ACHIEVEMENTS}`;
    for (const id of sortAchievementIds(ids)) {
      const meta = achievementMeta(id);
      const chip = document.createElement('span');
      chip.className = 'ach-badge';
      chip.textContent = `${meta.icon} ${meta.title}`;
      listEl.appendChild(chip);
    }
    wrap.classList.remove('hidden');

    for (const id of newlyIds) showToast(achievementMeta(id));
  }

  function handleAttemptSaved(res) {
    if (!res) return;
    const all = Array.isArray(res.achievements) ? res.achievements : res.unlocked || [];
    const newlyIds = (Array.isArray(res.unlocked) ? res.unlocked : []).map((item) =>
      typeof item === 'string' ? item : item && item.id
    );
    renderResultAchievements(all, newlyIds);
  }

  // ================= Trainer =================
  const trainer = createTrainer({
    socket,
    api,
    getUser: () => user,
    showScreen: show,
    onExit: () => {
      currentText = null;
      enterTexts();
    },
    onAttemptStart: hideResultAchievements,
    onAttemptSaved: handleAttemptSaved,
    onUnauthorized: handleUnauthorized
  });

  function startTrainer(text) {
    currentText = text;
    trainer.start(text);
    // sync boss bar/visuals on the freshly shown trainer screen
    renderRoundBar(lastRoundState);
  }

  $('stop-btn').addEventListener('click', () => trainer.requestFinish());
  $('again-btn').addEventListener('click', () => startTrainer(currentText));
  $('to-texts-btn').addEventListener('click', () => {
    currentText = null;
    enterTexts();
  });
  $('back-btn').addEventListener('click', () => trainer.requestLeave());

  // ================= Round / Boss state =================
  function renderRoundBar(state) {
    lastRoundState = state;
    const boss = state && state.boss;
    let share = 0;
    if (state && user) {
      const me = (state.participants || []).find((p) => p.userId === user.userId);
      if (me) {
        share = me.share;
        if (Array.isArray(me.items)) inventoryUI.set(me.items);
      }
    }

    const bars = [
      { bar: 'round-bar', img: 'round-boss-img', name: 'round-boss-name', fill: 'round-boss-hp-fill', hp: 'round-boss-hp-text', share: 'round-my-share', live: null },
      { bar: 'trainer-round', img: 'trainer-boss-img', name: 'trainer-boss-name', fill: 'trainer-boss-hp-fill', hp: 'trainer-boss-hp-text', share: 'trainer-round-share', live: 'trainer-boss-live' }
    ];
    bars.forEach((b) => {
      const bar = $(b.bar);
      if (!boss) {
        bar.classList.add('hidden');
        return;
      }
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
        if (state && state.victory) {
          $(b.live).textContent = '🏆 ПОБЕЖДЁН';
          $(b.live).classList.add('victory-text');
        } else if (state && state.active) {
          $(b.live).textContent = '● БОЙ АКТИВЕН';
          $(b.live).classList.remove('victory-text');
        } else {
          $(b.live).textContent = '● СЕССИЯ';
          $(b.live).classList.remove('victory-text');
        }
      }
    });

    // trainer boss visual
    const tImg = $('trainer-boss-image');
    const visual = document.querySelector('.boss-visual');
    if (boss) {
      if (visual) visual.classList.remove('hidden');
      if (boss.image) {
        tImg.src = boss.image;
        tImg.style.visibility = 'visible';
      } else {
        tImg.removeAttribute('src');
        tImg.style.visibility = 'hidden';
      }
    } else {
      if (visual) visual.classList.add('hidden');
      tImg.removeAttribute('src');
    }
    const arena = document.querySelector('.battle-arena');
    if (arena) arena.classList.toggle('no-boss', !boss);
    const banner = $('boss-defeated-banner');
    if (state && state.victory) banner.classList.remove('hidden');
    else banner.classList.add('hidden');
  }

  // Keeps both boss HP bars in sync on immediate hit/auto-damage events
  // (the next tick will also carry the full state).
  function syncBossHp(payload) {
    if (lastRoundState && lastRoundState.boss) {
      lastRoundState.boss.hp = payload.bossHp;
      lastRoundState.boss.maxHp = payload.bossMaxHp;
      if (payload.defeated !== undefined) lastRoundState.boss.defeated = payload.defeated;
    }
    const maxHp = Number(payload.bossMaxHp) || 0;
    const hp = Math.max(0, Number(payload.bossHp) || 0);
    const pct = maxHp > 0 ? (hp / maxHp) * 100 : 0;
    ['round-boss-hp-fill', 'trainer-boss-hp-fill'].forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.style.width = `${pct}%`;
      el.classList.toggle('low', pct <= 25);
      el.classList.toggle('mid', pct > 25 && pct <= 55);
    });
    const txt = `${formatNum(hp)} / ${formatNum(maxHp)} HP`;
    const a = $('round-boss-hp-text');
    if (a) a.textContent = txt;
    const b = $('trainer-boss-hp-text');
    if (b) b.textContent = txt;
  }

  socket.on('round:state', renderRoundBar);
  socket.on('round:started', (state) => {
    inventoryUI.reset();
    renderRoundBar(state);
  });
  socket.on('tick', (state) => renderRoundBar(state));
  socket.on('round:finished', () => {
    inventoryUI.reset();
    renderRoundBar({ active: false, victory: false, boss: null, participants: [] });
  });
  socket.on('boss:defeated', (state) => renderRoundBar(state));
  socket.on('boss:hit', (payload) => syncBossHp(payload));
  socket.on('boss:auto', (payload) => {
    if (payload) syncBossHp(payload);
  });

  socket.on('item:drop', ({ userId, item }) => {
    if (!user || userId !== user.userId || !item) return;
    inventoryUI.add(item);
    showDropEffect(item);
  });

  socket.on('item:merge', ({ userId, consumed, item }) => {
    if (!user || userId !== user.userId || !item) return;
    inventoryUI.merge(consumed, item);
    showMergeEffect(item);
  });

  // admin changed the text list → refresh for students on the selection screen
  socket.on('texts:changed', () => {
    if (!screens.texts.classList.contains('hidden')) {
      texts = [];
      enterTexts();
    }
  });

  // ================= Boot =================
  initLocale();
  initLogin();
})();

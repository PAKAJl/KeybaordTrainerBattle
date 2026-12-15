/* Keyboard Trainer — student interface (entry point) */
import { store, api } from '../public/common.js';
import { escapeHtml, LEVEL_LABELS, LANG_LABELS } from '../public/lib/utils.mjs';
import { initLocale } from '../public/lib/i18n.mjs';
import { TOTAL_ACHIEVEMENTS, achievementMeta, sortAchievementIds } from '../public/lib/achievements.mjs';
import { initTheme } from '../public/lib/theme.mjs';
import {
  filterTexts,
  estimateSeconds,
  formatEstimate,
  countChars
} from '../public/lib/texts.mjs';
import { createTrainer } from './trainer.js';
import { createBattleUi } from './battle.js';
import { createAccountView } from './account.js';
import { initVersionBadge } from '../public/lib/version.mjs';

(() => {
  const $ = (id) => document.getElementById(id);

  const screens = {
    login: $('screen-login'),
    texts: $('screen-texts'),
    trainer: $('screen-trainer'),
    account: $('screen-account'),
    result: $('screen-result')
  };

  let user = store.get('kt_user'); // { userId, alias, token }
  // Sessions saved before student tokens existed cannot use the progress API.
  if (user && !user.token) {
    store.remove('kt_user');
    user = null;
  }
  let texts = [];
  let textsLoaded = false;
  let currentText = null;
  const textFilters = { search: '', lang: 'all', level: 'all' };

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

  function logout() {
    store.remove('kt_user');
    user = null;
    connectSocket();
    show('login');
  }

  $('logout-btn').addEventListener('click', logout);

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
      $('summary-ach').textContent = `${earned}/${TOTAL_ACHIEVEMENTS}`;
      $('summary-streak').textContent = streak;
      $('summary-chars').textContent = totalChars.toLocaleString('ru-RU');
      el.classList.remove('hidden');
    } catch (err) {
      el.classList.add('hidden');
      if (err && err.status === 401) handleUnauthorized();
    }
  }

  function renderAvatar() {
    const avatar = $('texts-avatar');
    if (avatar) avatar.textContent = (user.alias || '?').trim().charAt(0) || '?';
  }

  function showTextSkeletons() {
    const grid = $('texts-list');
    grid.innerHTML = '';
    for (let i = 0; i < 6; i += 1) {
      const card = document.createElement('div');
      card.className = 'text-card skeleton-card skeleton';
      grid.appendChild(card);
    }
  }

  function syncFilterChips(attr, activeValue) {
    document.querySelectorAll(`[data-filter-${attr}]`).forEach((btn) => {
      const active = btn.dataset[`filter${attr[0].toUpperCase()}${attr.slice(1)}`] === activeValue;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function renderTexts() {
    const grid = $('texts-list');
    const empty = $('texts-empty');
    const list = filterTexts(texts, textFilters);
    const count = $('texts-count');
    if (count) {
      count.textContent = texts.length
        ? `Показано ${list.length} из ${texts.length}`
        : '';
    }
    grid.innerHTML = '';
    const isEmpty = list.length === 0;
    empty.classList.toggle('hidden', !isEmpty);
    if (isEmpty) {
      const hasTexts = texts.length > 0;
      empty.querySelector('h3').textContent = hasTexts
        ? 'Ничего не нашлось'
        : 'Текстов пока нет';
      empty.querySelector('p').textContent = hasTexts
        ? 'Попробуйте изменить запрос или сбросить фильтры.'
        : 'Преподаватель скоро добавит тексты — загляните чуть позже.';
      $('texts-reset-filters').classList.toggle('hidden', !hasTexts);
      return;
    }
    list.forEach((t) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'text-card';
      const chars = countChars(t.content);
      const estimate = formatEstimate(estimateSeconds(t.content));
      card.innerHTML = `
        <div class="text-card-top">
          <div class="badges">
            <span class="badge ${t.lang}">${LANG_LABELS[t.lang] || t.lang}</span>
            <span class="badge ${t.level}">${LEVEL_LABELS[t.level] || t.level}</span>
          </div>
          <span class="text-card-meta">${chars} симв. · ${estimate}</span>
        </div>
        <h3>${escapeHtml(t.title)}</h3>
        <p>${escapeHtml(t.content)}</p>
        <span class="text-card-cta">Начать тренировку</span>`;
      card.addEventListener('click', () => startTrainer(t));
      grid.appendChild(card);
    });
  }

  function bindFilters() {
    const search = $('text-search');
    if (search) {
      search.addEventListener('input', () => {
        textFilters.search = search.value;
        renderTexts();
      });
    }
    for (const [attr, key] of [
      ['lang', 'lang'],
      ['level', 'level']
    ]) {
      document.querySelectorAll(`[data-filter-${attr}]`).forEach((btn) => {
        btn.addEventListener('click', () => {
          const value = btn.dataset[`filter${attr[0].toUpperCase()}${attr.slice(1)}`];
          textFilters[key] = value;
          syncFilterChips(attr, value);
          renderTexts();
        });
      });
    }
    const reset = $('texts-reset-filters');
    if (reset) {
      reset.addEventListener('click', () => {
        textFilters.search = '';
        textFilters.lang = 'all';
        textFilters.level = 'all';
        if (search) search.value = '';
        syncFilterChips('lang', 'all');
        syncFilterChips('level', 'all');
        renderTexts();
      });
    }
  }

  async function enterTexts() {
    show('texts');
    $('texts-alias').textContent = user.alias;
    renderAvatar();
    loadProgressSummary();
    if (!textsLoaded) {
      showTextSkeletons();
      try {
        texts = await api('/api/texts');
        textsLoaded = true;
      } catch (err) {
        texts = [];
        console.error(err);
      }
    }
    renderTexts();
  }

  // ================= Achievements UI (rules live on the server) =================
  function showToast(meta, kind = 'Достижение') {
    const box = $('ach-toasts');
    if (!box) return;
    while (box.children.length >= 4) box.firstElementChild.remove(); // cap the stack
    const el = document.createElement('div');
    el.className = 'ach-toast';
    el.innerHTML =
      '<span class="toast-icon"></span><div class="toast-body"><span class="toast-label"></span><b></b><span class="toast-desc"></span></div>';
    el.querySelector('.toast-icon').textContent = meta.icon || '✨';
    el.querySelector('.toast-label').textContent = kind;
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
    for (const quest of Array.isArray(res.newlyCompletedQuests) ? res.newlyCompletedQuests : []) {
      const buff = quest.reward && quest.reward.buff;
      showToast(
        {
          icon: quest.icon || '🧭',
          title: quest.title,
          desc: buff ? `Награда: ${buff.title} — ${buff.desc}` : 'Награда получена'
        },
        'Квест выполнен'
      );
    }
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
  }

  $('stop-btn').addEventListener('click', () => trainer.requestFinish());
  $('again-btn').addEventListener('click', () => startTrainer(currentText));
  $('to-texts-btn').addEventListener('click', () => {
    currentText = null;
    enterTexts();
  });
  $('back-btn').addEventListener('click', () => trainer.requestLeave());

  // ================= Account page =================
  const account = createAccountView({
    api,
    getUser: () => user,
    showScreen: show,
    onBack: () => enterTexts(),
    onLogout: logout,
    onUnauthorized: handleUnauthorized
  });
  account.bind();

  // ================= Round / boss battle state =================
  const battle = createBattleUi({ socket, getUser: () => user, screens });
  battle.init();

  // admin changed the text list → refresh for students on the selection screen
  socket.on('texts:changed', () => {
    if (!screens.texts.classList.contains('hidden')) {
      textsLoaded = false;
      enterTexts();
    }
  });

  // ================= Boot =================
  initTheme();
  initLocale();
  initVersionBadge();
  bindFilters();
  initLogin();
})();

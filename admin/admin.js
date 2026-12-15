/* Keyboard Trainer — admin interface (entry point) */
import { store, api, formatDate } from '../public/common.js';
import { escapeHtml, LANG_LABELS, LEVEL_LABELS } from '../public/lib/utils.mjs';
import { initLocale, t } from '../public/lib/i18n.mjs';
import { createFocusTrap, confirmDialog, alertDialog } from '../public/ui.js';
import { initTheme, applyTheme, getTheme } from '../public/lib/theme.mjs';
import { filterTexts, countChars } from '../public/lib/texts.mjs';
import { createParticipantsTable } from './participantsTable.js';
import { initVersionBadge } from '../public/lib/version.mjs';

(() => {
  const $ = (id) => document.getElementById(id);

  const screens = {
    login: $('screen-login'),
    dashboard: $('screen-dashboard'),
    archive: $('screen-archive'),
    texts: $('screen-texts'),
    settings: $('screen-settings')
  };
  const adminShell = $('admin-shell');
  const navItems = {
    dashboard: $('nav-dashboard'),
    archive: $('nav-archive'),
    texts: $('nav-texts'),
    settings: $('nav-settings')
  };

  let roundActive = false;
  let roundVictory = false;
  let roundStartedAt = null;
  let lastTotal = 0;
  let lastTotalDamage = 0;
  let lastBoss = null;
  let bossesCache = [];
  const MAX_POPUPS = 6;
  const POPUP_LIFETIME_MS = 2400;

  function show(name) {
    Object.values(screens).forEach((s) => s.classList.add('hidden'));
    screens[name].classList.remove('hidden');
    const loggedIn = name !== 'login';
    adminShell.classList.toggle('hidden', !loggedIn);
    for (const [key, el] of Object.entries(navItems)) {
      if (!el) continue;
      const active = key === name;
      el.classList.toggle('active', active);
      if (active) el.setAttribute('aria-current', 'page');
      else el.removeAttribute('aria-current');
    }
  }

  // ================= Auth =================
  async function tryLogin() {
    const password = $('admin-password').value;
    $('admin-login-error').textContent = '';
    try {
      $('admin-login-btn').disabled = true;
      const data = await api('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ password })
      });
      store.set('kt_admin_token', data.token);
      enterDashboard();
    } catch (err) {
      $('admin-login-error').textContent = err.message;
    } finally {
      $('admin-login-btn').disabled = false;
    }
  }

  $('admin-login-btn').addEventListener('click', tryLogin);
  $('admin-password').addEventListener('keydown', (e) => e.key === 'Enter' && tryLogin());

  $('admin-logout-btn').addEventListener('click', () => {
    store.remove('kt_admin_token');
    show('login');
  });

  // ================= Navigation =================
  $('nav-dashboard').addEventListener('click', enterDashboard);
  $('nav-archive').addEventListener('click', enterArchive);
  $('nav-texts').addEventListener('click', enterTexts);
  $('nav-settings').addEventListener('click', enterSettings);

  // ================= Settings =================
  // The dashboard can be projected to students, so individual statistics are
  // hidden by default: only the total counter and aggregate cards are shown.
  const INDIVIDUAL_KEY = 'kt_show_individual';
  const participantsTable = createParticipantsTable({
    tbody: $('participants-body'),
    table: $('participants-table')
  });

  function showIndividual() {
    return store.get(INDIVIDUAL_KEY, false) === true;
  }

  const quickToggle = $('show-individual-quick');

  function syncThemeChips() {
    const theme = getTheme();
    document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      const active = btn.dataset.themeChoice === theme;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function enterSettings() {
    $('show-individual').checked = showIndividual();
    syncThemeChips();
    show('settings');
  }

  function applyIndividualVisibility() {
    const visible = showIndividual();
    $('show-individual').checked = visible;
    if (quickToggle) quickToggle.checked = visible;
    $('participants-card').classList.toggle('hidden', !visible);
    if (!visible) {
      // No individual statistics on the student-facing screen: hide the table,
      // its rows and any floating pseudonym popups.
      participantsTable.clear();
      $('popup-layer').replaceChildren();
    }
  }

  function onIndividualToggle(checked) {
    store.set(INDIVIDUAL_KEY, checked);
    applyIndividualVisibility();
  }

  $('show-individual').addEventListener('change', (e) => {
    onIndividualToggle(e.target.checked);
  });

  if (quickToggle) {
    quickToggle.addEventListener('change', (e) => {
      onIndividualToggle(e.target.checked);
    });
  }

  // Theme choice chips in Settings + keep them in sync with header toggles.
  document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyTheme(btn.dataset.themeChoice);
      syncThemeChips();
    });
  });
  document.querySelectorAll('.js-theme-toggle').forEach((btn) => {
    btn.addEventListener('click', () => setTimeout(syncThemeChips, 0));
  });

  // ================= Boss setup =================
  function prettifyBossName(file) {
    return String(file || '')
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  function updateBossPreview(file) {
    const img = $('boss-preview');
    const empty = $('boss-preview-empty');
    if (!img) return;
    if (file) {
      img.src = `/public/bosses/${encodeURIComponent(file)}`;
      img.classList.remove('hidden');
      if (empty) empty.classList.add('hidden');
    } else {
      img.removeAttribute('src');
      img.classList.add('hidden');
      if (empty) empty.classList.remove('hidden');
    }
  }

  async function loadBosses() {
    const select = $('boss-image');
    if (!select) return;
    try {
      const bosses = await api('/api/rounds/bosses');
      bossesCache = Array.isArray(bosses) ? bosses : [];
      if (!bossesCache.length) {
        select.innerHTML = '<option value="">Нет картинок в public/bosses/</option>';
        updateBossPreview('');
        return;
      }
      select.innerHTML = bossesCache
        .map(
          (b) =>
            `<option value="${escapeHtml(b.file)}">${escapeHtml(prettifyBossName(b.file))}</option>`
        )
        .join('');
      const last = store.get('kt_last_boss', {}) || {};
      if (last.image && bossesCache.some((b) => b.file === last.image)) select.value = last.image;
      if (last.name) $('boss-name').value = last.name;
      if (last.maxHp) $('boss-hp').value = last.maxHp;
      if (last.regen !== undefined) $('boss-regen').value = last.regen;
      if (!select.value) select.value = bossesCache[0].file;
      updateBossPreview(select.value);
      if (!$('boss-name').value.trim() && select.value) {
        $('boss-name').value = prettifyBossName(select.value);
      }
    } catch (err) {
      if (err && err.status === 401) return; // handled by refreshStats
      select.innerHTML = '<option value="">Не удалось загрузить</option>';
      updateBossPreview('');
    }
  }

  $('boss-image')?.addEventListener('change', (e) => {
    updateBossPreview(e.target.value);
    const nameInput = $('boss-name');
    if (nameInput && !nameInput.value.trim()) nameInput.value = prettifyBossName(e.target.value);
  });

  $('refresh-bosses-btn')?.addEventListener('click', loadBosses);

  // ================= Dashboard =================
  async function enterDashboard() {
    show('dashboard');
    applyIndividualVisibility();
    refreshStats();
    loadBosses();
    // pick up current round state
    try {
      const state = await api('/api/rounds/current');
      renderRound(state);
    } catch {
      /* ignore */
    }
  }

  async function refreshStats() {
    try {
      const s = await api('/api/admin/stats');
      $('stat-students').textContent = s.students;
      $('stat-rounds').textContent = s.rounds;
      $('stat-chars').textContent = s.totalChars.toLocaleString('ru-RU');
      $('stat-cpm').textContent = s.avgCpm;
      $('stat-accuracy').textContent = `${s.avgAccuracy}%`;
    } catch (err) {
      if (err.status === 401) {
        store.remove('kt_admin_token');
        show('login');
      }
    }
  }

  // ================= Round control =================
  function formatElapsed(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const mm = h ? String(m).padStart(2, '0') : String(m);
    return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
  }

  function renderTimer() {
    const timer = $('round-timer');
    const value = $('round-timer-value');
    if (!timer || !value) return;
    const showTimer = roundActive && Number.isFinite(roundStartedAt);
    timer.classList.toggle('hidden', !showTimer);
    if (showTimer) value.textContent = formatElapsed(Date.now() - roundStartedAt);
  }

  setInterval(renderTimer, 1000);

  function formatNum(n) {
    const num = Number(n) || 0;
    if (Math.abs(num - Math.round(num)) < 0.05) return Math.round(num).toLocaleString('ru-RU');
    return num.toLocaleString('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }

  function updateBossDisplay(boss) {
    const img = $('boss-image-display');
    const nameEl = $('boss-name-display');
    const fill = $('boss-hp-fill');
    const hpText = $('boss-hp-text');
    const regenText = $('boss-regen-text');
    if (boss) {
      if (nameEl) nameEl.textContent = boss.name || 'Босс';
      if (img) {
        if (boss.image) {
          img.src = boss.image;
          img.classList.remove('hidden');
        } else {
          img.classList.add('hidden');
        }
      }
      const maxHp = Number(boss.maxHp) || 0;
      const hp = Math.max(0, Number(boss.hp) || 0);
      const pct = maxHp > 0 ? (hp / maxHp) * 100 : 0;
      if (fill) {
        fill.style.width = `${pct}%`;
        fill.classList.toggle('low', pct <= 25);
        fill.classList.toggle('mid', pct > 25 && pct <= 55);
      }
      if (hpText) hpText.textContent = `${formatNum(hp)} / ${formatNum(maxHp)} HP`;
      if (regenText) regenText.textContent = `реген: ${formatNum(boss.regen || 0)}/сек`;
    } else {
      if (nameEl) nameEl.textContent = '—';
      if (img) {
        img.classList.add('hidden');
        img.removeAttribute('src');
      }
      if (fill) fill.style.width = '0%';
      if (hpText) hpText.textContent = '0 / 0 HP';
      if (regenText) regenText.textContent = 'реген: 0/сек';
    }
  }

  function renderRound(state) {
    roundActive = Boolean(state && state.active);
    roundVictory = Boolean(state && state.victory);
    const boss = (state && state.boss) || null;
    lastBoss = boss;
    roundStartedAt = roundActive && state.startedAt ? new Date(state.startedAt).getTime() : null;
    const open = roundActive || roundVictory;
    $('start-round-btn').disabled = open;
    $('finish-round-btn').disabled = !open;
    const setupCard = $('boss-setup-card');
    if (setupCard) setupCard.classList.toggle('hidden', open);
    const bossCard = $('total-damage')?.closest('.counter-card');
    if (bossCard) bossCard.classList.toggle('is-idle', !open);
    const statusEl = $('round-status');
    if (statusEl) statusEl.classList.toggle('is-live', roundActive);
    const statusText = $('round-status-text');
    let label = 'Сессия не запущена';
    if (roundVictory) label = 'Босс повержён! Завершите сессию для сохранения.';
    else if (roundActive) {
      label = boss
        ? `Бой идёт с ${formatDate(state.startedAt)}`
        : `Сессия идёт с ${formatDate(state.startedAt)}`;
    }
    if (statusText) statusText.textContent = label;
    updateBossDisplay(boss);
    const bossStatus = $('boss-status');
    if (bossStatus) {
      const win = roundVictory || Boolean(boss && boss.defeated);
      bossStatus.classList.toggle('victory', win);
      if (win) bossStatus.textContent = '🏆 ПОБЕЖДЁН';
      else if (roundActive) bossStatus.textContent = boss ? '⚔️ В бою' : '● Сессия идёт';
      else bossStatus.textContent = 'Ожидание';
    }
    renderTimer();
    renderTotalDamage(state ? state.totalDamage : 0);
    renderTotal(state ? state.totalChars : 0);
    renderParticipants(state ? state.participants : []);
  }

  function renderTotalDamage(total) {
    const el = $('total-damage');
    if (!el) return;
    const val = Number(total) || 0;
    el.textContent = formatNum(val);
    if (val > lastTotalDamage) {
      el.classList.add('bump');
      setTimeout(() => el.classList.remove('bump'), 120);
    }
    lastTotalDamage = val;
  }

  function renderTotal(total) {
    const el = $('total-chars');
    el.textContent = Number(total).toLocaleString('ru-RU');
    if (total > lastTotal) {
      el.classList.add('bump');
      setTimeout(() => el.classList.remove('bump'), 120);
    }
    lastTotal = total;
  }

  function renderParticipants(list) {
    const countEl = $('participants-count');
    if (!showIndividual()) {
      participantsTable.clear();
      if (countEl) countEl.textContent = '';
      return;
    }
    participantsTable.render(list);
    if (countEl) {
      const n = Array.isArray(list) ? list.length : 0;
      countEl.textContent = n ? `Участников: ${n}` : '';
    }
  }

  $('start-round-btn').addEventListener('click', async () => {
    const errEl = $('start-error');
    if (errEl) errEl.textContent = '';
    const boss = {
      name: $('boss-name').value.trim(),
      image: $('boss-image').value,
      maxHp: Number($('boss-hp').value),
      regen: $('boss-regen').value === '' ? 0 : Number($('boss-regen').value)
    };
    if (!boss.name) {
      if (errEl) errEl.textContent = 'Введите имя босса';
      return;
    }
    if (!boss.image) {
      if (errEl) errEl.textContent = 'Выберите картинку босса';
      return;
    }
    if (!Number.isFinite(boss.maxHp) || boss.maxHp <= 0) {
      if (errEl) errEl.textContent = 'HP должно быть больше 0';
      return;
    }
    if (!Number.isFinite(boss.regen) || boss.regen < 0) {
      if (errEl) errEl.textContent = 'Регенерация не может быть отрицательной';
      return;
    }
    try {
      $('start-round-btn').disabled = true;
      store.set('kt_last_boss', boss);
      const state = await api('/api/rounds/start', {
        method: 'POST',
        body: JSON.stringify({ boss })
      });
      lastTotal = 0;
      lastTotalDamage = 0;
      renderRound(state);
      refreshStats();
    } catch (err) {
      if (errEl) errEl.textContent = err.message;
      else await alertDialog({ message: err.message });
    } finally {
      $('start-round-btn').disabled = roundActive || roundVictory;
    }
  });

  // ---- Finish modal (session label) ----
  let finishTrap = null;

  function closeFinishModal() {
    $('finish-modal').classList.add('hidden');
    if (finishTrap) {
      finishTrap.release();
      finishTrap = null;
    }
  }

  $('finish-round-btn').addEventListener('click', () => {
    $('finish-label').value = '';
    $('finish-error').textContent = '';
    $('finish-modal').classList.remove('hidden');
    finishTrap = createFocusTrap($('finish-modal').querySelector('.modal-card'), {
      onEscape: closeFinishModal,
      initialFocus: $('finish-label')
    });
  });

  $('finish-cancel-btn').addEventListener('click', closeFinishModal);

  $('finish-confirm-btn').addEventListener('click', async () => {
    const label = $('finish-label').value.trim();
    if (!label) {
      $('finish-error').textContent = 'Введите подпись сессии';
      return;
    }
    try {
      await api('/api/rounds/finish', {
        method: 'POST',
        body: JSON.stringify({ label })
      });
      closeFinishModal();
      renderRound({ active: false, victory: false, totalChars: lastTotal, totalDamage: 0, participants: [], boss: null });
      refreshStats();
      loadBosses();
    } catch (err) {
      $('finish-error').textContent = err.message;
    }
  });
  $('finish-label').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('finish-confirm-btn').click();
  });

  // ================= Archive =================
  let archiveCache = [];

  function renderArchive() {
    const body = $('archive-body');
    const query = ($('archive-search')?.value || '').trim().toLowerCase();
    const countEl = $('archive-count');
    const filtered = archiveCache.filter(
      (r) => !query || String(r.label || '').toLowerCase().includes(query)
    );
    if (countEl) {
      countEl.textContent = archiveCache.length
        ? `Показано ${filtered.length} из ${archiveCache.length}`
        : '';
    }
    if (!archiveCache.length) {
      body.innerHTML =
        '<tr><td colspan="7" class="muted">Архив пуст — завершите первую сессию.</td></tr>';
      return;
    }
    if (!filtered.length) {
      body.innerHTML =
        '<tr><td colspan="7" class="muted">Сессий с такой подписью не найдено.</td></tr>';
      return;
    }
    body.innerHTML = filtered
      .map((r) => {
        const cpm = r.avgCpm ?? (r.avgWpm ? r.avgWpm * 5 : 0);
        const boss = r.boss && r.boss.name ? r.boss : null;
        const bossCell = boss
          ? `<span class="archive-boss"><b>${escapeHtml(boss.name)}</b><span class="${boss.defeated ? 'win' : 'lose'}">${boss.defeated ? '🏆 Победа' : 'Не побеждён'}</span></span>`
          : '<span class="muted">—</span>';
        return `
        <tr>
          <td><span class="archive-label">${escapeHtml(r.label)}</span></td>
          <td><span class="archive-date">${formatDate(r.finishedAt)}</span></td>
          <td>${bossCell}</td>
          <td><b>${(r.totalChars || 0).toLocaleString('ru-RU')}</b></td>
          <td>${r.participantsCount || 0}</td>
          <td><span class="archive-cpm">${cpm}</span></td>
          <td><span class="archive-acc">${r.avgAccuracy || 0}%</span></td>
        </tr>`;
      })
      .join('');
  }

  $('archive-search')?.addEventListener('input', renderArchive);

  async function enterArchive() {
    show('archive');
    const body = $('archive-body');
    body.innerHTML = '<tr><td colspan="7" class="muted">Загрузка…</td></tr>';
    try {
      archiveCache = (await api('/api/rounds/archive')) || [];
      renderArchive();
    } catch (err) {
      body.innerHTML = `<tr><td colspan="7" class="error">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  // ================= Texts management =================
  let textsCache = [];
  const adminTextFilters = { search: '', lang: 'all', level: 'all' };

  function syncAdminChips(attr, value) {
    document.querySelectorAll(`[data-texts-${attr}]`).forEach((btn) => {
      const active = btn.dataset[`texts${attr[0].toUpperCase()}${attr.slice(1)}`] === value;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  const textsSearch = $('texts-filter-search');
  textsSearch?.addEventListener('input', () => {
    adminTextFilters.search = textsSearch.value;
    renderTexts();
  });

  for (const [attr, key] of [
    ['lang', 'lang'],
    ['level', 'level']
  ]) {
    document.querySelectorAll(`[data-texts-${attr}]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const value = btn.dataset[`texts${attr[0].toUpperCase()}${attr.slice(1)}`];
        adminTextFilters[key] = value;
        syncAdminChips(attr, value);
        renderTexts();
      });
    });
  }

  async function enterTexts() {
    show('texts');
    await loadTexts();
  }

  async function loadTexts() {
    const body = $('texts-body');
    body.innerHTML = '<tr><td colspan="5" class="muted">Загрузка…</td></tr>';
    try {
      textsCache = await api('/api/admin/texts');
      renderTexts();
    } catch (err) {
      if (err.status === 401) {
        store.remove('kt_admin_token');
        show('login');
        return;
      }
      body.innerHTML = `<tr><td colspan="5" class="error">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  function renderTexts() {
    const body = $('texts-body');
    const countEl = $('texts-count-admin');
    if (!textsCache.length) {
      body.innerHTML = '<tr><td colspan="5" class="muted">Текстов пока нет — добавьте первый.</td></tr>';
      if (countEl) countEl.textContent = '';
      return;
    }
    const list = filterTexts(textsCache, adminTextFilters);
    if (countEl) countEl.textContent = `Показано ${list.length} из ${textsCache.length}`;
    if (!list.length) {
      body.innerHTML =
        '<tr><td colspan="5" class="muted">Ничего не найдено — измените запрос или фильтры.</td></tr>';
      return;
    }
    body.innerHTML = list
      .map(
        (t) => `
      <tr>
        <td><b>${escapeHtml(t.title)}</b></td>
        <td><span class="badge ${t.lang}">${LANG_LABELS[t.lang] || t.lang}</span></td>
        <td><span class="badge ${t.level}">${LEVEL_LABELS[t.level] || t.level}</span></td>
        <td><div class="text-preview">${escapeHtml(t.content)}</div></td>
        <td>
          <div class="row-actions">
            <button class="btn secondary small" data-edit="${t._id}">Изменить</button>
            <button class="btn danger small" data-delete="${t._id}">Удалить</button>
          </div>
        </td>
      </tr>`
      )
      .join('');
  }

  $('texts-body').addEventListener('click', async (e) => {
    const editId = e.target.getAttribute('data-edit');
    const deleteId = e.target.getAttribute('data-delete');
    if (editId) {
      const tItem = textsCache.find((x) => x._id === editId);
      if (tItem) openTextModal(tItem);
    } else if (deleteId) {
      const tItem = textsCache.find((x) => x._id === deleteId);
      if (!tItem) return;
      const ok = await confirmDialog({
        title: t('admin.deleteText.title'),
        message: t('admin.deleteText.message', { title: tItem.title }),
        confirmText: t('admin.deleteText.confirm'),
        cancelText: t('common.cancel'),
        danger: true
      });
      if (!ok) return;
      try {
        await api(`/api/admin/texts/${deleteId}`, { method: 'DELETE' });
        await loadTexts();
      } catch (err) {
        await alertDialog({ message: err.message });
      }
    }
  });

  // ---- Text edit modal ----
  let textTrap = null;

  function closeTextModal() {
    $('text-modal').classList.add('hidden');
    if (textTrap) {
      textTrap.release();
      textTrap = null;
    }
  }

  function updateContentCount() {
    const counter = $('text-content-count');
    if (counter) counter.textContent = countChars($('text-content').value).toLocaleString('ru-RU');
  }

  $('text-content').addEventListener('input', updateContentCount);

  function openTextModal(text) {
    $('text-error').textContent = '';
    $('text-modal-title').textContent = text ? 'Редактировать текст' : 'Новый текст';
    $('text-id').value = text ? text._id : '';
    $('text-title').value = text ? text.title : '';
    $('text-lang').value = text ? text.lang : 'ru';
    $('text-level').value = text ? text.level : 'easy';
    $('text-content').value = text ? text.content : '';
    updateContentCount();
    $('text-modal').classList.remove('hidden');
    textTrap = createFocusTrap($('text-modal').querySelector('.modal-card'), {
      onEscape: closeTextModal,
      initialFocus: $('text-title')
    });
  }

  $('texts-new-btn').addEventListener('click', () => openTextModal(null));
  $('text-cancel-btn').addEventListener('click', closeTextModal);

  $('text-save-btn').addEventListener('click', async () => {
    const id = $('text-id').value;
    const payload = {
      title: $('text-title').value.trim(),
      content: $('text-content').value.trim(),
      lang: $('text-lang').value,
      level: $('text-level').value
    };
    if (!payload.title || !payload.content) {
      $('text-error').textContent = 'Заполните заголовок и текст';
      return;
    }
    try {
      $('text-save-btn').disabled = true;
      if (id) {
        await api(`/api/admin/texts/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      } else {
        await api('/api/admin/texts', { method: 'POST', body: JSON.stringify(payload) });
      }
      closeTextModal();
      await loadTexts();
    } catch (err) {
      $('text-error').textContent = err.message;
    } finally {
      $('text-save-btn').disabled = false;
    }
  });

  $('text-content').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) $('text-save-btn').click();
  });

  // ================= Realtime =================
  const socket = window.io();

  socket.on('texts:changed', () => {
    if (!screens.texts.classList.contains('hidden')) loadTexts();
  });

  function spawnPopup(text, crit = false) {
    const layer = $('popup-layer');
    if (!layer) return;
    while (layer.children.length >= MAX_POPUPS) {
      layer.removeChild(layer.firstChild);
    }
    const el = document.createElement('div');
    el.className = `popup${crit ? ' damage-popup crit' : ''}`;
    el.textContent = text;
    const rect = layer.getBoundingClientRect();
    const x = 10 + Math.random() * Math.max(rect.width - 240, 50);
    const y = 20 + Math.random() * Math.max(rect.height - 120, 50);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    layer.appendChild(el);
    setTimeout(() => el.remove(), POPUP_LIFETIME_MS);
  }

  function triggerAdminHitFx(crit) {
    const img = $('boss-image-display');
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

  function updateBossHpFromPayload(hp, maxHp, defeated) {
    if (!lastBoss) return;
    lastBoss = {
      ...lastBoss,
      hp,
      maxHp,
      defeated: Boolean(defeated || lastBoss.defeated)
    };
    updateBossDisplay(lastBoss);
    if (lastBoss.defeated) {
      const bossStatus = $('boss-status');
      if (bossStatus) {
        bossStatus.textContent = '🏆 ПОБЕЖДЁН';
        bossStatus.classList.add('victory');
      }
    }
  }

  socket.on('tick', (state) => renderRound(state));
  socket.on('round:started', (state) => {
    lastTotal = 0;
    lastTotalDamage = 0;
    if (state && Array.isArray(state.participants)) {
      renderRound(state);
    } else {
      renderRound({
        active: true,
        totalChars: 0,
        totalDamage: 0,
        participants: [],
        startedAt: state && state.startedAt
      });
    }
  });
  socket.on('round:finished', () => {
    renderRound({
      active: false,
      victory: false,
      totalChars: lastTotal,
      totalDamage: 0,
      participants: [],
      boss: null
    });
    refreshStats();
    loadBosses();
  });
  socket.on('round:state', (state) => renderRound(state));
  socket.on('boss:defeated', (state) => {
    renderRound(state);
    refreshStats();
  });

  socket.on('boss:hit', (payload) => {
    if (!payload) return;
    if (screens.dashboard.classList.contains('hidden')) return;
    triggerAdminHitFx(Boolean(payload.crit));
    updateBossHpFromPayload(payload.bossHp, payload.bossMaxHp, payload.defeated);
    if (!showIndividual()) return; // never leak names/contributions to a projected screen
    const dmg = formatNum(payload.damage || 0);
    spawnPopup(
      payload.crit ? `${payload.alias} −${dmg} КРИТ!` : `${payload.alias} −${dmg}`,
      Boolean(payload.crit)
    );
  });

  socket.on('boss:auto', (payload) => {
    if (!payload) return;
    updateBossHpFromPayload(payload.bossHp, payload.bossMaxHp, Number(payload.bossHp) <= 0);
  });

  // Kahoot-style floating pseudonyms for classic sessions without a boss
  // (only when individual statistics are enabled)
  socket.on('popup', ({ alias, chars } = {}) => {
    if (screens.dashboard.classList.contains('hidden')) return;
    if (!showIndividual()) return;
    spawnPopup(`${alias} +${chars}`);
  });

  // ================= Boot =================
  initTheme();
  initLocale();
  initVersionBadge();
  syncThemeChips();
  if (store.get('kt_admin_token')) {
    enterDashboard();
  } else {
    show('login');
  }
})();

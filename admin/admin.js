/* Keyboard Trainer Battle — admin interface */
(() => {
  const $ = (id) => document.getElementById(id);

  const screens = {
    login: $('screen-login'),
    dashboard: $('screen-dashboard'),
    archive: $('screen-archive'),
    texts: $('screen-texts'),
    settings: $('screen-settings')
  };

  let roundActive = false;
  let roundVictory = false;
  let lastTotalDamage = 0;
  const MAX_POPUPS = 8;
  const POPUP_LIFETIME_MS = 1800;

  function show(name) {
    Object.values(screens).forEach((s) => s.classList.add('hidden'));
    screens[name].classList.remove('hidden');
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c]);
  }

  // ================= Auth =================
  async function tryLogin() {
    const password = $('admin-password').value;
    $('admin-login-error').textContent = '';
    try {
      $('admin-login-btn').disabled = true;
      const data = await KT.api('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ password })
      });
      KT.store.set('kt_admin_token', data.token);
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
    KT.store.remove('kt_admin_token');
    show('login');
  });

  // ================= Navigation =================
  $('nav-dashboard').addEventListener('click', enterDashboard);
  $('nav-archive').addEventListener('click', enterArchive);
  $('nav-texts').addEventListener('click', enterTexts);
  $('nav-settings').addEventListener('click', enterSettings);
  $('archive-back-btn').addEventListener('click', enterDashboard);
  $('archive-texts-btn').addEventListener('click', enterTexts);
  $('texts-back-btn').addEventListener('click', enterDashboard);
  $('texts-archive-btn').addEventListener('click', enterArchive);
  $('settings-back-btn').addEventListener('click', enterDashboard);

  // ================= Settings =================
  const INDIVIDUAL_KEY = 'kt_show_individual';
  function showIndividual() { return KT.store.get(INDIVIDUAL_KEY, true) !== false; }
  function enterSettings() { $('show-individual').checked = showIndividual(); show('settings'); }
  function applyIndividualVisibility() {
    $('show-individual').checked = showIndividual();
    $('participants-card').classList.toggle('hidden', !showIndividual());
    if (!showIndividual()) $('participants-body').innerHTML = '';
  }
  $('show-individual').addEventListener('change', (e) => {
    KT.store.set(INDIVIDUAL_KEY, e.target.checked);
    applyIndividualVisibility();
  });

  // ================= Boss setup =================
  async function loadBosses() {
    const select = $('boss-image');
    select.innerHTML = '<option value="">Загрузка...</option>';
    try {
      const bosses = await KT.api('/api/rounds/bosses');
      if (!bosses.length) {
        select.innerHTML = '<option value="">Нет картинок в public/bosses/</option>';
        updateBossPreview('');
        return;
      }
      select.innerHTML = bosses.map((b) => `<option value="${escapeHtml(b.file)}">${escapeHtml(b.file)}</option>`).join('');
      // restore last selection
      const last = KT.store.get('kt_last_boss', {});
      if (last.image && bosses.some((b) => b.file === last.image)) select.value = last.image;
      if (last.name) $('boss-name').value = last.name;
      if (last.maxHp) $('boss-hp').value = last.maxHp;
      if (last.regen !== undefined) $('boss-regen').value = last.regen;
      if (!select.value) select.value = bosses[0].file;
      updateBossPreview(select.value);
      // default name from filename if empty
      if (!$('boss-name').value.trim() && select.value) {
        $('boss-name').value = prettifyBossName(select.value);
      }
    } catch (err) {
      select.innerHTML = `<option value="">Ошибка загрузки</option>`;
      console.error(err);
    }
  }

  function prettifyBossName(file) {
    return String(file || '').replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
  }

  function updateBossPreview(file) {
    const img = $('boss-preview');
    const empty = $('boss-preview-empty');
    if (!file) {
      img.classList.add('hidden');
      img.removeAttribute('src');
      empty.classList.remove('hidden');
      return;
    }
    img.src = `/public/bosses/${encodeURIComponent(file)}`;
    img.classList.remove('hidden');
    empty.classList.add('hidden');
  }

  $('boss-image').addEventListener('change', (e) => {
    updateBossPreview(e.target.value);
    if (!$('boss-name').value.trim()) $('boss-name').value = prettifyBossName(e.target.value);
  });
  $('refresh-bosses-btn').addEventListener('click', loadBosses);

  // ================= Dashboard =================
  async function enterDashboard() {
    show('dashboard');
    applyIndividualVisibility();
    refreshStats();
    await loadBosses();
    try {
      const state = await KT.api('/api/rounds/current');
      renderRound(state);
    } catch { /* ignore */ }
  }

  async function refreshStats() {
    try {
      const s = await KT.api('/api/admin/stats');
      $('stat-students').textContent = s.students;
      $('stat-rounds').textContent = s.rounds;
      $('stat-chars').textContent = (s.totalChars || 0).toLocaleString('ru-RU');
      $('stat-cpm').textContent = s.avgCpm;
      $('stat-accuracy').textContent = `${s.avgAccuracy}%`;
    } catch (err) {
      if (err.status === 401) { KT.store.remove('kt_admin_token'); show('login'); }
    }
  }

  // ================= Round / Boss rendering =================
  function renderRound(state) {
    roundActive = Boolean(state && state.active);
    roundVictory = Boolean(state && state.victory);
    const boss = state && state.boss;

    $('finish-round-btn').disabled = !(roundActive || roundVictory);
    $('start-round-btn').disabled = roundActive;
    $('boss-setup-card').classList.toggle('hidden', roundActive || roundVictory);

    if (boss) {
      $('boss-name-display').textContent = boss.name || 'Босс';
      $('boss-image-display').src = boss.image || '';
      $('boss-image-display').classList.toggle('hidden', !boss.image);
      const maxHp = Number(boss.maxHp) || 0;
      const hp = Math.max(0, Number(boss.hp) || 0);
      const pct = maxHp > 0 ? (hp / maxHp) * 100 : 0;
      $('boss-hp-fill').style.width = `${pct}%`;
      $('boss-hp-fill').classList.toggle('low', pct <= 25);
      $('boss-hp-fill').classList.toggle('mid', pct > 25 && pct <= 55);
      $('boss-hp-text').textContent = `${formatNum(hp)} / ${formatNum(maxHp)} HP`;
      $('boss-regen-text').textContent = `реген: ${formatNum(boss.regen || 0)}/сек`;
    } else {
      $('boss-name-display').textContent = '—';
      $('boss-image-display').removeAttribute('src');
      $('boss-hp-fill').style.width = '0%';
      $('boss-hp-text').textContent = '0 / 0 HP';
      $('boss-regen-text').textContent = 'реген: 0/сек';
    }

    const statusEl = $('round-status');
    const bossStatusEl = $('boss-status');
    if (roundVictory) {
      statusEl.textContent = 'Босс повержен! Завершите сессию для сохранения.';
      bossStatusEl.textContent = '🏆 ПОБЕЖДЁН';
      bossStatusEl.classList.add('victory');
    } else if (roundActive) {
      statusEl.textContent = `Бой идёт с ${KT.formatDate(state.startedAt)}`;
      bossStatusEl.textContent = '⚔️ В бою';
      bossStatusEl.classList.remove('victory');
    } else {
      statusEl.textContent = 'Сессия не запущена';
      bossStatusEl.textContent = 'Ожидание';
      bossStatusEl.classList.remove('victory');
    }

    renderTotalDamage(state ? state.totalDamage : 0);
    $('total-chars').textContent = formatNum(state ? state.totalChars : 0);
    renderParticipants(state ? state.participants : []);
  }

  function formatNum(n) {
    const num = Number(n) || 0;
    if (Math.abs(num - Math.round(num)) < 0.05) return Math.round(num).toLocaleString('ru-RU');
    return num.toLocaleString('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }

  function renderTotalDamage(total) {
    const el = $('total-damage');
    const val = Number(total) || 0;
    el.textContent = formatNum(val);
    if (val > lastTotalDamage) {
      el.classList.add('bump');
      setTimeout(() => el.classList.remove('bump'), 120);
    }
    lastTotalDamage = val;
  }

  function renderParticipants(list) {
    const body = $('participants-body');
    if (!showIndividual()) { body.innerHTML = ''; return; }
    if (!list || !list.length) {
      body.innerHTML = '<tr><td colspan="7" class="muted">Пока никто не печатает…</td></tr>';
      return;
    }
    body.innerHTML = list.map((p, i) => `
      <tr>
        <td>${i + 1}</td>
        <td><b>${escapeHtml(p.alias)}</b></td>
        <td>${formatNum(p.damage || 0)}</td>
        <td><span class="share-bar" style="width:${Math.max(p.share || 0, 1) * 2}px"></span> ${p.share || 0}%</td>
        <td>${p.cpm || 0}</td>
        <td>${p.accuracy || 0}%</td>
        <td>${p.crits || 0}</td>
      </tr>`).join('');
  }

  // ================= Start / Finish =================
  $('start-round-btn').addEventListener('click', async () => {
    $('start-error').textContent = '';
    const boss = {
      name: $('boss-name').value.trim(),
      image: $('boss-image').value,
      maxHp: Number($('boss-hp').value),
      regen: Number($('boss-regen').value)
    };
    if (!boss.name) { $('start-error').textContent = 'Введите имя босса'; return; }
    if (!boss.image) { $('start-error').textContent = 'Выберите картинку босса'; return; }
    if (!Number.isFinite(boss.maxHp) || boss.maxHp <= 0) { $('start-error').textContent = 'HP должно быть больше 0'; return; }
    if (!Number.isFinite(boss.regen) || boss.regen < 0) { $('start-error').textContent = 'Регенерация не может быть отрицательной'; return; }
    try {
      $('start-round-btn').disabled = true;
      KT.store.set('kt_last_boss', boss);
      const state = await KT.api('/api/rounds/start', { method: 'POST', body: JSON.stringify({ boss }) });
      lastTotalDamage = 0;
      renderRound(state);
      refreshStats();
    } catch (err) {
      $('start-error').textContent = err.message;
    } finally {
      $('start-round-btn').disabled = roundActive;
    }
  });

  $('finish-round-btn').addEventListener('click', () => {
    $('finish-label').value = '';
    $('finish-error').textContent = '';
    $('finish-modal').classList.remove('hidden');
    $('finish-label').focus();
  });
  $('finish-cancel-btn').addEventListener('click', () => $('finish-modal').classList.add('hidden'));
  $('finish-confirm-btn').addEventListener('click', async () => {
    const label = $('finish-label').value.trim();
    if (!label) { $('finish-error').textContent = 'Введите подпись сессии'; return; }
    try {
      await KT.api('/api/rounds/finish', { method: 'POST', body: JSON.stringify({ label }) });
      $('finish-modal').classList.add('hidden');
      lastTotalDamage = 0;
      renderRound({ active: false, totalChars: 0, totalDamage: 0, participants: [], boss: null });
      refreshStats();
      loadBosses();
    } catch (err) {
      $('finish-error').textContent = err.message;
    }
  });

  $('finish-discard-btn').addEventListener('click', async () => {
    if (!confirm('Завершить сессию без сохранения в архив?')) return;
    try {
      await KT.api('/api/rounds/finish', { method: 'POST', body: JSON.stringify({ save: false }) });
      $('finish-modal').classList.add('hidden');
      lastTotalDamage = 0;
      renderRound({ active: false, totalChars: 0, totalDamage: 0, participants: [], boss: null });
      refreshStats();
      loadBosses();
    } catch (err) {
      $('finish-error').textContent = err.message;
    }
  });
  $('finish-label').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('finish-confirm-btn').click(); });

  // ================= Archive =================
  async function enterArchive() {
    show('archive');
    const body = $('archive-body');
    body.innerHTML = '<tr><td colspan="8" class="muted">Загрузка…</td></tr>';
    try {
      const rows = await KT.api('/api/rounds/archive');
      if (!rows.length) {
        body.innerHTML = '<tr><td colspan="8" class="muted">Архив пуст — завершите первую сессию.</td></tr>';
        return;
      }
      body.innerHTML = rows.map((r) => {
        const boss = r.boss || {};
        const result = boss.defeated ? '🏆 Победа' : '—';
        return `
        <tr>
          <td><b>${escapeHtml(r.label)}</b></td>
          <td>${KT.formatDate(r.finishedAt)}</td>
          <td>${escapeHtml(boss.name || '—')}</td>
          <td>${formatNum(r.totalDamage || 0)}</td>
          <td>${result}</td>
          <td>${r.participantsCount || 0}</td>
          <td>${r.avgCpm ?? (r.avgWpm ? r.avgWpm * 5 : 0)}</td>
          <td>${r.avgAccuracy || 0}%</td>
        </tr>`;
      }).join('');
    } catch (err) {
      body.innerHTML = `<tr><td colspan="8" class="error">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  // ================= Texts management =================
  let textsCache = [];
  async function enterTexts() { show('texts'); await loadTexts(); }
  async function loadTexts() {
    const body = $('texts-body');
    body.innerHTML = '<tr><td colspan="5" class="muted">Загрузка…</td></tr>';
    try {
      textsCache = await KT.api('/api/admin/texts');
      renderTexts();
    } catch (err) {
      if (err.status === 401) { KT.store.remove('kt_admin_token'); show('login'); return; }
      body.innerHTML = `<tr><td colspan="5" class="error">${escapeHtml(err.message)}</td></tr>`;
    }
  }
  const LANG_LABELS = { ru: 'рус', en: 'eng' };
  const LEVEL_LABELS = { easy: 'лёгкий', medium: 'средний', hard: 'сложный' };
  function renderTexts() {
    const body = $('texts-body');
    if (!textsCache.length) { body.innerHTML = '<tr><td colspan="5" class="muted">Текстов пока нет — добавьте первый.</td></tr>'; return; }
    body.innerHTML = textsCache.map((t) => `
      <tr>
        <td><b>${escapeHtml(t.title)}</b></td>
        <td><span class="badge ${t.lang}">${LANG_LABELS[t.lang] || t.lang}</span></td>
        <td><span class="badge ${t.level}">${LEVEL_LABELS[t.level] || t.level}</span></td>
        <td><div class="text-preview">${escapeHtml(t.content)}</div></td>
        <td><div class="row-actions">
          <button class="btn secondary small" data-edit="${t._id}">Изменить</button>
          <button class="btn danger small" data-delete="${t._id}">Удалить</button>
        </div></td>
      </tr>`).join('');
  }
  $('texts-body').addEventListener('click', async (e) => {
    const editId = e.target.getAttribute('data-edit');
    const deleteId = e.target.getAttribute('data-delete');
    if (editId) { const t = textsCache.find((x) => x._id === editId); if (t) openTextModal(t); }
    else if (deleteId) {
      const t = textsCache.find((x) => x._id === deleteId);
      if (!t || !confirm(`Удалить текст «${t.title}»?`)) return;
      try { await KT.api(`/api/admin/texts/${deleteId}`, { method: 'DELETE' }); await loadTexts(); }
      catch (err) { alert(err.message); }
    }
  });
  function openTextModal(text) {
    $('text-error').textContent = '';
    $('text-modal-title').textContent = text ? 'Редактировать текст' : 'Новый текст';
    $('text-id').value = text ? text._id : '';
    $('text-title').value = text ? text.title : '';
    $('text-lang').value = text ? text.lang : 'ru';
    $('text-level').value = text ? text.level : 'easy';
    $('text-content').value = text ? text.content : '';
    $('text-modal').classList.remove('hidden');
    $('text-title').focus();
  }
  $('texts-new-btn').addEventListener('click', () => openTextModal(null));
  $('text-cancel-btn').addEventListener('click', () => $('text-modal').classList.add('hidden'));
  $('text-save-btn').addEventListener('click', async () => {
    const id = $('text-id').value;
    const payload = { title: $('text-title').value.trim(), content: $('text-content').value.trim(), lang: $('text-lang').value, level: $('text-level').value };
    if (!payload.title || !payload.content) { $('text-error').textContent = 'Заполните заголовок и текст'; return; }
    try {
      $('text-save-btn').disabled = true;
      if (id) await KT.api(`/api/admin/texts/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      else await KT.api('/api/admin/texts', { method: 'POST', body: JSON.stringify(payload) });
      $('text-modal').classList.add('hidden');
      await loadTexts();
    } catch (err) { $('text-error').textContent = err.message; }
    finally { $('text-save-btn').disabled = false; }
  });
  $('text-content').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) $('text-save-btn').click(); });

  // ================= Realtime =================
  const socket = io();
  socket.on('texts:changed', () => { if (!screens.texts.classList.contains('hidden')) loadTexts(); });
  socket.on('tick', (state) => renderRound(state));
  socket.on('round:started', (state) => { lastTotalDamage = 0; renderRound(state); });
  socket.on('round:finished', () => { renderRound({ active: false, victory: false, totalChars: 0, totalDamage: 0, participants: [], boss: null }); refreshStats(); loadBosses(); });
  socket.on('round:state', (state) => renderRound(state));
  socket.on('boss:defeated', (state) => { renderRound(state); refreshStats(); });

  function triggerBossHitFx(crit) {
    const img = $('boss-image-display');
    img.classList.remove('hit', 'crit-hit');
    // force reflow
    void img.offsetWidth;
    img.classList.add(crit ? 'crit-hit' : 'hit');
    const fx = $('boss-hit-fx');
    fx.classList.remove('show', 'crit');
    void fx.offsetWidth;
    fx.classList.add('show');
    if (crit) fx.classList.add('crit');
  }

  socket.on('boss:hit', ({ alias, damage, crit }) => {
    if (screens.dashboard.classList.contains('hidden')) return;
    triggerBossHitFx(crit);
    const layer = $('popup-layer');
    while (layer.children.length >= MAX_POPUPS) layer.removeChild(layer.firstChild);
    const el = document.createElement('div');
    el.className = `popup damage-popup${crit ? ' crit' : ''}`;
    const dmg = formatNum(damage || 0);
    el.textContent = crit ? `${alias} -${dmg} КРИТ!` : `${alias} -${dmg}`;
    const rect = layer.getBoundingClientRect();
    const x = 10 + Math.random() * Math.max(rect.width - 260, 50);
    const y = 20 + Math.random() * Math.max(rect.height - 120, 50);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    layer.appendChild(el);
    setTimeout(() => el.remove(), POPUP_LIFETIME_MS);
  });

  // ================= Boot =================
  if (KT.store.get('kt_admin_token')) enterDashboard();
  else show('login');
})();

// Account screen: lifetime statistics, recent sessions, achievements, quests and buffs.
import { escapeHtml, formatDuration } from '../public/lib/utils.mjs';
import {
  ACHIEVEMENTS as CLIENT_ACHIEVEMENTS,
  achievementMeta,
  sortAchievementIds,
  ACHIEVEMENT_TIERS,
  TIER_LABELS
} from '../public/lib/achievements.mjs';

function formatNum(n) {
  return (Number(n) || 0).toLocaleString('ru-RU');
}

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function statCard(icon, value, label) {
  return `
    <div class="account-stat">
      <span class="account-stat-icon" aria-hidden="true">${icon}</span>
      <div>
        <b class="tabular">${escapeHtml(value)}</b>
        <span>${escapeHtml(label)}</span>
      </div>
    </div>`;
}

export function createAccountView({
  api,
  getUser,
  showScreen,
  onBack,
  onLogout,
  onUnauthorized
}) {
  const $ = (id) => document.getElementById(id);
  let bound = false;
  let lastAccount = null;

  function bind() {
    if (bound) return;
    bound = true;
    $('account-btn').addEventListener('click', open);
    $('account-back-btn').addEventListener('click', () => onBack());
    $('account-logout-btn').addEventListener('click', () => onLogout());
    $('account-retry-btn').addEventListener('click', load);
  }

  function setLoading(loading) {
    $('account-loading').classList.toggle('hidden', !loading);
    $('account-content').classList.toggle('hidden', loading || !lastAccount);
    $('account-error').classList.add('hidden');
  }

  function renderHeader(account) {
    const user = getUser() || {};
    const alias = account.alias || user.alias || '—';
    $('account-alias').textContent = alias;
    $('account-avatar').textContent = alias.trim().charAt(0).toUpperCase() || '?';
    const achievements = account.achievements || [];
    const quests = account.quests || [];
    const doneQuests = quests.filter((q) => q.done).length;
    $('account-hero-ach').textContent = `🏆 ${achievements.length} достижений`;
    $('account-hero-level').textContent = `🧭 ${doneQuests}/${quests.length} квестов`;
  }

  function renderStats(stats) {
    const s = stats || {};
    const items = [
      ['🔁', formatNum(s.attempts), 'попыток всего'],
      ['⌨️', formatNum(s.totalChars), 'символов всего'],
      ['🚀', formatNum(s.bestCpm), 'лучшая скорость (симв/мин)'],
      ['📈', formatNum(s.avgCpm), 'средняя скорость (симв/мин)'],
      ['🔗', formatNum(s.bestCombo), 'лучшее комбо'],
      ['🎯', `${formatNum(s.avgAccuracy)}%`, 'средняя точность'],
      ['✅', formatNum(s.completedAttempts), 'завершённых текстов'],
      ['🔥', formatNum(s.streakDays), 'дней подряд'],
      ['⏱️', formatDuration(s.totalTime), 'время в тренировках'],
      ['❌', formatNum(s.totalErrors), 'ошибок всего']
    ];
    $('account-stats').innerHTML = items.map(([icon, value, label]) => statCard(icon, value, label)).join('');
  }

  function renderBuffs(buffs) {
    const box = $('account-buffs');
    const all = (buffs && buffs.all) || [];
    const activeCount = all.filter((b) => b.active).length;
    $('account-buffs-progress').textContent = `${activeCount} из ${all.length} активно`;
    box.innerHTML = all
      .map(
        (buff) => `
        <div class="buff-card ${buff.active ? 'active' : 'locked'}">
          <span class="buff-icon" aria-hidden="true">${escapeHtml(buff.icon || '✨')}</span>
          <div>
            <b>${escapeHtml(buff.title)}</b>
            <span class="buff-desc">${escapeHtml(buff.desc)}</span>
            <span class="buff-state">${buff.active ? '✓ Активно навсегда' : 'Не открыто'}</span>
          </div>
        </div>`
      )
      .join('');
  }

  function renderQuests(account) {
    const box = $('account-quests');
    const quests = account.quests || [];
    const buffsAll = (account.buffs && account.buffs.all) || [];
    const buffById = new Map(buffsAll.map((b) => [b.id, b]));
    const doneCount = quests.filter((q) => q.done).length;
    $('account-quests-progress').textContent = `${doneCount} из ${quests.length} выполнено`;
    box.innerHTML = '';
    for (const quest of quests) {
      const target = Number(quest.target) || 1;
      const progress = Math.min(Number(quest.progress) || 0, target);
      const pct = Math.round((progress / target) * 100);
      const reward = quest.reward || {};
      const ach = achievementMeta(reward.achievementId);
      const buff = buffById.get(reward.buffId);
      const card = document.createElement('div');
      card.className = `quest-card ${quest.done ? 'done' : ''}`;
      card.innerHTML = `
        <div class="quest-head">
          <span class="quest-icon" aria-hidden="true">${escapeHtml(quest.icon || '🧭')}</span>
          <div class="quest-title-wrap">
            <b>${escapeHtml(quest.title)}</b>
            <span class="muted">${escapeHtml(quest.desc)}</span>
          </div>
          <span class="quest-status">${quest.done ? '✓ Выполнено' : `${pct}%`}</span>
        </div>
        <div class="quest-progress-track"><div class="quest-progress-fill" style="width:${pct}%"></div></div>
        <div class="quest-meta">
          <span class="quest-progress-text">${escapeHtml(
            `${Math.round(progress)} / ${target} ${quest.unit || ''}`.trim()
          )}</span>
          <span class="quest-reward">🏆 ${escapeHtml(ach.title)}${
            buff ? ` · ${escapeHtml(buff.icon || '✨')} ${escapeHtml(buff.title)}` : ''
          }</span>
        </div>`;
      box.appendChild(card);
    }
  }

  function renderAchievements(account) {
    const box = $('account-achievements');
    const unlocked = new Map(
      (account.achievements || []).map((item) => [item.id, item.unlockedAt])
    );
    $('account-ach-progress').textContent = `${unlocked.size} открыто`;
    box.innerHTML = '';
    for (const tier of ACHIEVEMENT_TIERS) {
      const metaList = sortAchievementIds([...unlocked.keys()])
        .map((id) => achievementMeta(id))
        .filter((meta) => (meta.tier || 'bronze') === tier);
      // Also include locked achievements of this tier from the known catalog.
      const knownLocked = [];
      for (const meta of CLIENT_ACHIEVEMENTS) {
        if ((meta.tier || 'bronze') !== tier) continue;
        if (!unlocked.has(meta.id) && !metaList.some((m) => m.id === meta.id)) {
          knownLocked.push(meta);
        }
      }
      const entries = [...metaList, ...knownLocked];
      if (!entries.length) continue;
      const openedInTier = entries.filter((m) => unlocked.has(m.id)).length;
      const section = document.createElement('div');
      section.className = 'ach-group';
      section.innerHTML = `
        <div class="ach-group-head tier-${tier}">
          <b>${escapeHtml(TIER_LABELS[tier] || tier)}</b>
          <span class="muted">${openedInTier} / ${entries.length}</span>
        </div>
        <div class="ach-grid"></div>`;
      const grid = section.querySelector('.ach-grid');
      for (const meta of entries) {
        const date = unlocked.get(meta.id);
        const card = document.createElement('div');
        card.className = `ach-card tier-${tier} ${date ? 'unlocked' : 'locked'}`;
        card.innerHTML = `
          <span class="ach-card-icon" aria-hidden="true">${escapeHtml(meta.icon)}</span>
          <div class="ach-card-body">
            <b>${escapeHtml(meta.title)}</b>
            <span class="muted">${escapeHtml(meta.desc)}</span>
            <span class="ach-card-state">${date ? `Открыто ${escapeHtml(formatDate(date))}` : 'Закрыто'}</span>
          </div>`;
        grid.appendChild(card);
      }
      box.appendChild(section);
    }
  }

  function renderSessions(account) {
    const box = $('account-sessions');
    const sessions = account.recentSessions || [];
    if (!sessions.length) {
      box.innerHTML = `
        <div class="card empty-state">
          <div class="empty-icon" aria-hidden="true">📭</div>
          <h3>Пока нет записанных попыток</h3>
          <p class="muted">Пройдите первый текст — сессии появятся здесь.</p>
        </div>`;
      return;
    }
    box.innerHTML = sessions
      .map((session) => {
        const badge = session.completed
          ? '<span class="session-badge done">Завершён</span>'
          : '<span class="session-badge stopped">Прерван</span>';
        return `
          <div class="session-row">
            <div class="session-main">
              <b>${escapeHtml(formatDate(session.createdAt))}</b>
              ${badge}
            </div>
            <div class="session-metrics">
              <span><b>${formatNum(session.cpm)}</b> симв/мин</span>
              <span><b>${formatNum(session.accuracy)}%</b> точность</span>
              <span><b>${formatNum(session.typedChars)}</b> символов</span>
              <span><b>×${formatNum(session.maxCombo)}</b> комбо</span>
              <span><b>${escapeHtml(formatDuration(session.duration))}</b></span>
            </div>
          </div>`;
      })
      .join('');
  }

  function render(account) {
    lastAccount = account;
    renderHeader(account);
    renderStats(account.stats);
    renderBuffs(account.buffs);
    renderQuests(account);
    renderAchievements(account);
    renderSessions(account);
    setLoading(false);
  }

  async function load() {
    const user = getUser();
    if (!user || !user.token) return;
    $('account-error').classList.add('hidden');
    $('account-loading').classList.remove('hidden');
    $('account-content').classList.add('hidden');
    try {
      const account = await api('/api/results/account', { token: user.token });
      render(account);
    } catch (err) {
      $('account-loading').classList.add('hidden');
      if (err && err.status === 401 && onUnauthorized) {
        onUnauthorized();
        return;
      }
      $('account-error').classList.remove('hidden');
      $('account-error-text').textContent = (err && err.message) || 'Попробуйте позже.';
    }
  }

  async function open() {
    bind();
    const user = getUser();
    if (user) {
      $('account-alias').textContent = user.alias || '—';
      $('account-avatar').textContent = (user.alias || '?').trim().charAt(0).toUpperCase() || '?';
    }
    showScreen('account');
    window.scrollTo(0, 0);
    await load();
  }

  return { bind, open, load, render };
}

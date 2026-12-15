// Student trainer: typing state, live stats, pause, confirmations, layout hint,
// battle damage UI, round reporting and result submission.
import { formatDuration } from '../public/lib/utils.mjs';
import { ActiveClock, computeCpm, computeAccuracy } from '../public/lib/metrics.mjs';
import { detectLayoutMismatch } from '../public/lib/layout.mjs';
import { t } from '../public/lib/i18n.mjs';
import { confirmDialog } from '../public/ui.js';
import { createKeyboard } from './keyboard.js';
import { formatDmg } from './inventory.js';

const FLUSH_MS = 180;
const LIVE_STATS_MS = 250;
const LAYOUT_HINT_MS = 3000;

export function createTrainer({
  socket,
  api,
  getUser,
  showScreen,
  onExit,
  onAttemptStart,
  onAttemptSaved,
  onUnauthorized
}) {
  const $ = (id) => document.getElementById(id);

  const targetBox = $('target-text');
  const tapeViewport = $('tape-viewport');
  const progressFill = $('progress-fill');
  const focusHint = $('focus-hint');
  const layoutHint = $('layout-hint');
  const statCpm = $('stat-cpm');
  const statAccuracy = $('stat-accuracy');
  const statErrors = $('stat-errors');
  const statDamage = $('stat-damage');
  const comboEl = $('combo');
  const resultCpm = $('result-cpm');
  const resultAccuracy = $('result-accuracy');
  const resultChars = $('result-chars');
  const resultTime = $('result-time');
  const trainerScreen = $('screen-trainer');
  const bossImage = $('trainer-boss-image');
  const bossHitFx = $('boss-hit-fx');
  const damageFloats = $('damage-floats');
  const bossDefeatedBanner = $('boss-defeated-banner');
  const keyboard = createKeyboard($('keyboard'));

  // ---- Trainer state ----
  let currentText = null;
  let target = '';
  let index = 0; // current position in target
  let correctTotal = 0; // total correct keystrokes
  const counted = new Set(); // indices already counted (no re-earn after backspace)
  let errors = 0;
  let finished = false;
  let combo = 0; // consecutive correct keystrokes
  let maxCombo = 0; // best combo in this attempt (sent as battle streak / result maxCombo)
  let pendingChars = 0; // correct chars not yet reported to the round
  let lastFlush = 0;
  let confirmOpen = false; // a confirm dialog is open; typing is blocked
  let statsTimer = null;
  let layoutHintTimer = null;
  let lastDealtDamage = 0;

  // Counts only active typing time; pauses are excluded from CPM and duration.
  const clock = new ActiveClock();

  // ================= Combo badge =================
  function renderCombo(anim) {
    comboEl.textContent = `Комбо x${combo}`;
    // reset animation classes, force reflow so the animation restarts
    comboEl.classList.remove('combo-pop', 'combo-shake');
    void comboEl.offsetWidth;
    if (combo > 0) {
      comboEl.classList.remove('hidden');
      if (anim === 'pop') comboEl.classList.add('combo-pop');
    } else if (anim === 'shake') {
      comboEl.classList.remove('hidden');
      comboEl.classList.add('combo-shake');
    } else {
      comboEl.classList.add('hidden');
    }
  }

  comboEl.addEventListener('animationend', (e) => {
    if (e.animationName === 'combo-shake' && combo === 0) comboEl.classList.add('hidden');
  });

  // ================= Layout mismatch hint =================
  function hideLayoutHint() {
    if (layoutHintTimer) {
      clearTimeout(layoutHintTimer);
      layoutHintTimer = null;
    }
    layoutHint.classList.add('hidden');
  }

  function showLayoutHint(expectedLang) {
    layoutHint.textContent =
      expectedLang === 'en' ? t('trainer.layoutHint.toEn') : t('trainer.layoutHint.toRu');
    layoutHint.classList.remove('hidden');
    if (layoutHintTimer) clearTimeout(layoutHintTimer);
    layoutHintTimer = setTimeout(() => {
      layoutHintTimer = null;
      layoutHint.classList.add('hidden');
    }, LAYOUT_HINT_MS);
  }

  // ================= Rendering helpers =================
  function renderTarget() {
    targetBox.innerHTML = '';
    [...target].forEach((ch, i) => {
      const span = document.createElement('span');
      span.className = 'char';
      span.dataset.i = i;
      if (ch === ' ') {
        span.textContent = '·';
        span.classList.add('space-char');
      } else if (ch === '\n') {
        span.textContent = '↵';
        span.classList.add('nl-char');
      } else {
        span.textContent = ch;
      }
      targetBox.appendChild(span);
    });
  }

  function charEl(i) {
    return targetBox.querySelector(`.char[data-i="${i}"]`);
  }

  // Centers the current character in the tape viewport (battle layout).
  function centerTape() {
    if (!tapeViewport || !targetBox) return;
    const el = charEl(index);
    if (!el) {
      targetBox.style.transform = 'translateX(0px)';
      return;
    }
    const vpWidth = tapeViewport.clientWidth;
    const charLeft = el.offsetLeft;
    const charWidth = el.offsetWidth;
    const offset = vpWidth / 2 - (charLeft + charWidth / 2);
    targetBox.style.transform = `translateX(${offset}px)`;
  }

  function updateKeyHint() {
    keyboard.clearHighlights();
    if (finished || index >= target.length) return;
    keyboard.highlightChar(target[index]);
  }

  function updateCursor() {
    targetBox.querySelectorAll('.current').forEach((el) => el.classList.remove('current'));
    const el = charEl(index);
    if (el && !finished) el.classList.add('current');
    centerTape();
    updateKeyHint();
  }

  function updateProgress() {
    const pct = target.length ? (index / target.length) * 100 : 0;
    progressFill.style.width = `${pct}%`;
  }

  function currentCpm() {
    return clock.isStarted ? computeCpm(correctTotal, clock.elapsedMs()) : 0;
  }

  function currentAccuracy() {
    return computeAccuracy(correctTotal, errors);
  }

  // ================= Battle damage preview =================
  function computeDamagePreview() {
    const accuracyFactor = currentAccuracy() / 100;
    const dmg = (currentCpm() + combo) * accuracyFactor;
    return Math.round(dmg * 10) / 10;
  }

  function renderDamageStat() {
    if (!statDamage) return;
    statDamage.textContent = formatDmg(lastDealtDamage || computeDamagePreview());
  }

  function updateStats() {
    statCpm.textContent = currentCpm();
    statAccuracy.textContent = `${currentAccuracy()}%`;
    statErrors.textContent = errors;
    renderDamageStat();
  }

  function spawnDamageFloat(damage, crit) {
    if (!damageFloats) return;
    const el = document.createElement('div');
    el.className = `damage-float${crit ? ' crit' : ''}`;
    el.textContent = `-${formatDmg(damage)}`;
    const x = 30 + Math.random() * 40;
    const y = 25 + Math.random() * 30;
    el.style.left = `${x}%`;
    el.style.top = `${y}%`;
    damageFloats.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  function triggerBossHitFx(crit) {
    if (!bossImage) return;
    bossImage.classList.remove('hit', 'crit-hit');
    void bossImage.offsetWidth;
    bossImage.classList.add(crit ? 'crit-hit' : 'hit');
    if (!bossHitFx) return;
    bossHitFx.classList.remove('show', 'crit');
    void bossHitFx.offsetWidth;
    bossHitFx.classList.add('show');
    if (crit) bossHitFx.classList.add('crit');
  }

  // ================= Live stats + pause =================
  function startStatsTimer() {
    stopStatsTimer();
    statsTimer = setInterval(() => {
      // While paused / modal open / finished the numbers stay frozen.
      if (finished || confirmOpen || !clock.isRunning) return;
      updateStats();
    }, LIVE_STATS_MS);
  }

  function stopStatsTimer() {
    if (statsTimer) {
      clearInterval(statsTimer);
      statsTimer = null;
    }
  }

  function showPauseOverlay() {
    focusHint.classList.remove('hidden');
  }

  function hidePauseOverlay() {
    focusHint.classList.add('hidden');
  }

  // Pauses the clock when the window loses focus or the tab is hidden.
  function pauseByBlur() {
    if (trainerScreen.classList.contains('hidden')) return;
    if (finished || confirmOpen) return;
    if (!clock.isRunning) return;
    clock.pause();
    showPauseOverlay();
  }

  function resumeFromPause() {
    if (finished || confirmOpen) {
      hidePauseOverlay();
      return;
    }
    if (clock.isPaused) {
      clock.resume();
      updateStats();
    }
    hidePauseOverlay();
  }

  // ================= Round reporting (batched) =================
  function flushRoundBatch(force = false) {
    const user = getUser();
    if (!user || pendingChars <= 0) return;
    const now = Date.now();
    if (!force && now - lastFlush < FLUSH_MS) return;
    lastFlush = now;
    socket.emit('type', {
      userId: user.userId,
      alias: user.alias,
      chars: pendingChars,
      cpm: currentCpm(),
      accuracy: currentAccuracy(),
      streak: combo
    });
    pendingChars = 0;
  }

  // safety net: deliver accumulated chars even if typing paused
  setInterval(() => flushRoundBatch(), FLUSH_MS);

  // ================= Confirm helper =================
  async function withConfirm({ title, message, confirmText, cancelText, danger = true }) {
    if (confirmOpen) return false;
    confirmOpen = true;
    const wasRunning = clock.isRunning;
    if (wasRunning) clock.pause();

    let ok = false;
    try {
      ok = await confirmDialog({ title, message, confirmText, cancelText, danger });
    } finally {
      confirmOpen = false;
      if (!ok && wasRunning && !finished) {
        clock.resume();
        updateStats();
      }
      // Keep the focus off buttons so Enter/Space keep typing instead of re-clicking.
      if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
    }
    return ok;
  }

  async function requestFinish() {
    if (finished || confirmOpen) return;
    const ok = await withConfirm({
      title: t('trainer.finish.title'),
      message: t('trainer.finish.message'),
      confirmText: t('trainer.finish.confirm'),
      cancelText: t('trainer.finish.cancel'),
      danger: true
    });
    if (ok) finish();
  }

  async function requestLeave() {
    if (finished || confirmOpen) return;
    if (!clock.isStarted) {
      // Nothing typed yet — no need to ask.
      leave();
      onExit();
      return;
    }
    const ok = await withConfirm({
      title: t('trainer.leave.title'),
      message: t('trainer.leave.message'),
      confirmText: t('trainer.leave.confirm'),
      cancelText: t('trainer.leave.cancel'),
      danger: true
    });
    if (ok) {
      leave();
      onExit();
    }
  }

  // ================= Input =================
  function onKey(e) {
    if (trainerScreen.classList.contains('hidden')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (confirmOpen) return; // dialog handles its own keyboard
    if (clock.isPaused) {
      if (e.key === ' ' || e.key.length === 1) e.preventDefault();
      return; // paused by blur/tab switch — click the overlay to resume
    }

    if (e.key === 'Escape') {
      requestFinish();
      return;
    }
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
      if (el) {
        el.classList.add('bad');
        setTimeout(() => el.classList.remove('bad'), 180);
      }
      const mismatch = detectLayoutMismatch({
        code: e.code,
        key: typed,
        expected,
        textLang: currentText ? currentText.lang : undefined
      });
      if (mismatch.mismatch) showLayoutHint(mismatch.expectedLang);
      updateStats();
      return;
    }

    if (!clock.isStarted) clock.start();
    hideLayoutHint();
    const el = charEl(index);
    if (el) {
      el.classList.remove('bad');
      el.classList.add('ok');
    }
    if (!counted.has(index)) {
      counted.add(index);
      correctTotal += 1;
      pendingChars += 1;
    }
    combo += 1;
    if (combo > maxCombo) maxCombo = combo;
    renderCombo('pop');
    // Preview damage stat (deterministic) and report the batch with the current streak
    lastDealtDamage = computeDamagePreview();
    renderDamageStat();
    flushRoundBatch();
    index += 1;

    updateCursor();
    updateProgress();
    updateStats();

    if (index >= target.length) finish();
  }

  // ================= Lifecycle =================
  function start(text) {
    currentText = text;
    target = text.content;
    index = 0;
    correctTotal = 0;
    counted.clear();
    errors = 0;
    finished = false;
    pendingChars = 0;
    combo = 0;
    maxCombo = 0;
    lastDealtDamage = 0;
    confirmOpen = false;
    clock.reset();
    renderCombo();
    if (onAttemptStart) onAttemptStart();
    hideLayoutHint();

    renderTarget();
    keyboard.render(text.lang);
    progressFill.style.width = '0%';
    hidePauseOverlay();
    if (bossDefeatedBanner) bossDefeatedBanner.classList.add('hidden');

    showScreen('trainer');
    document.addEventListener('keydown', onKey);
    updateCursor();
    updateStats();
    startStatsTimer();
    // re-center after layout
    requestAnimationFrame(() => centerTape());
  }

  function finish() {
    if (finished) return;
    finished = true;
    const completed = index >= target.length;
    const finalMaxCombo = maxCombo;
    updateKeyHint(); // clears the key highlight
    flushRoundBatch(true); // send pending chars with the final streak
    combo = 0;
    renderCombo();
    document.removeEventListener('keydown', onKey);
    stopStatsTimer();
    hideLayoutHint();
    clock.pause();
    hidePauseOverlay();

    const cpm = currentCpm();
    const accuracy = currentAccuracy();
    const duration = clock.isStarted ? Math.round(clock.elapsedMs() / 1000) : 0;

    const user = getUser();
    if (user && currentText) {
      api('/api/results', {
        method: 'POST',
        token: user.token,
        body: JSON.stringify({
          userId: user.userId,
          textId: currentText._id,
          cpm,
          accuracy,
          typedChars: correctTotal,
          errors,
          duration,
          maxCombo: finalMaxCombo,
          completed
        })
      })
        .then((res) => {
          if (onAttemptSaved) onAttemptSaved(res);
        })
        .catch((err) => {
          // Expired/missing student token: ask to log in again.
          if (err && err.status === 401 && onUnauthorized) onUnauthorized();
        });
    }

    resultCpm.textContent = cpm;
    resultAccuracy.textContent = `${accuracy}%`;
    resultChars.textContent = correctTotal;
    resultTime.textContent = formatDuration(duration);
    showScreen('result');
  }

  // Leaves the trainer without finishing the attempt.
  function leave() {
    finished = true;
    flushRoundBatch(true);
    document.removeEventListener('keydown', onKey);
    stopStatsTimer();
    hideLayoutHint();
    clock.pause();
    hidePauseOverlay();
  }

  // ================= Global listeners (bound once) =================
  // Lost focus while typing (window blur / hidden tab) → real pause.
  window.addEventListener('blur', pauseByBlur);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseByBlur();
  });
  focusHint.addEventListener('click', resumeFromPause);
  tapeViewport.addEventListener('click', () => {
    if (!clock.isPaused) hidePauseOverlay();
  });
  window.addEventListener('resize', () => {
    if (!trainerScreen.classList.contains('hidden')) centerTape();
  });

  // Own hits: update damage stat and play floating damage/boss hit effects.
  socket.on('boss:hit', (payload) => {
    const user = getUser();
    if (!user || payload.userId !== user.userId) return;
    if (trainerScreen.classList.contains('hidden')) return;
    const hits = Math.max(1, Number(payload.hits) || 1);
    lastDealtDamage = Math.round(((Number(payload.damage) || 0) / hits) * 10) / 10;
    renderDamageStat();
    spawnDamageFloat(payload.damage, payload.crit);
    triggerBossHitFx(payload.crit);
  });

  return { start, finish, leave, requestFinish, requestLeave };
}

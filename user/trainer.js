// Student trainer: typing state, live stats, pause, round reporting and result screen.
import { formatDuration } from '../public/lib/utils.mjs';
import { ActiveClock, computeCpm, computeAccuracy } from '../public/lib/metrics.mjs';
import { detectLayoutMismatch } from '../public/lib/layout.mjs';
import { t } from '../public/lib/i18n.mjs';
import { confirmDialog } from '../public/ui.js';
import { createKeyboard } from './keyboard.js';

const FLUSH_MS = 180;
const LIVE_STATS_MS = 250;
const LAYOUT_HINT_MS = 3000;
const KB_PREF_KEY = 'kt_kb_visible';
const BEST_KEY = 'kt_personal_bests';

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function readKbVisible() {
  try {
    return localStorage.getItem(KB_PREF_KEY) !== 'false';
  } catch {
    return true;
  }
}

function writeKbVisible(visible) {
  try {
    localStorage.setItem(KB_PREF_KEY, String(visible));
  } catch {
    /* storage unavailable */
  }
}

function readBests() {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeBests(map) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(map));
  } catch {
    /* storage unavailable */
  }
}

// Smoothly counts a numeric element up to its final value (skipped for reduced motion).
function countUp(el, target, format) {
  const end = Number(target) || 0;
  if (prefersReducedMotion() || end <= 0) {
    el.textContent = format(end);
    return;
  }
  const duration = 650;
  const startTime = performance.now();
  function tick(now) {
    const p = Math.min(1, (now - startTime) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = format(end * eased);
    if (p < 1) requestAnimationFrame(tick);
    else el.textContent = format(end);
  }
  requestAnimationFrame(tick);
}

function formatClock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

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
  const progressFill = $('progress-fill');
  const focusHint = $('focus-hint');
  const layoutHint = $('layout-hint');
  const statCpm = $('stat-cpm');
  const statAccuracy = $('stat-accuracy');
  const statErrors = $('stat-errors');
  const statProgress = $('stat-progress');
  const statTime = $('stat-time');
  const trainerTitle = $('trainer-title');
  const comboEl = $('combo');
  const resultCpm = $('result-cpm');
  const resultAccuracy = $('result-accuracy');
  const resultChars = $('result-chars');
  const resultTime = $('result-time');
  const resultCombo = $('result-combo');
  const resultRecord = $('result-record');
  const resultRecordText = $('result-record-text');
  const kbToggle = $('kb-toggle');
  const trainerScreen = $('screen-trainer');
  const keyboard = createKeyboard($('keyboard'));

  // ---- On-screen keyboard visibility preference ----
  let kbVisible = readKbVisible();
  function applyKbVisibility() {
    trainerScreen.classList.toggle('kb-hidden', !kbVisible);
    if (kbToggle) {
      kbToggle.setAttribute('aria-pressed', String(kbVisible));
      kbToggle.textContent = kbVisible ? 'Скрыть клавиатуру' : 'Показать клавиатуру';
    }
  }
  if (kbToggle) {
    kbToggle.addEventListener('click', () => {
      kbVisible = !kbVisible;
      writeKbVisible(kbVisible);
      applyKbVisibility();
      requestAnimationFrame(centerTape);
      // Keep typing focus off the button so Space/Enter don't re-toggle it.
      kbToggle.blur();
    });
  }
  applyKbVisibility();

  // ---- Trainer state ----
  let currentText = null;
  let target = '';
  let index = 0; // current position in target
  let correctTotal = 0; // total correct keystrokes
  const counted = new Set(); // indices already counted (no re-earn after backspace)
  let errors = 0;
  let finished = false;
  let combo = 0; // consecutive correct keystrokes
  let maxCombo = 0; // best combo reached in this attempt (sent to the server)
  let pendingChars = 0; // correct chars not yet reported to the round
  let lastFlush = 0;
  let confirmOpen = false; // a confirm dialog is open; typing is blocked
  let statsTimer = null;
  let layoutHintTimer = null;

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
      // show "Комбо x0" shaking, hide once the shake ends (see listener below)
      comboEl.classList.remove('hidden');
      comboEl.classList.add('combo-shake');
    } else {
      comboEl.classList.add('hidden');
    }
  }

  // registered once: hides the badge after a shake reset — never self-retriggering
  comboEl.addEventListener('animationend', (e) => {
    if (e.animationName === 'combo-shake' && combo === 0) {
      comboEl.classList.add('hidden');
    }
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
  function charEl(i) {
    return targetBox.querySelector(`.char[data-i="${i}"]`);
  }

  function updateKeyHint() {
    keyboard.clearHighlights();
    if (finished || index >= target.length) return;
    keyboard.highlightChar(target[index]);
  }

  // Centers the current character inside the single-line "tape" viewport.
  function centerTape() {
    if (finished || trainerScreen.classList.contains('hidden')) return;
    const viewport = $('tape-viewport');
    if (!viewport || !targetBox) return;
    const el = charEl(index);
    if (!el) {
      targetBox.style.transform = 'translateX(0px)';
      return;
    }
    const vpWidth = viewport.clientWidth;
    const charLeft = el.offsetLeft;
    const charWidth = el.offsetWidth;
    const offset = vpWidth / 2 - (charLeft + charWidth / 2);
    targetBox.style.transform = `translateX(${offset}px)`;
  }

  function updateCursor() {
    targetBox.querySelectorAll('.current').forEach((el) => el.classList.remove('current'));
    const el = charEl(index);
    if (el && !finished) el.classList.add('current');
    updateKeyHint();
    centerTape();
  }

  function updateProgress() {
    const pct = target.length ? (index / target.length) * 100 : 0;
    progressFill.style.width = `${pct}%`;
    if (statProgress) statProgress.textContent = `${Math.round(pct)}%`;
  }

  function currentCpm() {
    return clock.isStarted ? computeCpm(correctTotal, clock.elapsedMs()) : 0;
  }

  function currentAccuracy() {
    return computeAccuracy(correctTotal, errors);
  }

  function updateStats() {
    statCpm.textContent = currentCpm();
    statAccuracy.textContent = `${currentAccuracy()}%`;
    statErrors.textContent = errors;
    if (statTime) {
      statTime.textContent = formatClock(clock.isStarted ? clock.elapsedMs() : 0);
    }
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
  // Pauses the clock while the dialog is open; resumes it on cancel.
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
        if (el) {
          el.classList.remove('ok', 'bad');
        }
        updateCursor();
        updateProgress();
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
    combo += 1;
    if (combo > maxCombo) maxCombo = combo;
    if (!counted.has(index)) {
      counted.add(index);
      correctTotal += 1;
      pendingChars += 1;
      flushRoundBatch(); // throttled inside
    }
    renderCombo('pop');
    index += 1;

    updateCursor();
    updateProgress();
    updateStats();

    if (index >= target.length) finish();
  }

  // ================= Lifecycle =================
  function start(text) {
    currentText = text;
    if (trainerTitle) trainerTitle.textContent = text.title || 'Тренировка';
    target = text.content;
    index = 0;
    correctTotal = 0;
    counted.clear();
    errors = 0;
    finished = false;
    pendingChars = 0;
    combo = 0;
    maxCombo = 0;
    confirmOpen = false;
    clock.reset();
    renderCombo();
    if (onAttemptStart) onAttemptStart();
    hideLayoutHint();

    // Render target as a single-line "tape": spaces and newlines get visible glyphs
    targetBox.innerHTML = '';
    targetBox.style.transform = 'translateX(0px)';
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
    keyboard.render(text.lang);
    updateCursor();
    updateStats();
    progressFill.style.width = '0%';
    hidePauseOverlay();

    showScreen('trainer');
    window.scrollTo(0, 0);
    requestAnimationFrame(() => {
      centerTape();
      requestAnimationFrame(centerTape);
    });
    // Fonts may finish loading slightly after the first layout pass
    setTimeout(centerTape, 120);
    document.addEventListener('keydown', onKey);
    startStatsTimer();
  }

  function finish() {
    if (finished) return;
    finished = true;
    const completed = index >= target.length;
    const finalMaxCombo = maxCombo;
    updateKeyHint(); // clears the key highlight
    combo = 0;
    renderCombo();
    flushRoundBatch(true);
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

    // Personal best per text (stored locally) → "new record" badge.
    let isNewRecord = false;
    if (currentText && currentText._id && cpm > 0) {
      const bests = readBests();
      const prevBest = Number(bests[currentText._id]) || 0;
      if (prevBest > 0 && cpm > prevBest) {
        isNewRecord = true;
        bests[currentText._id] = cpm;
        writeBests(bests);
      } else if (!prevBest) {
        bests[currentText._id] = cpm;
        writeBests(bests);
      }
    }
    if (resultRecord) {
      resultRecord.classList.toggle('hidden', !isNewRecord);
      if (isNewRecord && resultRecordText) {
        resultRecordText.textContent = `Новый личный рекорд: ${cpm} симв/мин!`;
      }
    }

    countUp(resultCpm, cpm, (v) => String(Math.round(v)));
    countUp(resultAccuracy, accuracy, (v) => `${Math.round(v)}%`);
    countUp(resultChars, correctTotal, (v) => String(Math.round(v)));
    if (resultCombo) resultCombo.textContent = finalMaxCombo;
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
  focusHint.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      resumeFromPause();
    }
  });
  targetBox.addEventListener('click', () => {
    if (!clock.isPaused) hidePauseOverlay();
  });

  // Keep the current character centered when the layout width changes
  window.addEventListener('resize', () => {
    if (!trainerScreen.classList.contains('hidden')) centerTape();
  });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      if (!trainerScreen.classList.contains('hidden')) centerTape();
    });
  }

  return { start, finish, leave, requestFinish, requestLeave };
}

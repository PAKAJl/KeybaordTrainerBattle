// Pure typing metrics: active-time clock and CPM/accuracy formulas.

const MIN_CPM_WINDOW_MS = 500;

// Counts only active typing time: time spent paused is not accumulated.
export class ActiveClock {
  constructor(now = () => Date.now()) {
    this._now = now;
    this._state = 'idle'; // 'idle' | 'running' | 'paused'
    this._accumulatedMs = 0;
    this._segmentStart = null;
  }

  get state() {
    return this._state;
  }

  get isStarted() {
    return this._state !== 'idle';
  }

  get isRunning() {
    return this._state === 'running';
  }

  get isPaused() {
    return this._state === 'paused';
  }

  // Starts the clock on the first call; later calls are ignored.
  start() {
    if (this._state !== 'idle') return;
    this._state = 'running';
    this._segmentStart = this._now();
  }

  // Freezes elapsed time; only works while running.
  pause() {
    if (this._state !== 'running') return;
    const t = this._now();
    this._accumulatedMs += Math.max(0, t - this._segmentStart);
    this._segmentStart = null;
    this._state = 'paused';
  }

  // Continues from the frozen value; only works while paused.
  resume() {
    if (this._state !== 'paused') return;
    this._segmentStart = this._now();
    this._state = 'running';
  }

  elapsedMs() {
    if (this._state === 'idle') return 0;
    if (this._state === 'paused') return this._accumulatedMs;
    return this._accumulatedMs + Math.max(0, this._now() - this._segmentStart);
  }

  reset() {
    this._state = 'idle';
    this._accumulatedMs = 0;
    this._segmentStart = null;
  }
}

// Characters per minute over active elapsed time (minimum window 0.5 s).
export function computeCpm(chars, elapsedMs) {
  const count = Number(chars) || 0;
  if (count <= 0) return 0;
  const windowMs = Math.max(Number(elapsedMs) || 0, MIN_CPM_WINDOW_MS);
  return Math.round(count / (windowMs / 60000));
}

// Percentage of correct keystrokes; 100% when nothing has been typed yet.
export function computeAccuracy(correct, errors) {
  const ok = Number(correct) || 0;
  const bad = Number(errors) || 0;
  const total = ok + bad;
  return total > 0 ? Math.round((ok / total) * 100) : 100;
}

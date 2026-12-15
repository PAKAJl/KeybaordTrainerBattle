import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ActiveClock, computeCpm, computeAccuracy } from '../../public/lib/metrics.mjs';

function manualClock(start = 1000) {
  let now = start;
  return {
    clock: new ActiveClock(() => now),
    advance(ms) {
      now += ms;
    },
    set(value) {
      now = value;
    }
  };
}

test('ActiveClock is idle before start and ignores pause/resume', () => {
  const { clock, advance } = manualClock();
  assert.equal(clock.state, 'idle');
  assert.equal(clock.isStarted, false);
  assert.equal(clock.isRunning, false);
  assert.equal(clock.isPaused, false);
  assert.equal(clock.elapsedMs(), 0);

  advance(5000);
  clock.pause();
  clock.resume();
  assert.equal(clock.state, 'idle');
  assert.equal(clock.elapsedMs(), 0);
});

test('ActiveClock counts time while running and start() is idempotent', () => {
  const { clock, advance } = manualClock(1000);
  clock.start();
  assert.equal(clock.isRunning, true);
  advance(500);
  assert.equal(clock.elapsedMs(), 500);

  advance(1000);
  clock.start(); // must not reset the running segment
  assert.equal(clock.elapsedMs(), 1500);
});

test('ActiveClock excludes paused time from elapsed', () => {
  const { clock, advance } = manualClock(1000);
  clock.start();
  advance(1000); // 1000 ms active
  clock.pause();
  assert.equal(clock.isPaused, true);
  assert.equal(clock.isRunning, false);

  advance(8000); // 8 s paused
  assert.equal(clock.elapsedMs(), 1000);

  clock.pause(); // repeated pause is a no-op
  assert.equal(clock.elapsedMs(), 1000);
});

test('ActiveClock accumulates several active segments across pause/resume', () => {
  const { clock, advance } = manualClock(1000);
  clock.start();
  advance(1000); // active 1000
  clock.pause();
  advance(5000); // paused
  clock.resume();
  advance(250); // active 1250
  assert.equal(clock.elapsedMs(), 1250);

  clock.pause();
  advance(3000);
  clock.resume();
  advance(500); // active 1750
  assert.equal(clock.elapsedMs(), 1750);

  clock.resume(); // repeated resume is a no-op
  assert.equal(clock.elapsedMs(), 1750);
});

test('ActiveClock reset() returns to idle with zero elapsed', () => {
  const { clock, advance } = manualClock(1000);
  clock.start();
  advance(700);
  clock.pause();
  clock.reset();
  assert.equal(clock.state, 'idle');
  assert.equal(clock.elapsedMs(), 0);
  advance(1000);
  assert.equal(clock.elapsedMs(), 0);

  clock.start(); // can be started again after reset
  advance(300);
  assert.equal(clock.elapsedMs(), 300);
});

test('ActiveClock uses real time by default', async () => {
  const clock = new ActiveClock();
  clock.start();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.ok(clock.elapsedMs() >= 20, `expected >= 20 ms, got ${clock.elapsedMs()}`);
  clock.pause();
  const frozen = clock.elapsedMs();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(clock.elapsedMs(), frozen);
});

test('computeCpm returns 0 for zero chars and applies a 0.5 s minimum window', () => {
  assert.equal(computeCpm(0, 0), 0);
  assert.equal(computeCpm(0, 5000), 0);
  assert.equal(computeCpm(5, 0), 600); // 5 chars in min 0.5 s window
  assert.equal(computeCpm(1, 100), 120);
  assert.equal(computeCpm(60, 60000), 60);
  assert.equal(computeCpm(10, 30000), 20);
  assert.equal(computeCpm(100, 30000), 200);
  assert.equal(computeCpm(7, 3333), 126); // 7 / 0.05555 = 126.01
});

test('computeCpm rounds to the nearest integer', () => {
  assert.equal(computeCpm(10, 7000), 86); // 10 / (7/60) = 85.71
  assert.equal(computeCpm(1, 700), 86); // 1 / (0.7/60) = 85.71
  assert.equal(computeCpm(5, 1000), 300);
});

test('computeAccuracy handles empty, perfect and mixed results', () => {
  assert.equal(computeAccuracy(0, 0), 100);
  assert.equal(computeAccuracy(10, 0), 100);
  assert.equal(computeAccuracy(0, 5), 0);
  assert.equal(computeAccuracy(9, 1), 90);
  assert.equal(computeAccuracy(2, 1), 67);
  assert.equal(computeAccuracy(1, 2), 33);
  assert.equal(computeAccuracy(100, 3), 97);
});

test('computeAccuracy and computeCpm tolerate undefined/invalid numbers', () => {
  assert.equal(computeAccuracy(undefined, undefined), 100);
  assert.equal(computeAccuracy('5', '5'), 50);
  assert.equal(computeCpm(undefined, undefined), 0);
  assert.equal(computeCpm('60', '60000'), 60);
});

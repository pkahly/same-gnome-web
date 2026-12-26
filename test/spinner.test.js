import test from 'node:test';
import assert from 'node:assert/strict';
import { Spinner } from '../js/spinner.js';
import { TICK } from '../js/timeline.js';

test('a selected group spins one frame per tick and wraps', () => {
  const s = new Spinner();
  s.select([3, 4], 0);
  assert.deepEqual([0, 1, 15, 16].map((n) => s.frame(3, n * TICK)), [0, 1, 15, 0]);
  assert.equal(s.frame(5, TICK), 0);
});

test('a deselected group spins back from at most frame four', () => {
  const s = new Spinner();
  s.select([3], 0);
  s.select([], 10 * TICK);
  assert.deepEqual([10, 11, 13, 14, 20].map((n) => s.frame(3, n * TICK)), [4, 3, 1, 0, 0]);
});

test('stop puts every ball at rest immediately', () => {
  const s = new Spinner();
  s.select([3], 0);
  s.select([4], 2 * TICK);
  s.stop();
  assert.equal(s.active, false);
  assert.deepEqual([s.frame(3, 3 * TICK), s.frame(4, 3 * TICK)], [0, 0]);
});

test('frames within one tick need no redraw', () => {
  const s = new Spinner();
  s.select([3], 0);
  assert.equal(s.advance(TICK), true);
  assert.equal(s.advance(TICK * 1.5), false);
  assert.equal(s.advance(TICK * 2), true);
});

test('the last redraw of a spin-back shows the ball at rest', () => {
  for (let hold = 300; hold < 1300; hold += 37) {
    const s = new Spinner();
    s.select([3], 0);
    s.select([], hold);
    let drawn = s.frame(3, hold);
    for (let now = hold; s.active; now += 1000 / 60)
      if (s.advance(now)) drawn = s.frame(3, now);
    assert.equal(drawn, 0, `deselected after ${hold} ms`);
  }
});

test('a ball deselected twice in a row follows the latest spin-back', () => {
  const s = new Spinner();
  s.select([3], 0);
  s.select([], 4 * TICK);
  s.select([3], 5 * TICK);
  s.select([], 6 * TICK);
  assert.equal(s.frame(3, 6 * TICK), 1);
});

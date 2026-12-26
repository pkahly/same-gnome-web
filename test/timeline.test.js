import test from 'node:test';
import assert from 'node:assert/strict';
import { TICK, Timeline, travelled, travelTime } from '../js/timeline.js';

test('a fall accelerates like the original', () => {
  assert.equal(travelled(0), 0);
  const first = travelled(4 * TICK);
  const second = travelled(8 * TICK) - first;
  assert.ok(second > first);
  // The original needs 8 ticks per first cell because it truncates to whole frames.
  assert.ok(travelTime(1) > 7 * TICK && travelTime(1) <= 8 * TICK);
});

test('travelTime is the inverse of travelled', () => {
  for (const fast of [false, true])
    for (const d of [0, 1, 5, 29])
      assert.ok(Math.abs(travelled(travelTime(d, fast), fast) - d) < 1e-9);
});

test('a fast fall accelerates and stays short on the tallest board', () => {
  assert.ok(travelled(200, true) > 2 * travelled(100, true));
  assert.ok(travelTime(44, true) < 600);
});

test('balls wait for the fade, fall, then shift left', () => {
  const move = { colour: 0, fromX: 3, toX: 1, fromY: 0, toY: 2 };
  const t = new Timeline([move], false);
  assert.ok(t.fadeEnd < t.fallEnd && t.fallEnd < t.end);
  assert.deepEqual(t.position(move, 0), { x: 3, y: 0 });
  assert.deepEqual(t.position(move, t.fadeEnd), { x: 3, y: 0 });
  assert.deepEqual(t.position(move, t.fallEnd + 1e-6).y, 2);
  const falling = t.position(move, (t.fadeEnd + t.fallEnd) / 2);
  assert.ok(falling.x === 3 && falling.y > 0 && falling.y < 2);
  assert.deepEqual(t.position(move, t.end + 1), { x: 1, y: 2 });
});

test('a move with nothing to drop ends with the fade', () => {
  const t = new Timeline([], false);
  assert.equal(t.end, t.fadeEnd);
});

test('a fast fade is shorter than the original', () => {
  assert.ok(new Timeline([], true).end < new Timeline([], false).end / 2);
});

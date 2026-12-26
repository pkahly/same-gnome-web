import test from 'node:test';
import assert from 'node:assert/strict';
import { NONE } from '../js/game.js';
import { TICK, Timeline } from '../js/timeline.js';
import { View } from '../js/view.js';

const TILE = 40;

/** A canvas stand-in that keeps what the latest repaint drew. */
function fakeCanvas() {
  const canvas = { width: 0, height: 0, style: {} };
  const clear = () => Object.assign(canvas, { balls: [], frames: [], fades: [], cursors: [] });
  clear();
  const context = {
    canvas,
    fillRect(x, y, w, h) {
      if (w === canvas.width && h === canvas.height) clear();
      else if (w > 1 && h > 1) canvas.fades.push({ x, y, colour: context.fillStyle });
    },
    strokeRect(x, y) { canvas.cursors.push([Math.floor(x / TILE), Math.floor(y / TILE)]); },
    drawImage(image, sx, sy, sw, sh, x, y) {
      canvas.source = image;
      canvas.balls.push([x, y]);
      canvas.frames.push(sx / sw);
    },
  };
  canvas.getContext = () => context;
  canvas.getBoundingClientRect = () => ({ left: 10, top: 20, width: canvas.width, height: canvas.height });
  return canvas;
}

/** A view on fake browser APIs. `run` plays frames until the view goes idle or `ms` pass. */
function setUp(t, decode = async () => {}) {
  let now = 0;
  let frame = null;
  t.mock.method(performance, 'now', () => now);
  Object.assign(globalThis, {
    devicePixelRatio: 1,
    ResizeObserver: class { observe() {} },
    Image: class {
      height = 160;
      decode() { return decode(this.src); }
    },
    document: { createElement: fakeCanvas },
    requestAnimationFrame: (callback) => { frame = callback; return 1; },
  });
  const run = (ms = Infinity) => {
    const end = now + ms;
    while (frame && now < end) {
      const callback = frame;
      frame = null;
      now += 1000 / 60;
      callback(now);
    }
  };

  const canvas = fakeCanvas();
  const view = new View(canvas, { clientWidth: 2 * TILE + 1, clientHeight: 2 * TILE + 1 });
  return { view, canvas, run, wait: (ms) => { now += ms; } };
}

test('the last repaint of a turn shows every ball at rest', async (t) => {
  const { view, canvas, run, wait } = setUp(t);
  view.setBoard({ width: 1, height: 2, cells: [0, NONE] });
  await view.setTheme('theme.png');
  run();
  assert.deepEqual(canvas.balls, [[1, 1]]);

  for (let delay = 0; delay < 62; delay += 5) {
    wait(delay);
    view.setBoard({ width: 1, height: 2, cells: [0, NONE] });
    view.playTurn({
      removed: [1],
      moves: [{ colour: 0, fromX: 0, toX: 0, fromY: 0, toY: 1 }],
      board: { width: 1, height: 2, cells: [NONE, 0] },
      fast: false,
      done() {},
    });
    run();
    assert.deepEqual(canvas.balls, [[1, 41]], `after a delay of ${delay} ms`);
  }
});

test('a slow theme does not replace one chosen later', async (t) => {
  const loads = {};
  const { view, canvas, run } = setUp(t, (src) => new Promise((resolve, reject) => {
    loads[src] = { resolve, reject };
  }));
  view.setBoard({ width: 1, height: 1, cells: [0] });
  const themes = ['slow', 'broken', 'chosen'].map((url) => view.setTheme(url));
  loads.chosen.resolve();
  await themes[2];
  run();
  assert.equal(canvas.source.source.src, 'chosen');

  loads.slow.resolve();
  loads.broken.reject(new Error('missing'));
  await Promise.all(themes);
  run();
  assert.equal(canvas.source.source.src, 'chosen');
});

test('a theme that cannot be loaded is reported', async (t) => {
  const { view } = setUp(t, async () => { throw new Error('missing'); });
  await assert.rejects(view.setTheme('broken'), /missing/);
});

/** A turn that removes the lower of two balls, so the upper one falls. */
const turn = {
  removed: [1],
  moves: [{ colour: 0, fromX: 0, toX: 0, fromY: 0, toY: 1 }],
  board: { width: 1, height: 2, cells: [NONE, 0] },
  fast: false,
};

test('client coordinates map to cells, clamped to the board', (t) => {
  const { view } = setUp(t);
  view.setBoard({ width: 2, height: 2, cells: [0, 1, 1, 0] });
  const at = (x, y) => Object.values(view.cellAt(10 + x, 20 + y));
  assert.deepEqual(at(1, 1), [0, 0]);
  assert.deepEqual(at(TILE - 1, TILE - 1), [0, 0]);
  assert.deepEqual(at(TILE + 5, 5), [1, 0]);
  assert.deepEqual(at(5, TILE + 5), [0, 1]);
  assert.deepEqual(at(-50, -50), [0, 0]);
  assert.deepEqual(at(500, 500), [1, 1]);
});

test('a turn reports when it is done, once', (t) => {
  const { view, run } = setUp(t);
  let done = 0;
  view.setBoard({ width: 1, height: 2, cells: [0, 1] });
  view.playTurn({ ...turn, done() { done++; } });
  run(TICK);
  assert.deepEqual([view.animating, done], [true, 0]);
  run();
  assert.deepEqual([view.animating, done], [false, 1]);
});

test('showing a board cancels a turn', async (t) => {
  const { view, canvas, run } = setUp(t);
  await view.setTheme('theme.png');
  const board = { width: 1, height: 2, cells: [0, 1] };
  view.setBoard(board);
  view.playTurn({ ...turn, done() { assert.fail('a cancelled turn is not done'); } });
  run(TICK);
  view.setBoard(board);
  assert.equal(view.animating, false);
  run();
  assert.deepEqual(canvas.balls, [[1, 1], [1, TILE + 1]]);
});

test('removed balls fade out before the others fall', async (t) => {
  const { view, canvas, run } = setUp(t);
  await view.setTheme('theme.png');
  view.setBoard({ width: 1, height: 2, cells: [0, 1] });
  view.playTurn({ ...turn, done() {} });
  run(1);
  assert.deepEqual(canvas.fades, [{ x: 1, y: TILE + 1, colour: 'rgb(255 255 255)' }]);
  assert.deepEqual(canvas.balls, [[1, 1]]);
  run(new Timeline(turn.moves, false).fadeEnd);
  assert.deepEqual(canvas.fades, []);
});

test('only selected balls spin, and they come to rest when deselected', async (t) => {
  const { view, canvas, run } = setUp(t);
  await view.setTheme('theme.png');
  view.setBoard({ width: 1, height: 2, cells: [0, 1] });
  view.setSelection([0]);
  run(3.5 * TICK);
  assert.deepEqual(canvas.frames, [3, 0]);
  view.setSelection([]);
  run();
  assert.deepEqual(canvas.frames, [0, 0]);
});

test('the keyboard cursor is drawn until it is hidden', (t) => {
  const { view, canvas, run } = setUp(t);
  view.setBoard({ width: 2, height: 2, cells: [0, 1, 1, 0] });
  view.setCursor({ x: 1, y: 0 });
  run();
  assert.deepEqual(canvas.cursors, [[1, 0]]);
  view.setCursor(null);
  run();
  assert.deepEqual(canvas.cursors, []);
});

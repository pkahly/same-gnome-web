import test from 'node:test';
import assert from 'node:assert/strict';
import { NONE } from '../js/game.js';
import { TICK, Timeline } from '../js/timeline.js';
import { View } from '../js/view.js';

const TILE = 40;
const GAP = 2;

/** A canvas stand-in that keeps what the latest repaint drew. */
function fakeCanvas() {
  const canvas = { width: 0, height: 0, style: {} };
  const clear = () => Object.assign(canvas, { balls: [], sizes: [], frames: [], rows: [], highlights: [], cursors: [] });
  clear();
  const context = {
    canvas,
    clearRect: clear,
    beginPath() {},
    fill() {},
    roundRect(x, y, w, h, corners) { canvas.highlights.push({ x, y, rounded: corners.map((r) => r > 0) }); },
    strokeRect(x, y) { canvas.cursors.push([Math.floor(x / TILE), Math.floor(y / TILE)]); },
    drawImage(image, sx, sy, sw, sh, x, y, w) {
      canvas.source = image;
      canvas.balls.push([x, y]);
      canvas.sizes.push(w);
      canvas.frames.push(sx / sw);
      canvas.rows.push(sy / sh);
    },
  };
  canvas.getContext = () => context;
  canvas.getBoundingClientRect = () => ({ left: 10, top: 20, width: canvas.width, height: canvas.height });
  return canvas;
}

/** A view on fake browser APIs. `run` plays frames until the view goes idle or `ms` pass. */
function setUp(t, { decode = async () => {}, reducedMotion = false, size = 2 * TILE + 1 } = {}) {
  let now = 0;
  let frame = null;
  t.mock.method(performance, 'now', () => now);
  Object.assign(globalThis, {
    devicePixelRatio: 1,
    ResizeObserver: class { observe() {} },
    Image: class {
      width = 640;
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
  const view = new View(canvas, { clientWidth: size, clientHeight: size }, () => reducedMotion);
  return { view, canvas, run, wait: (ms) => { now += ms; } };
}

test('the last repaint of a turn shows every ball at rest', async (t) => {
  const { view, canvas, run, wait } = setUp(t);
  view.setBoard({ width: 1, height: 2, cells: [0, NONE] });
  await view.setTheme(['theme.png']);
  run();
  assert.deepEqual(canvas.balls, [[GAP, GAP]]);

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
    assert.deepEqual(canvas.balls, [[GAP, TILE + GAP]], `after a delay of ${delay} ms`);
  }
});

test('a slow theme does not replace one chosen later', async (t) => {
  const loads = {};
  const { view, canvas, run } = setUp(t, {
    decode: (src) => new Promise((resolve, reject) => { loads[src] = { resolve, reject }; }),
  });
  view.setBoard({ width: 1, height: 1, cells: [0] });
  const themes = ['slow', 'broken', 'chosen'].map((url) => view.setTheme([url]));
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
  const { view } = setUp(t, { decode: async () => { throw new Error('missing'); } });
  await assert.rejects(view.setTheme(['broken']), /missing/);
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
  await view.setTheme(['theme.png']);
  const board = { width: 1, height: 2, cells: [0, 1] };
  view.setBoard(board);
  view.playTurn({ ...turn, done() { assert.fail('a cancelled turn is not done'); } });
  run(TICK);
  view.setBoard(board);
  assert.equal(view.animating, false);
  run();
  assert.deepEqual(canvas.balls, [[GAP, GAP], [GAP, TILE + GAP]]);
});

test('removed balls shrink away before the others fall', async (t) => {
  const { view, canvas, run } = setUp(t);
  await view.setTheme(['theme.png']);
  view.setBoard({ width: 1, height: 2, cells: [0, 1] });
  view.playTurn({ ...turn, done() {} });
  run(1);
  assert.equal(canvas.balls.length, 2);
  const { fadeEnd } = new Timeline(turn.moves, false);
  run(fadeEnd / 2);
  assert.ok(canvas.sizes[0] < canvas.sizes[1]);
  assert.deepEqual(canvas.balls[1], [GAP, GAP]);
  run(fadeEnd / 2 + 20);
  assert.equal(canvas.balls.length, 1);
});

test('only selected balls spin, and they come to rest when deselected', async (t) => {
  const { view, canvas, run } = setUp(t);
  await view.setTheme(['theme.png']);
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

test('a selection is highlighted as one shape until the turn starts', (t) => {
  const { view, canvas, run } = setUp(t);
  const board = { width: 2, height: 2, cells: [0, 0, 1, 1] };
  view.setBoard(board);
  view.setSelection([0, 1]);
  run(1);
  assert.deepEqual(canvas.highlights, [
    { x: 0, y: 0, rounded: [true, false, false, true] },
    { x: TILE, y: 0, rounded: [false, true, true, false] },
  ]);
  view.playTurn({ removed: [0, 1], moves: [], board, fast: true, done() {} });
  run(1);
  assert.deepEqual(canvas.highlights, []);
});

test('tiles stop growing on a large screen', (t) => {
  const { canvas, view } = setUp(t, { size: 2000 });
  view.setBoard({ width: 1, height: 1, cells: [0] });
  assert.ok(canvas.width <= 80);
});

test('the centre of a group is in client coordinates', (t) => {
  const { view } = setUp(t);
  view.setBoard({ width: 2, height: 2, cells: [0, 0, 1, 1] });
  assert.deepEqual(view.centreOf([0, 1]), { x: 10 + TILE, y: 20 + TILE / 2 });
});

test('reduced motion skips spinning and turn animations', async (t) => {
  const { view, canvas, run } = setUp(t, { reducedMotion: true });
  await view.setTheme(['theme.png']);
  view.setBoard({ width: 1, height: 2, cells: [0, 1] });
  view.setSelection([0]);
  run(3.5 * TICK);
  assert.deepEqual(canvas.frames, [0, 0]);
  assert.equal(canvas.highlights.length, 1);
  let done = false;
  view.playTurn({ ...turn, done() { done = true; } });
  run(1);
  assert.equal(done, true);
  assert.deepEqual(canvas.balls, [[GAP, TILE + GAP]]);
});

test('a theme can continue on a second sheet with larger tiles', async (t) => {
  const { view, canvas, run } = setUp(t);
  const { Image } = globalThis;
  globalThis.Image = class extends Image {
    set src(url) { this.url = url; if (url === 'large') Object.assign(this, { width: 1600, height: 800 }); }
  };
  view.setBoard({ width: 1, height: 2, cells: [3, 11] });
  await view.setTheme(['first', 'large']);
  run();
  assert.deepEqual(canvas.rows, [3, 11]);
  const tiles = canvas.source;
  const size = TILE - 2 * GAP;
  assert.equal(tiles.height, 12 * size);
  assert.deepEqual(tiles.rows.filter((_, i) => i % 16 === 0), [0, 1, 2, 3, 0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(tiles.balls.at(-1), [15 * size, 11 * size]);
});

test('a theme can put its tiles in another order', async (t) => {
  const { view, canvas, run } = setUp(t);
  view.setBoard({ width: 1, height: 1, cells: [0] });
  await view.setTheme(['first', 'second'], [0, 5, 1, 2, 3, 4, 6, 7]);
  run();
  const { rows } = canvas.source;
  assert.deepEqual(rows.filter((_, i) => i % 16 === 0), [0, 1, 1, 2, 3, 0, 2, 3]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { NONE } from '../js/game.js';
import { View } from '../js/view.js';

/** A canvas stand-in that keeps the ball positions of the latest repaint. */
function fakeCanvas() {
  const canvas = { width: 0, height: 0, style: {}, balls: [] };
  const context = {
    canvas,
    fillRect(x, y, w, h) { if (w === canvas.width && h === canvas.height) canvas.balls = []; },
    drawImage(image, sx, sy, sw, sh, x, y) {
      canvas.source = image;
      canvas.balls.push([x, y]);
    },
  };
  canvas.getContext = () => context;
  return canvas;
}

/** A view on fake browser APIs. `run` plays frames until the view goes idle. */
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
  const run = () => {
    while (frame) {
      const callback = frame;
      frame = null;
      now += 1000 / 60;
      callback(now);
    }
  };

  const canvas = fakeCanvas();
  const view = new View(canvas, { clientWidth: 41, clientHeight: 81 });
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

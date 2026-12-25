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
    drawImage(image, sx, sy, sw, sh, x, y) { canvas.balls.push([x, y]); },
  };
  canvas.getContext = () => context;
  return canvas;
}

test('the last repaint of a turn shows every ball at rest', async (t) => {
  let now = 0;
  let frame = null;
  t.mock.method(performance, 'now', () => now);
  Object.assign(globalThis, {
    devicePixelRatio: 1,
    ResizeObserver: class { observe() {} },
    Image: class { height = 160; async decode() {} },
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
  view.setBoard({ width: 1, height: 2, cells: [0, NONE] });
  await view.setTheme('theme.png');
  run();
  assert.deepEqual(canvas.balls, [[1, 1]]);

  for (let delay = 0; delay < 62; delay += 5) {
    now += delay;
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

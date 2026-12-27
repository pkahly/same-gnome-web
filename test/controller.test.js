import test from 'node:test';
import assert from 'node:assert/strict';
import { Controller } from '../js/controller.js';
import { NONE, SIZES } from '../js/game.js';

const { width, height } = SIZES.small;

/** A saved small game whose bottom row starts with the given colours. */
function savedGame(...bottom) {
  const cells = Array(width * height).fill(NONE);
  bottom.forEach((colour, x) => { cells[(height - 1) * width + x] = colour; });
  return { size: 'small', score: 5, width, height, cells };
}

/** A started controller with fakes. Client coordinates equal cell coordinates. */
function setUp({ game = null, scores = null, portrait = false, classic = false, continuous = false, colours = null } = {}) {
  const data = { game, scores };
  const log = { message: '', gameOvers: [], scored: [], shown: null };
  const view = {
    turn: null,
    selection: [],
    cursor: null,
    get animating() { return this.turn !== null; },
    cellAt: (x, y) => ({ x, y }),
    setBoard(board) { this.board = board; this.turn = null; this.selection = []; },
    setSelection(group) { this.selection = group; },
    setCursor(cell) { this.cursor = cell; },
    playTurn(turn) { this.turn = turn; this.selection = []; },
    finish() {
      const { turn } = this;
      this.turn = null;
      turn?.done();
    },
  };
  const controller = new Controller({
    view,
    storage: {
      load: (key, fallback) => data[key] ?? fallback,
      save: (key, value) => { data[key] = JSON.parse(JSON.stringify(value)); },
    },
    settings: { size: 'small', classic, continuous, colours },
    ui: {
      isPortrait: () => portrait,
      setMessage: (text) => { log.message = text; },
      refresh: () => {
        const { canUndo, canRedo, game: { score } } = controller;
        log.shown = { score, canUndo, canRedo };
      },
      scored: (points, group) => log.scored.push([points, group.length]),
      gameOver: (place) => log.gameOvers.push(place),
    },
  });
  controller.start();
  const y = height - 1;
  return {
    controller, view, data, log,
    hover: (x) => controller.hover(x, y, true),
    click: (x) => { controller.hover(x, y, true); controller.press(x, y, true); },
    tap: (x) => controller.press(x, y, false),
  };
}

test('start restores a saved game', () => {
  const { controller, view } = setUp({ game: savedGame(0, 0, 1) });
  assert.equal(controller.game.score, 5);
  assert.equal(view.board, controller.game.board);
});

test('start without a saved game creates and saves one', () => {
  const { controller, data } = setUp({ portrait: true });
  assert.deepEqual([controller.game.board.width, controller.game.board.height], [height, width]);
  assert.deepEqual(data.game.cells, controller.game.board.cells);
});

test('hovering selects a group and reports its points', () => {
  const { hover, view, log } = setUp({ game: savedGame(0, 0, 0, 1, 1, 2) });
  hover(0);
  assert.equal(view.selection.length, 3);
  assert.equal(log.message, '1 point');
  hover(3);
  assert.equal(log.message, 'No points');
  hover(5);
  assert.deepEqual([view.selection, log.message], [[], '']);
});

test('leaving the board clears the selection', () => {
  const { controller, hover, view, log } = setUp({ game: savedGame(0, 0, 0) });
  hover(0);
  controller.leave();
  assert.deepEqual([view.selection, log.message], [[], '']);
});

test('a mouse removes a hovered group on the first click', () => {
  const { click, view } = setUp({ game: savedGame(0, 0, 1, 1) });
  click(0);
  assert.equal(view.animating, true);
});

test('touch selects on the first tap and removes on the second', () => {
  const { tap, view } = setUp({ game: savedGame(0, 0, 1, 1) });
  tap(0);
  assert.deepEqual([view.selection.length, view.animating], [2, false]);
  tap(1);
  assert.equal(view.animating, true);
});

test('the keyboard cursor starts at the origin, wraps and selects', () => {
  const { controller, view } = setUp({ game: savedGame(0, 0, 1) });
  controller.moveCursor(0, -1);
  assert.deepEqual(view.cursor, { x: 0, y: 0 });
  controller.moveCursor(0, -1);
  assert.deepEqual(view.cursor, { x: 0, y: height - 1 });
  assert.equal(view.selection.length, 2);
  controller.removeSelection();
  assert.equal(view.animating, true);
});

test('pointing hides the keyboard cursor', () => {
  const { controller, view, hover } = setUp({ game: savedGame(0, 0, 1) });
  controller.moveCursor(0, 0);
  hover(0);
  assert.equal(view.cursor, null);
});

test('input during an animation does not select or remove', () => {
  const { click, view } = setUp({ game: savedGame(0, 0, 1, 1) });
  click(0);
  const { turn } = view;
  click(2);
  assert.equal(view.turn, turn);
  assert.deepEqual(view.selection, []);
});

test('the group under the mouse is selected after a turn', () => {
  const { click, view } = setUp({ game: savedGame(0, 0, 1, 1) });
  click(0);
  view.finish();
  assert.equal(view.selection.length, 2);
});

test('undo during an animation cancels it and restores the board', () => {
  const { controller, click, view, data } = setUp({ game: savedGame(0, 0, 1, 1) });
  const { board } = controller.game;
  click(0);
  controller.undo();
  assert.equal(view.animating, false);
  assert.equal(view.board, board);
  assert.deepEqual(data.game.cells, board.cells);
  controller.redo();
  assert.notEqual(view.board, board);
});

test('the last move records a score, clears the save and ends the game', () => {
  const { click, view, data, log } = setUp({ game: savedGame(0, 0, 1) });
  click(0);
  assert.equal(data.game, null);
  assert.deepEqual(data.scores.small.map((s) => s.score), [5]);
  assert.deepEqual(log.gameOvers, []);
  view.finish();
  assert.deepEqual(log.gameOvers, [1]);
});

test('malformed stored scores do not stop the game from ending', () => {
  const { click, view, log } = setUp({ game: savedGame(0, 0, 1), scores: { small: 'junk' } });
  click(0);
  view.finish();
  assert.deepEqual(log.gameOvers, [1]);
});

test('clearing the board announces the bonus', () => {
  const { click, log } = setUp({ game: savedGame(0, 0) });
  click(0);
  assert.match(log.message, /1000 point bonus/);
});

test('undo after the last move does not interrupt the end of the game', () => {
  const { controller, click, view, data, log } = setUp({ game: savedGame(0, 0, 1) });
  click(0);
  controller.undo();
  assert.equal(data.game, null);
  view.finish();
  assert.deepEqual(log.gameOvers, [1]);
});

test('redo with nothing to redo does not interrupt an animation', () => {
  const { controller, click, view } = setUp({ game: savedGame(0, 0, 1, 1) });
  click(0);
  controller.redo();
  assert.equal(view.animating, true);
});

test('the page shows the score and undo state after every step', () => {
  const { controller, click, log } = setUp({ game: savedGame(0, 0, 0, 1, 1) });
  assert.deepEqual(log.shown, { score: 5, canUndo: false, canRedo: false });
  click(0);
  assert.deepEqual(log.shown, { score: 6, canUndo: true, canRedo: false });
  controller.undo();
  assert.deepEqual(log.shown, { score: 5, canUndo: false, canRedo: true });
  controller.redo();
  assert.deepEqual(log.shown, { score: 6, canUndo: true, canRedo: false });
});

test('the group under the mouse is selected after undo', () => {
  const { controller, click, view } = setUp({ game: savedGame(0, 0, 1, 1) });
  click(0);
  controller.undo();
  assert.equal(view.selection.length, 2);
});

test('nothing is selected after a turn once the mouse has left', () => {
  const { controller, click, view, log } = setUp({ game: savedGame(0, 0, 1, 1) });
  click(0);
  controller.leave();
  view.finish();
  assert.deepEqual([view.selection, log.message], [[], '']);
});

test('a turn follows the animation speed setting', () => {
  for (const classic of [false, true]) {
    const { click, view } = setUp({ game: savedGame(0, 0, 1, 1), classic });
    click(0);
    assert.equal(view.turn.fast, !classic);
  }
});

test('a new score keeps the scores of other sizes', () => {
  const medium = [{ score: 9, date: '2026-01-02T03:04:05.000Z' }];
  const { click, data } = setUp({ game: savedGame(0, 0, 1), scores: { medium } });
  click(0);
  assert.deepEqual(data.scores.medium, medium);
  assert.equal(data.scores.small.length, 1);
});

test('a new game hides the keyboard cursor and clears the selection', () => {
  const { controller, hover, view, log } = setUp({ game: savedGame(0, 0, 0) });
  hover(0);
  controller.moveCursor(0, 0);
  controller.moveCursor(0, -1);
  assert.equal(log.message, '1 point');
  controller.newGame();
  assert.deepEqual([view.cursor, view.selection], [null, []]);
  assert.doesNotMatch(log.message, /point/);
});

test('undo brings back a game replaced by a new one, with its history', () => {
  const { controller, click, view, data, log } = setUp({ game: savedGame(0, 0, 0, 1, 1) });
  click(0);
  view.finish();
  const old = controller.game;
  controller.newGame();
  assert.match(log.message, /Undo/);
  assert.equal(log.shown.canUndo, true);
  controller.undo();
  assert.equal(controller.game, old);
  assert.equal(view.board, old.board);
  assert.deepEqual(data.game.cells, old.board.cells);
  assert.deepEqual(log.shown, { score: 6, canUndo: true, canRedo: false });
});

test('a move in the new game gives up the replaced one', () => {
  const { controller, view } = setUp({ game: savedGame(0, 0, 1, 1) });
  controller.newGame();
  const { game } = controller;
  const { board } = game;
  for (let y = 0; y < board.height && !view.animating; y++)
    for (let x = 0; x < board.width && !view.animating; x++) {
      controller.hover(x, y, true);
      controller.removeSelection();
    }
  view.finish();
  controller.undo();
  assert.equal(controller.game, game);
  assert.equal(controller.canUndo, false);
});

test('a finished game cannot be brought back', () => {
  const { controller, click, view, log } = setUp({ game: savedGame(0, 0, 1) });
  click(0);
  view.finish();
  controller.newGame();
  assert.equal(controller.canUndo, false);
  assert.equal(log.message, '');
});

test('a first tap says how to remove the group', () => {
  const { tap, log } = setUp({ game: savedGame(0, 0, 0, 1) });
  tap(0);
  assert.equal(log.message, '1 point · tap again to remove');
  tap(3);
  assert.equal(log.message, '');
});

test('a turn reports the points it scored', () => {
  const { click, log } = setUp({ game: savedGame(0, 0, 0, 1, 1) });
  click(0);
  assert.deepEqual(log.scored, [[1, 3]]);
});

const continuousGame = (...bottom) => ({ ...savedGame(...bottom), continuous: true });

test('a new game follows the continuous setting', () => {
  for (const continuous of [false, true])
    assert.equal(setUp({ continuous }).controller.game.continuous, continuous);
});

test('a new game records the score of a continuous one, and undo takes it back', () => {
  const small = [{ score: 9, date: '2026-01-02T03:04:05.000Z' }];
  const { controller, data } = setUp({ game: continuousGame(0, 0, 1), scores: { small } });
  controller.newGame();
  assert.deepEqual(data.scores['small-continuous'].map((s) => s.score), [5]);
  assert.deepEqual(data.scores.small, small);
  controller.undo();
  assert.equal(controller.game.score, 5);
  assert.deepEqual(data.scores, { small });
  controller.newGame();
  assert.equal(data.scores['small-continuous'].length, 1);
});

test('undoing back to a second new game keeps earlier scores', () => {
  const { controller, data } = setUp({ game: continuousGame(0, 0, 1), continuous: true });
  controller.newGame();
  controller.newGame();
  controller.undo();
  assert.deepEqual(data.scores['small-continuous'].map((s) => s.score), [5]);
});

test('a new game does not record a continuous game without points', () => {
  const { controller, data } = setUp({ game: { ...continuousGame(0, 0, 1), score: 0 } });
  controller.newGame();
  assert.equal(data.scores, null);
});

test('a new game does not record an unfinished standard one', () => {
  const { controller, data } = setUp({ game: savedGame(0, 0, 1) });
  controller.newGame();
  assert.equal(data.scores, null);
});

test('a new game follows the setting for colours', () => {
  assert.equal(setUp().controller.game.colours, 3);
  assert.equal(setUp({ colours: 7 }).controller.game.colours, 7);
});

test('a score is recorded for the number of colours', () => {
  const { click, data } = setUp({ game: { ...savedGame(0, 0, 1), colours: 6 } });
  click(0);
  assert.deepEqual(Object.keys(data.scores), ['small-6']);
});

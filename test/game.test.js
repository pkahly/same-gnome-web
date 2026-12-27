import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Game, MAX_COLOURS, MIN_COLOURS, NONE, SIZES, collapse, findGroup, hasMoves, newBoard, scoreFor,
} from '../js/game.js';

/** Build a board from rows of digits, with '_' for empty cells. */
function board(...rows) {
  return {
    width: rows[0].length,
    height: rows.length,
    cells: [...rows.join('')].map((c) => (c === '_' ? NONE : Number(c))),
  };
}

function game(...rows) {
  return new Game('small', board(...rows));
}

const sorted = (group) => [...group].sort((a, b) => a - b);

test('sizes match the original game', () => {
  assert.deepEqual(SIZES.small, { label: 'Small', width: 15, height: 10, colours: 3 });
  assert.deepEqual(SIZES.medium, { label: 'Medium', width: 30, height: 20, colours: 4 });
  assert.deepEqual(SIZES.large, { label: 'Large', width: 45, height: 30, colours: 4 });
});

test('the tiny size has fewer cells than the small one', () => {
  assert.deepEqual(SIZES.tiny, { label: 'Tiny', width: 12, height: 8, colours: 3 });
  assert.equal(Object.keys(SIZES)[0], 'tiny');
});

test('a group of n scores (n - 2)^2', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 9, 34].map(scoreFor), [0, 0, 0, 1, 4, 49, 1024]);
});

test('a new board has equal numbers of each colour', () => {
  for (const { width, height, colours } of Object.values(SIZES)) {
    const { cells } = newBoard(width, height, colours);
    assert.equal(cells.length, width * height);
    const counts = Array(colours).fill(0);
    for (const c of cells) counts[c]++;
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, String(counts));
  }
});

test('a new board is shuffled by the supplied random source', () => {
  const lowest = newBoard(4, 3, 3, () => 0);
  assert.deepEqual(lowest, newBoard(4, 3, 3, () => 0));
  assert.notDeepEqual(lowest, newBoard(4, 3, 3, () => 0.999));
});

test('a portrait game swaps width and height', () => {
  const g = Game.create('medium', true);
  assert.deepEqual([g.board.width, g.board.height], [20, 30]);
});

test('a group contains orthogonally connected cells of one colour', () => {
  const b = board(
    '010',
    '001',
    '110',
  );
  assert.deepEqual(sorted(findGroup(b, 0, 0)), [0, 3, 4]);
  assert.deepEqual(sorted(findGroup(b, 2, 0)), [2]);
});

test('a group does not wrap around board edges', () => {
  const b = board('001', '100');
  assert.deepEqual(findGroup(b, 2, 0), [2]);
  assert.deepEqual(findGroup(b, 0, 1), [3]);
});

test('an empty cell has no group', () => {
  assert.deepEqual(findGroup(board('_1'), 0, 0), []);
});

test('collapse drops balls into gaps', () => {
  const { board: after } = collapse(board(
    '01',
    '_0',
    '1_',
    '_1',
  ));
  assert.deepEqual(after, board(
    '__',
    '_1',
    '00',
    '11',
  ));
});

test('collapse closes every empty column leftward', () => {
  const { board: after } = collapse(board(
    '_0__1',
    '_1__0',
  ));
  assert.deepEqual(after, board(
    '01___',
    '10___',
  ));
});

test('collapse reports where every ball travels', () => {
  const { moves } = collapse(board(
    '_1',
    '_0',
    '__',
  ));
  assert.deepEqual(moves.sort((a, b) => a.colour - b.colour), [
    { colour: 0, fromX: 1, toX: 0, fromY: 1, toY: 2 },
    { colour: 1, fromX: 1, toX: 0, fromY: 0, toY: 1 },
  ]);
});

test('moves are available only while two neighbours match', () => {
  assert.equal(hasMoves(board('01', '10')), false);
  assert.equal(hasMoves(board('00', '12')), true);
  assert.equal(hasMoves(board('01', '02')), true);
  assert.equal(hasMoves(board('__', '__')), false);
  assert.equal(hasMoves(board('01', '12')), false);
});

test('removing a group updates the board and score', () => {
  const g = game('0120', '0012');
  g.remove(findGroup(g.board, 0, 0));
  assert.equal(g.score, 1);
  // Column 0 empties, so everything slides left.
  assert.deepEqual(g.board, board('_20_', '112_'));
  assert.equal(g.over, false);
});

test('removing a group returns the moves of the remaining balls', () => {
  const g = game('001');
  assert.deepEqual(g.remove([0, 1]), [{ colour: 1, fromX: 2, toX: 0, fromY: 0, toY: 0 }]);
});

test('single balls cannot be removed', () => {
  const g = game('011');
  assert.equal(g.remove(findGroup(g.board, 0, 0)), null);
  assert.deepEqual(g.board, board('011'));
});

test('clearing the board earns 1000 points and ends the game', () => {
  const g = game('000');
  g.remove(findGroup(g.board, 0, 0));
  assert.equal(g.score, 1001);
  assert.equal(g.cleared, true);
  assert.equal(g.over, true);
});

test('running out of moves ends the game without a bonus', () => {
  const g = game('0012');
  g.remove(findGroup(g.board, 0, 0));
  assert.equal(g.score, 0);
  assert.equal(g.cleared, false);
  assert.equal(g.over, true);
});

test('undo and redo restore the board and score', () => {
  const g = game('00011222');
  const start = g.board;
  assert.deepEqual([g.canUndo, g.canRedo], [false, false]);
  g.remove(findGroup(g.board, 0, 0));
  const after = g.board;
  assert.deepEqual([g.canUndo, g.canRedo], [true, false]);
  g.undo();
  assert.deepEqual([g.board, g.score, g.canUndo, g.canRedo], [start, 0, false, true]);
  g.redo();
  assert.deepEqual([g.board, g.score, g.canUndo, g.canRedo], [after, 1, true, false]);
});

test('a new move discards the redo history', () => {
  const g = game('00011222');
  g.remove(findGroup(g.board, 0, 0));
  g.undo();
  g.remove(findGroup(g.board, 3, 0));
  assert.equal(g.canRedo, false);
});

test('a finished game cannot be undone', () => {
  const g = game('00');
  g.remove(findGroup(g.board, 0, 0));
  assert.equal(g.canUndo, false);
  g.undo();
  assert.equal(g.over, true);
});

test('a game survives a JSON round trip', () => {
  const { width, height } = SIZES.small;
  const g = new Game('small', { width, height, cells: Array(150).fill(1).fill(0, 0, 3) });
  g.remove([0, 1, 2]);
  assert.equal(g.score, 1);
  const restored = Game.fromJSON(JSON.parse(JSON.stringify(g)));
  assert.deepEqual([restored.size, restored.board, restored.score], [g.size, g.board, g.score]);
});

test('invalid saves are rejected', () => {
  const valid = Game.create('small', false).toJSON();
  assert.ok(Game.fromJSON(valid));
  for (const bad of [
    null,
    {},
    'junk',
    { ...valid, size: 'huge' },
    { ...valid, size: 'toString' },
    { ...valid, score: 'x' },
    { ...valid, cells: valid.cells.slice(1) },
    { ...valid, cells: valid.cells.map(() => 9) },
    { ...valid, cells: valid.cells.map(() => NONE) },
    { ...valid, width: 0 },
    ...[null, 'x', 3.5, MIN_COLOURS - 1, MAX_COLOURS + 1].map((colours) => ({ ...valid, colours })),
  ]) assert.equal(Game.fromJSON(bad), null, JSON.stringify(bad)?.slice(0, 60));
});

/** A random source that makes new balls take the given colours in turn, on a three-colour board. */
const drops = (...colours) => () => (colours.shift() + 0.5) / 3;

test('a continuous game refills each column from the top', () => {
  const g = new Game('small', board('12', '00', '21'), 0, true);
  const moves = g.remove([2, 3], drops(2, 1));
  assert.deepEqual(g.board, board('21', '12', '21'));
  assert.deepEqual(moves.filter((m) => m.fromY < 0), [
    { colour: 2, fromX: 0, toX: 0, fromY: -1, toY: 0 },
    { colour: 1, fromX: 1, toX: 1, fromY: -1, toY: 0 },
  ]);
});

test('a continuous game refills an empty column in place', () => {
  const g = new Game('small', board('01', '02'), 0, true);
  const moves = g.remove([0, 2], drops(1, 2));
  assert.deepEqual(g.board, board('21', '12'));
  assert.deepEqual(moves.filter((m) => m.fromX === 0), [
    { colour: 1, fromX: 0, toX: 0, fromY: -1, toY: 1 },
    { colour: 2, fromX: 0, toX: 0, fromY: -2, toY: 0 },
  ]);
  assert.ok(moves.every((m) => m.fromX === m.toX));
});

test('a continuous game keeps a full board in the colours of its size', () => {
  for (const [size, { colours }] of Object.entries(SIZES)) {
    const g = Game.create(size, false, true);
    for (let turn = 0; turn < 20 && !g.over; turn++) {
      const { width, cells } = g.board;
      const group = cells.map((_, i) => findGroup(g.board, i % width, Math.floor(i / width)))
        .find((found) => found.length > 1);
      g.remove(group);
      assert.ok(g.board.cells.every((c) => Number.isInteger(c) && c >= 0 && c < colours));
    }
  }
});

test('redo brings back the same new balls', () => {
  const g = Game.create('small', false, true);
  const { width, cells } = g.board;
  g.remove(cells.map((_, i) => findGroup(g.board, i % width, Math.floor(i / width)))
    .find((found) => found.length > 1));
  const after = g.board;
  g.undo();
  g.redo();
  assert.deepEqual(g.board, after);
});

test('a save keeps its mode, and one without a mode is not continuous', () => {
  for (const continuous of [false, true]) {
    const saved = JSON.parse(JSON.stringify(Game.create('small', false, continuous)));
    assert.equal(Game.fromJSON(saved).continuous, continuous);
  }
  const { continuous, ...old } = Game.create('small', false).toJSON();
  assert.equal(Game.fromJSON(old).continuous, false);
});

test('a game has the colours of its size unless a number is chosen', () => {
  const colours = (g) => [g.colours, new Set(g.board.cells).size];
  assert.deepEqual(colours(Game.create('small', false)), [3, 3]);
  assert.deepEqual(colours(Game.create('medium', false, false, null)), [4, 4]);
  assert.deepEqual(colours(Game.create('tiny', false, false, MAX_COLOURS)), [MAX_COLOURS, MAX_COLOURS]);
});

test('a continuous game refills with all of its chosen colours', () => {
  const g = new Game('small', board('12', '00', '21'), 0, true, 5);
  g.remove([2, 3], () => 0.99);
  assert.deepEqual(g.board, board('44', '12', '21'));
});

test('a save keeps its number of colours, and one without it has those of its size', () => {
  const saved = JSON.parse(JSON.stringify(Game.create('small', false, false, 12)));
  assert.equal(Game.fromJSON(saved).colours, 12);
  const { colours, ...old } = Game.create('medium', false).toJSON();
  assert.equal(Game.fromJSON(old).colours, 4);
});

/* Game rules, ported from upstream/game.c.
 * Copyright (c) 2004 Callum McKenzie. GPL-2.0-or-later. */

export const NONE = -1;

export const SIZES = {
  tiny: { label: 'Tiny', width: 12, height: 8, colours: 3 },
  small: { label: 'Small', width: 15, height: 10, colours: 3 },
  medium: { label: 'Medium', width: 30, height: 20, colours: 4 },
  large: { label: 'Large', width: 45, height: 30, colours: 4 },
};

export const CLEAR_BONUS = 1000;

/** A board is {width, height, cells}, with cells in row order from the top. */
export function newBoard(width, height, colours, random = Math.random) {
  const cells = Array.from({ length: width * height }, (_, i) => i % colours);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  return { width, height, cells };
}

export function scoreFor(count) {
  return count < 3 ? 0 : (count - 2) ** 2;
}

/** Indices of the connected cells sharing a colour with (x, y). */
export function findGroup({ width, height, cells }, x, y) {
  const start = y * width + x;
  const colour = cells[start];
  if (colour === NONE) return [];

  const group = new Set([start]);
  // A Set visits members added during iteration, so this is a flood fill.
  for (const i of group) {
    const cx = i % width;
    if (cx > 0 && cells[i - 1] === colour) group.add(i - 1);
    if (cx < width - 1 && cells[i + 1] === colour) group.add(i + 1);
    if (i >= width && cells[i - width] === colour) group.add(i - width);
    if (i < width * (height - 1) && cells[i + width] === colour) group.add(i + width);
  }
  return [...group];
}

/** Drop balls into gaps, then close empty columns leftward.
 * `moves` lists the start and end position of every remaining ball. */
export function collapse({ width, height, cells }) {
  const after = Array(cells.length).fill(NONE);
  const moves = [];
  let toX = 0;
  for (let fromX = 0; fromX < width; fromX++) {
    let toY = height - 1;
    for (let fromY = height - 1; fromY >= 0; fromY--) {
      const colour = cells[fromY * width + fromX];
      if (colour === NONE) continue;
      after[toY * width + toX] = colour;
      moves.push({ colour, fromX, toX, fromY, toY });
      toY--;
    }
    if (toY < height - 1) toX++;
  }
  return { board: { width, height, cells: after }, moves };
}

const isEmpty = ({ cells }) => cells.every((c) => c === NONE);

export function hasMoves({ width, cells }) {
  return cells.some((colour, i) => colour !== NONE && (
    ((i + 1) % width !== 0 && cells[i + 1] === colour) || cells[i + width] === colour
  ));
}

export class Game {
  #history;
  #position = 0;

  constructor(size, board, score = 0) {
    this.size = size;
    this.#history = [{ board, score }];
  }

  static create(size, portrait) {
    const { width, height, colours } = SIZES[size];
    return new Game(size, portrait
      ? newBoard(height, width, colours)
      : newBoard(width, height, colours));
  }

  get board() { return this.#history[this.#position].board; }
  get score() { return this.#history[this.#position].score; }
  get cleared() { return isEmpty(this.board); }
  get over() { return !hasMoves(this.board); }
  get canUndo() { return this.#position > 0 && !this.over; }
  get canRedo() { return this.#position < this.#history.length - 1; }

  undo() { if (this.canUndo) this.#position--; }
  redo() { if (this.canRedo) this.#position++; }

  /** Remove a group from findGroup(). Returns the moves from collapse(), or null if it is too small. */
  remove(group) {
    if (group.length < 2) return null;
    const cells = [...this.board.cells];
    for (const i of group) cells[i] = NONE;

    const { board, moves } = collapse({ ...this.board, cells });
    const bonus = isEmpty(board) ? CLEAR_BONUS : 0;
    const score = this.score + scoreFor(group.length) + bonus;
    this.#history.splice(++this.#position, Infinity, { board, score });
    return moves;
  }

  toJSON() {
    return { size: this.size, score: this.score, ...this.board };
  }

  /** Restore a saved game, or return null if the data is not a playable game. */
  static fromJSON(data) {
    const { size, score, width, height, cells } = data ?? {};
    if (!Object.hasOwn(SIZES, size) || !Number.isInteger(score)) return null;

    const spec = SIZES[size];
    const fits = (width === spec.width && height === spec.height)
      || (width === spec.height && height === spec.width);
    if (!fits || !Array.isArray(cells) || cells.length !== width * height) return null;
    if (!cells.every((c) => Number.isInteger(c) && c >= NONE && c < spec.colours)) return null;

    const game = new Game(size, { width, height, cells }, score);
    return game.over ? null : game;
  }
}

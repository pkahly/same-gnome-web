/* Game flow, ported from upstream/ui.c and upstream/input.c.
 * Copyright (c) 2004 Callum McKenzie. GPL-2.0-or-later. */
import { CLEAR_BONUS, Game, findGroup, scoreFor } from './game.js';
import { addScore, scoresFor } from './scores.js';

function pointsMessage(count) {
  if (count < 2) return '';
  if (count === 2) return 'No points';
  const points = scoreFor(count);
  return points === 1 ? '1 point' : `${points} points`;
}

/** Connects the game to its view, storage and surrounding page.
 * `ui` provides isPortrait(), setMessage(text), refresh() and gameOver(place). */
export class Controller {
  #view;
  #storage;
  #settings;
  #ui;
  #game = null;
  #selection = [];
  #cursor = null;
  #mouse = null;

  constructor({ view, storage, settings, ui }) {
    this.#view = view;
    this.#storage = storage;
    this.#settings = settings;
    this.#ui = ui;
  }

  get game() { return this.#game; }

  /** Resume the saved game, or begin a new one. */
  start() {
    this.#game = Game.fromJSON(this.#storage.load('game', null));
    if (this.#game) this.#showBoard();
    else this.newGame();
  }

  newGame() {
    this.#game = Game.create(this.#settings.size, this.#ui.isPortrait());
    this.#storage.save('game', this.#game);
    this.#setCursor(null);
    this.#showBoard();
  }

  undo() {
    if (!this.#game.canUndo) return;
    this.#game.undo();
    this.#showStep();
  }

  redo() {
    if (!this.#game.canRedo) return;
    this.#game.redo();
    this.#showStep();
  }

  hover(clientX, clientY, isMouse) {
    const cell = this.#point(clientX, clientY, isMouse);
    if (!this.#view.animating) this.#select(cell);
  }

  /** A mouse has already selected by hovering, so it removes on the first press;
   * touch selects on the first tap and removes on the second. */
  press(clientX, clientY, isMouse) {
    const cell = this.#point(clientX, clientY, isMouse);
    if (!this.#view.animating && !this.#select(cell)) this.removeSelection();
  }

  /** The mouse has left the board. */
  leave() {
    this.#mouse = null;
    if (this.#view.animating) return;
    this.#selection = [];
    this.#view.setSelection([]);
    this.#ui.setMessage('');
  }

  /** Move the keyboard cursor, wrapping at the edges, or show it if hidden. */
  moveCursor(dx, dy) {
    const { width, height } = this.#game.board;
    this.#setCursor(this.#cursor
      ? { x: (this.#cursor.x + dx + width) % width, y: (this.#cursor.y + dy + height) % height }
      : { x: 0, y: 0 });
    if (!this.#view.animating) this.#select(this.#cursor);
  }

  removeSelection() {
    if (this.#view.animating) return;
    const game = this.#game;
    const removed = this.#selection;
    const moves = game.remove(removed);
    if (!moves) return;

    this.#selection = [];
    this.#ui.refresh();
    this.#storage.save('game', game.over ? null : game);
    const place = game.over ? this.#recordScore() : 0;
    if (game.cleared) this.#ui.setMessage(`${CLEAR_BONUS} point bonus for clearing the board!`);

    this.#view.playTurn({
      removed,
      moves,
      board: game.board,
      fast: this.#settings.fast,
      done: () => {
        if (game.over) {
          this.#ui.gameOver(place);
          return;
        }
        this.#ui.setMessage('');
        this.#reselect();
      },
    });
  }

  #point(clientX, clientY, isMouse) {
    this.#mouse = isMouse ? { clientX, clientY } : null;
    if (this.#cursor) this.#setCursor(null);
    return this.#view.cellAt(clientX, clientY);
  }

  #setCursor(cell) {
    this.#cursor = cell;
    this.#view.setCursor(cell);
  }

  /** Select the group at a cell. Returns false if that cell was already selected. */
  #select({ x, y }) {
    const { board } = this.#game;
    if (this.#selection.includes(y * board.width + x)) return false;
    this.#selection = findGroup(board, x, y);
    this.#view.setSelection(this.#selection.length > 1 ? this.#selection : []);
    this.#ui.setMessage(pointsMessage(this.#selection.length));
    return true;
  }

  /** Select whatever the keyboard cursor or mouse is resting on. */
  #reselect() {
    const cell = this.#cursor
      ?? (this.#mouse && this.#view.cellAt(this.#mouse.clientX, this.#mouse.clientY));
    if (cell) this.#select(cell);
  }

  /** Show the current board at rest with nothing selected. */
  #showBoard() {
    this.#selection = [];
    this.#ui.setMessage('');
    this.#view.setBoard(this.#game.board);
    this.#ui.refresh();
  }

  #showStep() {
    this.#showBoard();
    this.#storage.save('game', this.#game);
    this.#reselect();
  }

  #recordScore() {
    const { size, score } = this.#game;
    const all = this.#storage.load('scores', {});
    const { scores, place } = addScore(scoresFor(all, size), score, new Date().toISOString());
    this.#storage.save('scores', { ...all, [size]: scores });
    return place;
  }
}

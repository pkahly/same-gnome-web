/* Game flow, ported from upstream/ui.c and upstream/input.c.
 * Copyright (c) 2004 Callum McKenzie. GPL-2.0-or-later. */
import { CLEAR_BONUS, Game, findGroup, scoreFor } from './game.js';
import { addScore, scoresFor, tableFor } from './scores.js';

function pointsMessage(count) {
  if (count < 2) return '';
  if (count === 2) return 'No points';
  const points = scoreFor(count);
  return points === 1 ? '1 point' : `${points} points`;
}

/** Connects the game to its view, storage and surrounding page.
 * `ui` provides isPortrait(), setMessage(text), refresh(), scored(points, group) and gameOver(place). */
export class Controller {
  #view;
  #storage;
  #settings;
  #ui;
  /** Set by start().
   * @type {Game} */
  #game;
  /** The unfinished game that a new one replaced and the stored scores before that,
   * until the first move.
   * @type {{ game: Game, scores: any } | null} */
  #replaced = null;
  #selection = [];
  /** @type {{ x: number, y: number } | null} */
  #cursor = null;
  /** @type {{ clientX: number, clientY: number } | null} */
  #mouse = null;

  constructor({ view, storage, settings, ui }) {
    this.#view = view;
    this.#storage = storage;
    this.#settings = settings;
    this.#ui = ui;
  }

  get game() { return this.#game; }
  get canUndo() { return this.#game.canUndo || this.#replaced !== null; }
  get canRedo() { return this.#game.canRedo; }

  /** Resume the saved game, or begin a new one. */
  start() {
    const saved = Game.fromJSON(this.#storage.load('game', null));
    if (saved) {
      this.#game = saved;
      this.#showBoard();
    } else {
      this.newGame();
    }
  }

  /** Begin a new game. Undo brings back an unfinished one.
   * A continuous game rarely runs out of moves, so its score is recorded here. */
  newGame() {
    const old = this.#game;
    this.#replaced = old && !old.over ? { game: old, scores: this.#storage.load('scores', null) } : null;
    if (this.#replaced && old.continuous && old.score > 0) this.#recordScore();
    const { size, continuous, colours } = this.#settings;
    this.#game = Game.create(size, this.#ui.isPortrait(), continuous, colours);
    this.#storage.save('game', this.#game);
    this.#setCursor(null);
    this.#showBoard();
    if (this.#replaced) this.#ui.setMessage('New game started. Undo to go back.');
  }

  undo() {
    if (!this.canUndo) return;
    if (this.#game.canUndo) {
      this.#game.undo();
    } else if (this.#replaced) {
      this.#game = this.#replaced.game;
      this.#storage.save('scores', this.#replaced.scores);
      this.#replaced = null;
      this.#setCursor(null);
    }
    this.#showStep();
  }

  redo() {
    if (!this.canRedo) return;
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
    if (!this.#view.animating && !this.#select(cell, isMouse ? '' : ' · tap again to remove'))
      this.removeSelection();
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
    const cell = this.#cursor
      ? { x: (this.#cursor.x + dx + width) % width, y: (this.#cursor.y + dy + height) % height }
      : { x: 0, y: 0 };
    this.#setCursor(cell);
    if (!this.#view.animating) this.#select(cell);
  }

  removeSelection() {
    if (this.#view.animating) return;
    const game = this.#game;
    const removed = this.#selection;
    const { score } = game;
    const moves = game.remove(removed);
    if (!moves) return;

    this.#replaced = null;
    this.#selection = [];
    this.#ui.refresh();
    this.#ui.scored(game.score - score, removed);
    this.#storage.save('game', game.over ? null : game);
    const place = game.over ? this.#recordScore() : 0;
    if (game.cleared) this.#ui.setMessage(`${CLEAR_BONUS} point bonus for clearing the board!`);

    this.#view.playTurn({
      removed,
      moves,
      board: game.board,
      fast: !this.#settings.classic,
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

  /** Select the group at a cell and show its points, followed by `hint`.
   * Returns false if that cell was already selected. */
  #select({ x, y }, hint = '') {
    const { board } = this.#game;
    if (this.#selection.includes(y * board.width + x)) return false;
    this.#selection = findGroup(board, x, y);
    this.#view.setSelection(this.#selection.length > 1 ? this.#selection : []);
    const points = pointsMessage(this.#selection.length);
    this.#ui.setMessage(points && points + hint);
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
    const { size, continuous, colours, score } = this.#game;
    const table = tableFor(size, continuous, colours);
    const all = this.#storage.load('scores', {});
    const { scores, place } = addScore(scoresFor(all, table), score, new Date().toISOString());
    this.#storage.save('scores', { ...all, [table]: scores });
    return place;
  }
}

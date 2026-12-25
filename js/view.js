/* Canvas rendering, ported from upstream/drawing.c.
 * Copyright (c) 2004 Callum McKenzie. GPL-2.0-or-later. */
import { NONE } from './game.js';
import { FADE_FRAMES, TICK, Timeline } from './timeline.js';

const SPIN_FRAMES = 16;
const COLOURS = 4;
const SPIN_BACK_FROM = 4;

const BACKGROUND = 0x10;
const GRID = '#505050';
const CURSOR = '#ffb746';

const grey = (level) => `rgb(${level} ${level} ${level})`;

export class View {
  #canvas;
  #ctx;
  #container;
  #sheet = null;
  #tiles = null;
  #tile = 0;
  #board = null;
  #turn = null;
  #spin = null;
  #unwinding = [];
  #cursor = null;
  #frameRequest = 0;
  #lastSpinTick = -1;

  constructor(canvas, container) {
    this.#canvas = canvas;
    this.#ctx = canvas.getContext('2d');
    this.#container = container;
    new ResizeObserver(() => this.#layout()).observe(container);
  }

  get animating() { return this.#turn !== null; }

  async setTheme(url) {
    const sheet = new Image();
    sheet.src = url;
    await sheet.decode();
    this.#sheet = sheet;
    this.#tiles = null;
    this.#invalidate();
  }

  /** Show a board at rest, cancelling any animation. */
  setBoard(board) {
    this.#board = board;
    this.#turn = null;
    this.#spin = null;
    this.#unwinding = [];
    this.#layout();
  }

  setCursor(cell) {
    this.#cursor = cell;
    this.#invalidate();
  }

  /** Spin a group of cells; an empty group stops the current one. */
  setSelection(group) {
    const now = performance.now();
    if (this.#spin) {
      const frame = Math.floor((now - this.#spin.start) / TICK) % SPIN_FRAMES;
      this.#unwinding.push({ cells: this.#spin.cells, from: Math.min(frame, SPIN_BACK_FROM), start: now });
    }
    this.#spin = group.length ? { cells: new Set(group), start: now } : null;
    this.#invalidate();
  }

  /** Animate a turn, then show `board` and call `done`. */
  playTurn({ removed, moves, board, fast, done }) {
    this.#spin = null;
    this.#unwinding = [];
    this.#turn = { removed, moves, board, done, timeline: new Timeline(moves, fast), start: performance.now() };
    this.#invalidate();
  }

  /** The cell under a client coordinate, clamped to the board. */
  cellAt(clientX, clientY) {
    const rect = this.#canvas.getBoundingClientRect();
    const { width, height } = this.#board;
    const clamp = (value, max) => Math.min(Math.max(Math.floor(value), 0), max - 1);
    return {
      x: clamp((clientX - rect.left) / rect.width * width, width),
      y: clamp((clientY - rect.top) / rect.height * height, height),
    };
  }

  #layout() {
    if (!this.#board) return;
    const { width, height } = this.#board;
    const { clientWidth, clientHeight } = this.#container;
    const ratio = devicePixelRatio;
    // Tiles are whole device pixels; one extra pixel closes the grid.
    const tile = Math.max(2, Math.floor(Math.min(
      (clientWidth * ratio - 1) / width,
      (clientHeight * ratio - 1) / height,
    )));
    if (tile !== this.#tile) {
      this.#tile = tile;
      this.#tiles = null;
    }
    this.#canvas.width = width * tile + 1;
    this.#canvas.height = height * tile + 1;
    this.#canvas.style.width = `${this.#canvas.width / ratio}px`;
    this.#canvas.style.height = `${this.#canvas.height / ratio}px`;
    // Resizing clears the canvas, so repaint before the browser does.
    this.#draw(performance.now());
    this.#invalidate();
  }

  /** Scale the sheet once per tile size, tile by tile so neighbours don't bleed. */
  #scaledTiles() {
    if (!this.#tiles) {
      const size = this.#tile - 1;
      const source = this.#sheet.height / COLOURS;
      const tiles = document.createElement('canvas');
      tiles.width = size * SPIN_FRAMES;
      tiles.height = size * COLOURS;
      const ctx = tiles.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      for (let row = 0; row < COLOURS; row++)
        for (let col = 0; col < SPIN_FRAMES; col++)
          ctx.drawImage(this.#sheet, col * source, row * source, source, source,
            col * size, row * size, size, size);
      this.#tiles = tiles;
    }
    return this.#tiles;
  }

  #invalidate() {
    this.#lastSpinTick = -1;
    this.#frameRequest ||= requestAnimationFrame((now) => this.#onFrame(now));
  }

  #onFrame(now) {
    this.#frameRequest = 0;
    let done = null;
    if (this.#turn && now - this.#turn.start >= this.#turn.timeline.end) {
      ({ board: this.#board, done } = this.#turn);
      this.#turn = null;
    }
    this.#unwinding = this.#unwinding.filter((u) => now - u.start < u.from * TICK);

    // Spinning changes only once per tick, so skip identical frames.
    const spinTick = Math.floor(now / TICK);
    if (this.#turn || spinTick !== this.#lastSpinTick) {
      this.#draw(now);
      this.#lastSpinTick = spinTick;
    }
    if (this.#turn || this.#spin || this.#unwinding.length)
      this.#frameRequest = requestAnimationFrame((next) => this.#onFrame(next));
    done?.();
  }

  #spinFrame(index, now) {
    if (this.#spin?.cells.has(index))
      return Math.max(0, Math.floor((now - this.#spin.start) / TICK)) % SPIN_FRAMES;
    const unwinding = this.#unwinding.findLast((u) => u.cells.has(index));
    return unwinding
      ? Math.max(0, unwinding.from - Math.max(0, Math.floor((now - unwinding.start) / TICK)))
      : 0;
  }

  #draw(now) {
    const { width, height, cells } = this.#board;
    const ctx = this.#ctx;
    const tile = this.#tile;

    ctx.fillStyle = grey(BACKGROUND);
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.fillStyle = GRID;
    for (let x = 0; x <= width; x++) ctx.fillRect(x * tile, 0, 1, ctx.canvas.height);
    for (let y = 0; y <= height; y++) ctx.fillRect(0, y * tile, ctx.canvas.width, 1);

    if (this.#sheet) {
      const tiles = this.#scaledTiles();
      const size = tile - 1;
      const ball = (colour, frame, x, y) => ctx.drawImage(tiles,
        frame * size, colour * size, size, size,
        Math.round(x * tile) + 1, Math.round(y * tile) + 1, size, size);

      if (this.#turn) {
        this.#drawTurn(Math.max(0, now - this.#turn.start), ball);
      } else {
        cells.forEach((colour, i) => {
          if (colour !== NONE) ball(colour, this.#spinFrame(i, now), i % width, Math.floor(i / width));
        });
      }
    }

    if (this.#cursor) {
      const { x, y } = this.#cursor;
      const line = Math.max(2, Math.round(tile / 16));
      ctx.strokeStyle = CURSOR;
      ctx.lineWidth = line;
      ctx.strokeRect(x * tile + 1 + line / 2, y * tile + 1 + line / 2, tile - 1 - line, tile - 1 - line);
    }
  }

  #drawTurn(elapsed, ball) {
    const { removed, moves, timeline } = this.#turn;
    if (elapsed < timeline.fadeEnd) {
      const { width } = this.#board;
      const frame = Math.floor(elapsed / timeline.fadeEnd * FADE_FRAMES);
      this.#ctx.fillStyle = grey(BACKGROUND + ((0xff - BACKGROUND) >> Math.floor(frame / 2)));
      for (const i of removed)
        this.#ctx.fillRect((i % width) * this.#tile + 1, Math.floor(i / width) * this.#tile + 1,
          this.#tile - 1, this.#tile - 1);
    }
    for (const move of moves) {
      const { x, y } = timeline.position(move, elapsed);
      ball(move.colour, 0, x, y);
    }
  }
}

/* Canvas rendering, ported from upstream/drawing.c.
 * Copyright (c) 2004 Callum McKenzie. GPL-2.0-or-later. */
import { NONE } from './game.js';
import { SPIN_FRAMES, Spinner } from './spinner.js';
import { Timeline } from './timeline.js';

const CURSOR = '#ffb746';
const HIGHLIGHT = 'rgb(255 255 255 / 24%)';

/** Largest tile, in CSS pixels. */
const MAX_TILE = 72;
/** Corner radius and margin, as fractions of a tile. */
const CORNER = 0.24;
const GAP = 0.05;

/**
 * @typedef {import('./game.js').Board} Board
 * @typedef {{ removed: number[], moves: any[], board: Board, done: () => void, timeline: Timeline, start: number }} Turn
 */

const gapFor = (tile) => Math.round(tile * GAP);

export class View {
  #canvas;
  #ctx;
  #container;
  /** @type {HTMLImageElement[] | null} */
  #sheets = null;
  /** @type {number[] | null} */
  #order = null;
  /** @type {HTMLImageElement[] | null} */
  #loading = null;
  /** @type {HTMLCanvasElement | null} */
  #tiles = null;
  #tile = 0;
  /** Set by setBoard(), before the first frame.
   * @type {Board} */
  #board;
  /** @type {Turn | null} */
  #turn = null;
  #spinner = new Spinner();
  #selection = [];
  #reducedMotion;
  #cursor = null;
  #frameRequest = 0;
  #dirty = false;

  /** `reducedMotion` returns whether to skip animation. */
  constructor(canvas, container, reducedMotion = () => false) {
    this.#canvas = canvas;
    this.#ctx = canvas.getContext('2d');
    this.#container = container;
    this.#reducedMotion = reducedMotion;
    new ResizeObserver(() => this.#layout()).observe(container);
  }

  get animating() { return this.#turn !== null; }

  /** Load a theme from sheets of tiles, with a row for each colour and a column for each frame.
   * `order` lists the rows, counted across all sheets, in the order of the colours. A later call supersedes one still loading. */
  async setTheme(urls, order = null) {
    const sheets = urls.map((url) => Object.assign(new Image(), { src: url }));
    this.#loading = sheets;
    try {
      await Promise.all(sheets.map((sheet) => sheet.decode()));
    } catch (error) {
      if (this.#loading === sheets) throw error;
    }
    if (this.#loading !== sheets) return;
    this.#sheets = sheets;
    this.#order = order;
    this.#tiles = null;
    this.#invalidate();
  }

  /** Show a board at rest, cancelling any animation. */
  setBoard(board) {
    this.#board = board;
    this.#turn = null;
    this.#selection = [];
    this.#spinner.stop();
    this.#layout();
  }

  setCursor(cell) {
    this.#cursor = cell;
    this.#invalidate();
  }

  /** Highlight and spin a group of cells; an empty group stops the current one. */
  setSelection(group) {
    this.#selection = group;
    this.#spinner.select(this.#reducedMotion() ? [] : group, performance.now());
    this.#invalidate();
  }

  /** Animate a turn, then show `board` and call `done`. */
  playTurn({ removed, moves, board, fast, done }) {
    this.#spinner.stop();
    this.#selection = [];
    const start = this.#reducedMotion() ? -Infinity : performance.now();
    this.#turn = { removed, moves, board, done, timeline: new Timeline(moves, fast), start };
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

  /** The middle of a group of cells, in client coordinates. */
  centreOf(group) {
    const rect = this.#canvas.getBoundingClientRect();
    const { width, height } = this.#board;
    const mean = (position) => group.reduce((sum, i) => sum + position(i) + 0.5, 0) / group.length;
    return {
      x: rect.left + mean((i) => i % width) / width * rect.width,
      y: rect.top + mean((i) => Math.floor(i / width)) / height * rect.height,
    };
  }

  #layout() {
    if (!this.#board) return;
    const { width, height } = this.#board;
    const { clientWidth, clientHeight } = this.#container;
    const ratio = devicePixelRatio;
    // Tiles are whole device pixels.
    const tile = Math.max(2, Math.floor(Math.min(
      clientWidth * ratio / width,
      clientHeight * ratio / height,
      MAX_TILE * ratio,
    )));
    if (tile !== this.#tile) {
      this.#tile = tile;
      this.#tiles = null;
    }
    this.#canvas.width = width * tile;
    this.#canvas.height = height * tile;
    this.#canvas.style.width = `${this.#canvas.width / ratio}px`;
    this.#canvas.style.height = `${this.#canvas.height / ratio}px`;
    // Resizing clears the canvas, so repaint before the browser does.
    this.#draw(performance.now());
    this.#invalidate();
  }

  /** Combine and scale the sheets once per tile size, tile by tile so neighbours don't bleed. */
  #scaledTiles(sheets) {
    if (!this.#tiles) {
      const size = this.#tile - 2 * gapFor(this.#tile);
      const all = sheets.flatMap((sheet) => {
        const source = sheet.width / SPIN_FRAMES;
        return Array.from({ length: Math.round(sheet.height / source) }, (_, row) => ({ sheet, source, row }));
      });
      const rows = this.#order?.map((i) => all[i]) ?? all;
      const tiles = document.createElement('canvas');
      tiles.width = size * SPIN_FRAMES;
      tiles.height = size * rows.length;
      const ctx = /** @type {CanvasRenderingContext2D} */ (tiles.getContext('2d'));
      ctx.imageSmoothingQuality = 'high';
      rows.forEach(({ sheet, source, row }, colour) => {
        for (let col = 0; col < SPIN_FRAMES; col++)
          ctx.drawImage(sheet, col * source, row * source, source, source,
            col * size, colour * size, size, size);
      });
      this.#tiles = tiles;
    }
    return this.#tiles;
  }

  #invalidate() {
    this.#dirty = true;
    this.#frameRequest ||= requestAnimationFrame((now) => this.#onFrame(now));
  }

  #onFrame(now) {
    this.#frameRequest = 0;
    /** @type {(() => void) | null} */
    let done = null;
    if (this.#turn && now - this.#turn.start >= this.#turn.timeline.end) {
      ({ board: this.#board, done } = this.#turn);
      this.#turn = null;
      this.#dirty = true;
    }

    // Most spinning frames repeat the last one, so skip them.
    const spun = this.#spinner.advance(now);
    if (this.#turn || this.#dirty || spun) {
      this.#draw(now);
      this.#dirty = false;
    }
    if (this.#turn || this.#spinner.active)
      this.#frameRequest = requestAnimationFrame((next) => this.#onFrame(next));
    done?.();
  }

  /** Selected cells share one outline: a corner is rounded where the group turns there. */
  #highlight(ctx, tile) {
    const { width } = this.#board;
    const selected = new Set(this.#selection);
    const radius = tile * CORNER;
    ctx.fillStyle = HIGHLIGHT;
    ctx.beginPath();
    for (const i of selected) {
      const x = i % width;
      const up = selected.has(i - width);
      const down = selected.has(i + width);
      const left = x > 0 && selected.has(i - 1);
      const right = x < width - 1 && selected.has(i + 1);
      const corners = [up || left, up || right, down || right, down || left];
      ctx.roundRect(x * tile, Math.floor(i / width) * tile, tile, tile,
        corners.map((joined) => (joined ? 0 : radius)));
    }
    ctx.fill();
  }

  #draw(now) {
    const { width, cells } = this.#board;
    const ctx = this.#ctx;
    const tile = this.#tile;

    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    if (this.#selection.length) this.#highlight(ctx, tile);

    if (this.#sheets) {
      const tiles = this.#scaledTiles(this.#sheets);
      const gap = gapFor(tile);
      const size = tile - 2 * gap;
      const ball = (colour, frame, x, y, scale = 1) => {
        const inset = gap + size * (1 - scale) / 2;
        ctx.drawImage(tiles, frame * size, colour * size, size, size,
          Math.round(x * tile + inset), Math.round(y * tile + inset), size * scale, size * scale);
      };

      if (this.#turn) {
        this.#drawTurn(this.#turn, Math.max(0, now - this.#turn.start), ball);
      } else {
        cells.forEach((colour, i) => {
          if (colour !== NONE) ball(colour, this.#spinner.frame(i, now), i % width, Math.floor(i / width));
        });
      }
    }

    if (this.#cursor) {
      const { x, y } = this.#cursor;
      const line = Math.max(2, Math.round(tile / 16));
      ctx.strokeStyle = CURSOR;
      ctx.lineWidth = line;
      ctx.strokeRect(x * tile + line / 2, y * tile + line / 2, tile - line, tile - line);
    }
  }

  #drawTurn({ removed, moves, timeline }, elapsed, ball) {
    if (elapsed < timeline.fadeEnd) {
      const { width, cells } = this.#board;
      const left = 1 - elapsed / timeline.fadeEnd;
      this.#ctx.globalAlpha = left;
      for (const i of removed) ball(cells[i], 0, i % width, Math.floor(i / width), left);
      this.#ctx.globalAlpha = 1;
    }
    for (const move of moves) {
      const { x, y } = timeline.position(move, elapsed);
      ball(move.colour, 0, x, y);
    }
  }
}

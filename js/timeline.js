/* Animation timing. The slow timing is derived from animation_timer() in upstream/drawing.c.
 * Copyright (c) 2004 Callum McKenzie. GPL-2.0-or-later. */

/** Length of one animation frame in the original, in milliseconds. */
export const TICK = 62;
const FADE_FRAMES = 8;

const FRAMES_PER_CELL = 16;
const ACCELERATION = 0.4;

const FAST_FADE = 140;
/** Milliseconds the first cell of a fast fall takes. */
const FAST_CELL = 80;

/** Cells travelled after `ms`. A fast fall starts from rest; the original's speed starts at one
 * frame per tick and grows by ACCELERATION. */
export function travelled(ms, fast = false) {
  if (fast) return (ms / FAST_CELL) ** 2;
  const n = ms / TICK;
  return (n + (ACCELERATION / 2) * n * (n - 1)) / FRAMES_PER_CELL;
}

/** Inverse of travelled(). */
export function travelTime(cells, fast = false) {
  if (fast) return FAST_CELL * Math.sqrt(cells);
  const a = ACCELERATION / 2;
  const b = 1 - a;
  return TICK * (Math.sqrt(b * b + 4 * a * FRAMES_PER_CELL * cells) - b) / (2 * a);
}

const longest = (moves, distance) => moves.reduce((max, m) => Math.max(max, distance(m)), 0);

/** Schedule for one turn: the group fades, balls fall, then columns shift left. */
export class Timeline {
  constructor(moves, fast) {
    this.fast = fast;
    this.fadeEnd = fast ? FAST_FADE : FADE_FRAMES * TICK;
    this.fallEnd = this.fadeEnd + travelTime(longest(moves, (m) => m.toY - m.fromY), fast);
    this.end = this.fallEnd + travelTime(longest(moves, (m) => m.fromX - m.toX), fast);
  }

  position({ fromX, toX, fromY, toY }, ms) {
    const fallen = travelled(Math.max(0, ms - this.fadeEnd), this.fast);
    const shifted = travelled(Math.max(0, ms - this.fallEnd), this.fast);
    return { x: Math.max(toX, fromX - shifted), y: Math.min(toY, fromY + fallen) };
  }
}

/* Selection spin timing, derived from animation_timer() in upstream/drawing.c.
 * Copyright (c) 2004 Callum McKenzie. GPL-2.0-or-later. */
import { TICK } from './timeline.js';

export const SPIN_FRAMES = 16;
const SPIN_BACK_FROM = 4;

const ticks = (from, to) => Math.max(0, Math.floor((to - from) / TICK));

/** Tracks the spinning group and any groups still spinning back to rest. */
export class Spinner {
  /** @type {{ cells: Set<number>, start: number } | null} */
  #spin = null;
  #unwinding = [];
  #lastTick = -1;

  get active() { return this.#spin !== null || this.#unwinding.length > 0; }

  /** Spin a group of cells; an empty group only spins back the current one. */
  select(group, now) {
    if (this.#spin) {
      const { cells, start } = this.#spin;
      const from = Math.min(ticks(start, now) % SPIN_FRAMES, SPIN_BACK_FROM);
      this.#unwinding.push({ cells, from, start: now });
    }
    this.#spin = group.length ? { cells: new Set(group), start: now } : null;
  }

  /** Put every ball at rest immediately. */
  stop() {
    this.#spin = null;
    this.#unwinding = [];
  }

  /** Move on to `now`. Returns whether any ball may need redrawing. */
  advance(now) {
    const unwinding = this.#unwinding.filter((u) => now - u.start < u.from * TICK);
    const tick = Math.floor(now / TICK);
    // A spin-back can end between ticks, and its ball must still be drawn at rest.
    const changed = tick !== this.#lastTick || unwinding.length < this.#unwinding.length;
    this.#unwinding = unwinding;
    this.#lastTick = tick;
    return changed;
  }

  /** Animation frame of the ball in a cell; 0 is at rest. */
  frame(index, now) {
    if (this.#spin?.cells.has(index)) return ticks(this.#spin.start, now) % SPIN_FRAMES;
    const unwinding = this.#unwinding.findLast((u) => u.cells.has(index));
    return unwinding ? Math.max(0, unwinding.from - ticks(unwinding.start, now)) : 0;
  }
}

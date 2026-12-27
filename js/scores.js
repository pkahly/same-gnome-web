import { SIZES } from './game.js';

const MAX_SCORES = 10;

/** Insert a score into a descending list. `place` is 1-based, or 0 outside the top ten. */
export function addScore(scores, score, date) {
  const beaten = scores.findIndex((s) => s.score < score);
  const index = beaten === -1 ? scores.length : beaten;
  return {
    scores: scores.toSpliced(index, 0, { score, date }).slice(0, MAX_SCORES),
    place: index < MAX_SCORES ? index + 1 : 0,
  };
}

const isScore = (entry) => Number.isInteger(entry?.score) && !Number.isNaN(Date.parse(entry.date));

/** The key in stored scores for a board size, mode and number of colours, which is left out
 * if it is that of the size, or null. */
export function tableFor(size, continuous, colours = null) {
  const parts = [size];
  if (colours !== null && colours !== SIZES[size].colours) parts.push(colours);
  if (continuous) parts.push('continuous');
  return parts.join('-');
}

/** The valid entries of a table in stored scores, which may be malformed. */
export function scoresFor(stored, table) {
  const scores = stored?.[table];
  return Array.isArray(scores) ? scores.filter(isScore) : [];
}

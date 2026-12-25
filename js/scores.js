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

/** The valid entries for a board size in stored scores, which may be malformed. */
export function scoresFor(stored, size) {
  const scores = stored?.[size];
  return Array.isArray(scores) ? scores.filter(isScore) : [];
}

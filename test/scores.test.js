import test from 'node:test';
import assert from 'node:assert/strict';
import { addScore } from '../js/scores.js';

const list = (...scores) => scores.map((score) => ({ score, date: 'd' }));

test('the first score takes first place', () => {
  assert.deepEqual(addScore([], 5, 'd'), { scores: list(5), place: 1 });
});

test('scores are kept in descending order', () => {
  assert.deepEqual(addScore(list(9, 3), 5, 'd'), { scores: list(9, 5, 3), place: 2 });
});

test('a tie ranks below the older score', () => {
  assert.equal(addScore(list(9, 5, 3), 5, 'd').place, 3);
});

test('only ten scores are kept', () => {
  const full = list(10, 9, 8, 7, 6, 5, 4, 3, 2, 1);
  const good = addScore(full, 11, 'd');
  assert.equal(good.place, 1);
  assert.deepEqual(good.scores, list(11, 10, 9, 8, 7, 6, 5, 4, 3, 2));
  assert.deepEqual(addScore(full, 1, 'd'), { scores: full, place: 0 });
});

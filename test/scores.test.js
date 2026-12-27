import test from 'node:test';
import assert from 'node:assert/strict';
import { addScore, scoresFor, tableFor } from '../js/scores.js';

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

test('stored scores are read by size', () => {
  const small = [{ score: 5, date: '2026-01-02T03:04:05.000Z' }];
  assert.deepEqual(scoresFor({ small }, 'small'), small);
  assert.deepEqual(scoresFor({ small }, 'large'), []);
});

test('malformed stored scores are ignored', () => {
  for (const bad of [null, 'junk', 7, { small: 'junk' }, { small: { score: 1 } }])
    assert.deepEqual(scoresFor(bad, 'small'), [], JSON.stringify(bad));

  const good = { score: 5, date: '2026-01-02T03:04:05.000Z' };
  const small = [null, 3, { score: 'x', date: good.date }, { score: 4, date: 'never' }, { score: 4 }, good];
  assert.deepEqual(scoresFor({ small }, 'small'), [good]);
});

test('continuous games have their own table for each size', () => {
  assert.equal(tableFor('small', false), 'small');
  assert.equal(tableFor('small', true), 'small-continuous');
});

test('a number of colours other than that of the size has its own table', () => {
  assert.equal(tableFor('small', false, 3), 'small');
  assert.equal(tableFor('medium', true, 4), 'medium-continuous');
  assert.equal(tableFor('small', false, 4), 'small-4');
  assert.equal(tableFor('small', true, 12), 'small-12-continuous');
  assert.equal(tableFor('small', false, null), 'small');
});

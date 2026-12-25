import test from 'node:test';
import assert from 'node:assert/strict';
import { load, save } from '../js/storage.js';

function fakeStorage() {
  const data = new Map();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
  };
}

test('values round trip', () => {
  globalThis.localStorage = fakeStorage();
  save('x', { a: 1 });
  assert.deepEqual(load('x', null), { a: 1 });
});

test('missing or corrupt values give the fallback', () => {
  globalThis.localStorage = { getItem: (k) => (k.endsWith('bad') ? '{' : null) };
  assert.equal(load('missing', 7), 7);
  assert.equal(load('bad', 7), 7);
});

test('blocked storage is tolerated', () => {
  const fail = () => { throw new Error('blocked'); };
  globalThis.localStorage = { getItem: fail, setItem: fail };
  assert.equal(load('x', 7), 7);
  assert.doesNotThrow(() => save('x', 1));
});

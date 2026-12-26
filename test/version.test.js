import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { stamp } from '../scripts/version.js';

const root = new URL('../', import.meta.url);
const html = readFileSync(new URL('index.html', root), 'utf8');

test('index.html has the current file versions', () => {
  assert.equal(html, stamp(html), 'run: node scripts/version.js');
});

test('the stylesheet and every script have a version', () => {
  for (const file of ['style.css', ...readdirSync(new URL('js/', root)).map((name) => `js/${name}`)])
    assert.match(html, new RegExp(`"(\\./)?${file.replace('.', '\\.')}\\?v=[0-9a-f]{8}"`), file);
});

test('a version follows the content of its file', () => {
  const old = '<link href="style.css?v=00000000">';
  assert.equal(stamp(old, () => 'a'), stamp(old, () => 'a'));
  assert.notEqual(stamp(old, () => 'a'), stamp(old, () => 'b'));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstPlace, go, place, remember, readScroll } from './state.mjs';
import { foldersOf, treeOf } from './tree.mjs';
import { groupsWith } from './settings.mjs';

const entries = [];
globalThis.history = { pushState: (state) => entries.push(state), replaceState: (state) => { entries[entries.length - 1] = state; } };

test('a tab starts where the address says, then where it was, then where the server says', () => {
  assert.deepEqual(firstPlace('?p=docs%2Fa+b.md', { p: 'old' }, 'start'), { p: 'docs/a b.md' });
  assert.deepEqual(firstPlace('', { p: 'old', top: 5 }, 'start'), { p: 'old', top: 5 });
  assert.deepEqual(firstPlace('', null, 'start'), { p: 'start' });
  assert.deepEqual(firstPlace('', null, ''), {});
});

test('leaving a place keeps how far it was scrolled, and the same place is not entered twice', () => {
  entries.push({});
  readScroll(() => ({ line: 40 }));
  go({ p: 'a' });
  go({ p: 'a' });
  go({ q: 'x', word: true });
  assert.deepEqual(entries, [{ line: 40 }, { p: 'a', line: 40 }, { q: 'x', word: true }]);
  assert.deepEqual(place.value, { q: 'x', word: true });
  remember();
  assert.equal(entries.at(-1).line, 40);
});

test('files make a tree', () => {
  const top = treeOf(['a/b/c.md', 'a/d.md', 'e.md']);
  assert.deepEqual(top.files, [['e.md', 'e.md']]);
  assert.deepEqual(top.dirs.get('a').files, [['d.md', 'a/d.md']]);
  assert.deepEqual(top.dirs.get('a').dirs.get('b').files, [['c.md', 'a/b/c.md']]);
  assert.deepEqual(foldersOf('a/b/c.md'), ['a', 'a/b']);
  assert.deepEqual(foldersOf('e.md'), []);
});

test('own groups stand after their family', () => {
  const all = groupsWith(['variable.self', 'variable.self', 'bad group', 'keyword']);
  assert.equal(all[all.indexOf('variable.reference') + 1], 'variable.self');
  assert.equal(all.filter((g) => g === 'variable.self').length, 1);
  assert.ok(!all.includes('bad group'));
});

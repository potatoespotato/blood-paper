import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstPlace, go, place, remember, readScroll, root, saveVisit, shown } from './state.mjs';
import { foldersOf, treeOf } from './tree.mjs';
import { groupsWith } from './settings.mjs';
import { split, wanted } from './folders.mjs';

const entries = [];
globalThis.history = { pushState: (state) => entries.push(state), replaceState: (state) => { entries[entries.length - 1] = state; } };

test('a tab starts where the address says, then where it was, then where the server says', () => {
  const seen = [{ root: '/last', path: 'x.md', line: 3, top: 0 }, { root: '/new', path: '', line: 0, top: 0 }];
  const before = { root: '/old', p: 'old', top: 5 };
  assert.deepEqual(firstPlace('?root=%2Fa&p=docs%2Fa+b.md', before, seen), { root: '/a', p: 'docs/a b.md' });
  assert.deepEqual(firstPlace('?root=%2Flast', before, seen), { root: '/last', p: 'x.md', line: 3, top: 0 });
  assert.deepEqual(firstPlace('?root=%2Fnew', before, seen), { root: '/new' });
  assert.deepEqual(firstPlace('', before, seen), before);
  assert.deepEqual(firstPlace('', null, seen), { root: '/last', p: 'x.md', line: 3, top: 0 });
  assert.deepEqual(firstPlace('', null, []), {});
});

test('leaving a place keeps how far it was scrolled, and the same place is not entered twice', () => {
  entries.push({});
  readScroll(() => ({ line: 40 }));
  root.value = '/r';
  go({ p: 'a' });
  go({ p: 'a' });
  go({ q: 'x', word: true });
  assert.deepEqual(entries, [{ line: 40 }, { root: '/r', p: 'a', line: 40 }, { root: '/r', q: 'x', word: true }]);
  assert.deepEqual(place.value, { root: '/r', q: 'x', word: true });
  remember();
  assert.equal(entries.at(-1).line, 40);
});

test('the text as in the file is a place of its own', () => {
  entries.length = 0;
  entries.push({});
  readScroll(() => ({ line: 7 }));
  go({ p: 'min.json' });
  go({ p: 'min.json', source: true });
  go({ p: 'min.json', source: true });
  assert.deepEqual(entries.slice(1), [{ root: '/r', p: 'min.json', line: 7 }, { root: '/r', p: 'min.json', source: true }]);
});

test('a line of the source is not saved for the next start, which shows the text laid out', async (t) => {
  const saved = [];
  globalThis.document = { hidden: false };
  t.mock.method(globalThis, 'fetch', async (url, { body }) => { saved.push(JSON.parse(body)); return { ok: true, json: async () => ({}) }; });
  readScroll(() => ({ line: 7 }));
  for (const source of [false, true]) {
    shown.value = { path: 'min.json', info: { source }, coded: true };
    saveVisit();
  }
  await new Promise((done) => setTimeout(done));
  delete globalThis.document;
  assert.deepEqual(saved.map(({ path, line }) => [path, line]), [['min.json', 7], ['min.json', 0]]);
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

test('typed text is a folder to look in and a name to look for', () => {
  assert.deepEqual(split('/home/me/pa'), { dir: '/home/me/', name: 'pa' });
  assert.deepEqual(split('~/code/'), { dir: '~/code/', name: '' });
  assert.deepEqual(split('pap'), { dir: '', name: 'pap' });
});

test('hidden folders are listed only when asked for', () => {
  assert.deepEqual(wanted(['.git', 'Docs', 'src'], ''), ['Docs', 'src']);
  assert.deepEqual(wanted(['.git', 'Docs', 'src'], 'do'), ['Docs']);
  assert.deepEqual(wanted(['.git', 'Docs', 'src'], '.'), ['.git']);
  assert.deepEqual(wanted(['a-pro', 'pro', 'pro-2'], 'pro'), ['pro', 'pro-2', 'a-pro']);
});

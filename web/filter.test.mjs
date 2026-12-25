import { test } from 'node:test';
import assert from 'node:assert/strict';
import { composed, filterOpen, parsed, rulesFor, startFilter, toggleFilter, usesMarks } from './filter.mjs';
import { place } from './state.mjs';

const blank = parsed('{}');

test('a filter says only what is asked for, and gives its form back', () => {
  assert.equal(composed(blank, ['a']), '');
  assert.equal(composed({ ...blank, q: ' ', near: 5, hide: true }, []), '');
  assert.equal(composed({ ...blank, tints: true }, ['', '']), '');
  const form = { ...blank, q: 'x', case: true, rules: [1], tints: true, marks: true, near: 5 };
  const text = composed(form, ['', 'id=1']);
  assert.deepEqual(JSON.parse(text), { q: 'x', case: true, rules: [1], tints: ['id=1'], marks: true, near: 5 });
  assert.deepEqual(parsed(text), form);
  assert.deepEqual(JSON.parse(composed({ ...form, hide: true }, [])), { q: 'x', case: true, rules: [1], marks: true, hide: true });
  assert.ok(usesMarks(text) && !usesMarks('{"q":"x"}') && !usesMarks(undefined));
});

test('only rules that color the file can be chosen, by their places', () => {
  const block = [{ kind: 'any' }];
  const rules = [{ on: false, blocks: block }, { lang: 'log', blocks: block }, { lang: 'python', blocks: block }, { lang: '*', blocks: block }, { blocks: [] }];
  assert.deepEqual(rulesFor(rules, 'log').map(({ at }) => at), [1, 3]);
});

test('the bar follows the history and closes for another file', () => {
  const asked = [];
  place.value = { root: '/r', p: 'a' };
  startFilter((filter) => asked.push(filter));
  place.value = { root: '/r', p: 'a', filter: '{"q":"x"}' };
  assert.ok(filterOpen.value);
  toggleFilter();
  place.value = { root: '/r', p: 'a' };
  assert.ok(!filterOpen.value);
  toggleFilter();
  place.value = { root: '/r', p: 'a', filter: '{"q":"x"}' };
  assert.deepEqual([asked, filterOpen.value], [['', '{"q":"x"}'], true]);
  place.value = { root: '/r', p: 'b' };
  assert.ok(!filterOpen.value);
});

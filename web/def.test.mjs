import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findPlaces, isName, nameAt, placeRow } from './def.mjs';

test('the name under the pointer is taken whole, from either end', () => {
  const line = '  this.go$1(имя, 12px)';
  for (const at of [7, 9, 11]) assert.equal(nameAt(line, at), 'go$1');
  assert.equal(nameAt(line, 6), 'this');
  assert.equal(nameAt(line, 13), 'имя');
  for (const at of [0, 18, line.length]) assert.equal(nameAt(line, at), '');
  assert.equal(nameAt('', 0), '');
});

test('only one name can be looked for', () => {
  for (const text of ['go', '_a1', '$', 'имя']) assert.ok(isName(text), text);
  for (const text of ['', '1a', 'a b', 'a.b', 'a\nb', 'a-b']) assert.ok(!isName(text), text);
});

const PLACES = [{ path: 'src/a.rs', line: 4, html: '<b>fn</b> go()' }, { path: 'b<i>.rs', line: 40, html: 'fn go()' }];

test('the list is narrowed by the path and the number', () => {
  assert.deepEqual(findPlaces(PLACES, ''), PLACES);
  assert.deepEqual(findPlaces(PLACES, 'SRC rs'), [PLACES[0]]);
  assert.deepEqual(findPlaces(PLACES, ':41'), [PLACES[1]]);
});

test('a path cannot bring its own HTML', () => {
  assert.ok(placeRow(PLACES[0]).includes('data-name="src/a.rs:5"'));
  assert.ok(placeRow(PLACES[0]).includes('<code><b>fn</b> go()</code>'));
  assert.ok(!placeRow(PLACES[1]).includes('<i>'));
});

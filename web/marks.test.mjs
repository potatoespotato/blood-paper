import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextMark, toggledLine } from './marks.mjs';

test('a mark is put in order and taken away', () => {
  assert.deepEqual(toggledLine([1, 20], 3), [1, 3, 20]);
  assert.deepEqual(toggledLine([1, 3, 20], 3), [1, 20]);
});

test('marks are gone through in a circle, both ways', () => {
  const lines = [2, 5, 9];
  assert.deepEqual([-1, 2, 3, 9].map((from) => nextMark(lines, from)), [2, 5, 5, 2]);
  assert.deepEqual([9, 5, 4, 2].map((from) => nextMark(lines, from, true)), [5, 2, 2, 9]);
  assert.equal(nextMark([], 3), undefined);
});

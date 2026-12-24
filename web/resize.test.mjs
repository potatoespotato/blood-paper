import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widthAfter } from './resize.mjs';

test('the dragged edge stays under the pointer', () => {
  // Centered: both edges move.
  assert.equal(widthAfter(500, 10), 520);
  // At the left of a column of 700, then past it, where the block is centered on the column.
  assert.equal(widthAfter(500, 100, 700), 600);
  assert.equal(widthAfter(500, 250, 700), 800);
  assert.equal(widthAfter(800, -50, 700), 700);
  assert.equal(widthAfter(800, -150, 700), 600);
});

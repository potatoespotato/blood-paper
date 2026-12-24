import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Geometry } from './geometry.mjs';

test('a short list scrolls one to one', () => {
  const g = new Geometry(1000, 20, 600);
  assert.equal(g.scrolled(400), 400);
  assert.deepEqual(g.range(0), [20, 50]);
});

test('a jump lands on the asked row, far past the height limit', () => {
  const g = new Geometry(5_000_000, 20, 600);
  assert.ok(g.height < g.total);
  for (const row of [0, 1, 123_456, 2_500_000, 4_999_000]) {
    const top = g.moveTo(row * 20);
    assert.ok(top >= 0 && top <= g.height - g.view, `scrollTop ${top}`);
    assert.equal(g.range(0)[0], row);
  }
});

test('small steps are exact both ways across squeeze borders', () => {
  const g = new Geometry(5_000_000, 20, 600);
  let scrollTop = g.moveTo(2_000_000 * 20);
  const start = g.top;
  for (let i = 0; i < 5000; i++) scrollTop = g.scrolled(scrollTop + 100);
  assert.equal(g.top, start + 500_000);
  for (let i = 0; i < 5000; i++) scrollTop = g.scrolled(scrollTop - 100);
  assert.equal(g.top, start);
});

test('dragging the bar to the end shows the last row', () => {
  const g = new Geometry(5_000_000, 20, 600);
  g.scrolled(g.height - g.view);
  assert.equal(g.range(0)[1], 5_000_000);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sides, curve, mark, between, columns } from './diagram.mjs';

const box = (x, y) => ({ x, y, w: 100, h: 40 });

test('lines join the sides that face each other', () => {
  assert.deepEqual(sides(box(0, 0), box(0, 200), false), [{ x: 0, y: 1 }, { x: 0, y: -1 }]);
  assert.deepEqual(sides(box(0, 0), box(300, 10), false), [{ x: 1, y: 0 }, { x: -1, y: 0 }]);
  assert.deepEqual(sides(box(300, 0), box(0, 200), true), [{ x: -1, y: 0 }, { x: 1, y: 0 }]);
  assert.deepEqual(sides(box(0, 200), box(0, 0), true), [{ x: 0, y: -1 }, { x: 0, y: 1 }]);
});

test('paths and marks hold only numbers', () => {
  const down = { x: 0, y: 1 };
  const up = { x: 0, y: -1 };
  assert.ok(!/NaN|undefined/.test(curve([{ x: 0, y: 0, out: down }, { x: 5, y: 50, t: { x: 1, y: 15 } }, { x: 9, y: 90, in: up }])));
  for (const kind of ['arrow', 'circle', 'cross', 'open', 'one', 'zero-one', 'many', 'zero-many', 'triangle', 'diamond', 'diamond-full']) assert.ok(!/NaN|undefined/.test(mark(kind, { x: 1, y: 2 }, up).d), kind);
  assert.equal(mark('', { x: 0, y: 0 }, up), null);
});

test('columns keep room for messages in any order', () => {
  const people = ['A', 'B', 'C'].map((label) => ({ label }));
  const data = { people, steps: [{ kind: 'message', from: 0, to: 2, text: 'x'.repeat(60) }] };
  for (const order of [[0, 1, 2], [2, 0, 1], [1, 2, 0]]) {
    const { x } = columns(data, order);
    assert.ok(Math.abs(x.get(0) - x.get(2)) >= 60 * 7.4);
    for (let i = 1; i < 3; i++) assert.ok(x.get(order[i]) - x.get(order[i - 1]) >= 100);
  }
});

test('the plain curve runs from edge to edge', () => {
  const at = between(box(0, 0), box(200, 300), false);
  assert.deepEqual(at(0), { x: 0, y: 20 });
  assert.deepEqual(at(1), { x: 200, y: 280 });
  assert.deepEqual(at(0.5), { x: 100, y: 150 });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { push } from './push.mjs';

const GAP = { x: 20, y: 20 };
const box = (x, y, w = 80, h = 30) => ({ x, y, w, h });
const after = (boxes, shifts) => boxes.map((b, i) => ({ ...b, x: b.x + (shifts.get(i)?.x ?? 0), y: b.y + (shifts.get(i)?.y ?? 0) }));
const apart = (p, q, gap) => Math.abs(p.x - q.x) >= (p.w + q.w) / 2 + gap || Math.abs(p.y - q.y) >= (p.h + q.h) / 2 + gap;

test('nothing in the way, nothing moves', () => {
  assert.equal(push([box(0, 0), box(200, 0)], 0, GAP).size, 0);
});

test('a box goes the short way and pushes the next one', () => {
  const boxes = [box(0, 0), box(10, 40), box(10, 90), box(400, 0)];
  const shifts = push(boxes, 0, GAP);
  assert.deepEqual([...shifts], [[1, { x: 0, y: 10 }], [2, { x: 0, y: 10 }]]);
});

test('no two boxes touch afterwards, and the held one stays', () => {
  let seed = 3;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let round = 0; round < 50; round++) {
    const boxes = Array.from({ length: 40 }, (_, i) => box((i % 8) * 120, Math.floor(i / 8) * 70, 60 + random(4) * 10, 30));
    boxes[7] = { ...boxes[7], x: random(80) * 10, y: random(30) * 10 };
    const shifts = push(boxes, 7, GAP);
    assert.ok(!shifts.has(7));
    const now = after(boxes, shifts);
    now.forEach((p, i) => now.slice(0, i).forEach((q, j) => assert.ok(apart(p, q, 20), `${round}: ${i} ${j}`)));
    for (const { x, y } of shifts.values()) assert.ok(x % 10 === 0 && y % 10 === 0);
  }
});

test('a box keeps the way it was pushed', () => {
  const before = new Map();
  assert.equal(push([box(0, 0), box(70, 30)], 0, GAP, before).get(1).y, 20);
  // Now sideways would be a little shorter.
  assert.equal(push([box(0, 0), box(80, 20)], 0, GAP, before).get(1).x, 0);
  assert.notEqual(push([box(0, 0), box(80, 20)], 0, GAP).get(1).x, 0);
});

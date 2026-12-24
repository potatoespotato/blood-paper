import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jump, splat, wobble } from './slime.mjs';

const box = { x: 100, y: 50, w: 80, h: 40 };
const scales = ({ frames }) => frames.map((f) => f.scale.split(' ').map(Number));

test('a jump covers the old place and keeps the front edge', () => {
  const right = jump(box, 20, 0);
  assert.equal(right.origin, '140px 50px');
  assert.equal(scales(right)[0][0], 1.113);
  assert.ok(scales(right)[0][1] < 1 && scales(right)[1][0] < 1);
  assert.equal(jump(box, -20, -20).origin, '60px 30px');
  // A long jump is not a long smear.
  assert.deepEqual(jump(box, 400, 0).frames, jump(box, 40, 0).frames);
});

test('all shapes end as they were', () => {
  for (const b of [box, { ...box, w: 18, h: 18 }, { ...box, w: 70, h: 8 }, { ...box, w: 400, h: 300 }]) for (const move of [jump(b, 20, 0), jump(b, 0, -20), jump(b, 40, 40), splat(b)]) {
    assert.deepEqual(scales(move).at(-1), [1, 1]);
    assert.ok(scales(move).flat().every((v) => v >= 0.6 && v < 7), JSON.stringify(scales(move)));
  }
});

test('a new move ends the one before', () => {
  let ended = 0;
  const element = { style: {}, animate: () => ({ cancel: () => { ended++; } }) };
  wobble(element, splat(box));
  wobble(element, jump(box, 20, 0));
  assert.equal(ended, 1);
  wobble({ style: {} }, splat(box));
});

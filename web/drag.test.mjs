import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pullMargins } from './drag.mjs';

/** A box 1000 wide with a scrollbar of 15, at 200 from the left of the window. */
function open(scrollHeight = 5000) {
  const on = {};
  const box = {
    clientWidth: 985, clientHeight: 600, scrollHeight,
    classList: { add() {}, remove() {} },
    getBoundingClientRect: () => ({ left: 200 }),
    setPointerCapture() {},
    addEventListener: (name, act) => { on[name] = act; },
    removeEventListener: (name) => { delete on[name]; },
  };
  const moves = [];
  pullMargins(box, (pixels) => moves.push(pixels));
  const fire = (name, event) => on[name]?.({ button: 0, target: box, clientX: 210, clientY: 0, stopPropagation() {}, ...event });
  return { moves, fire };
}

test('the text follows a pulled margin until the button is released', () => {
  const { moves, fire } = open();
  fire('pointerdown', { clientY: 300 });
  fire('pointermove', { clientY: 280 });
  fire('pointermove', { clientY: 310 });
  fire('pointerup');
  fire('pointermove', { clientY: 100 });
  assert.deepEqual(moves, [20, -30]);
});

test('the text, the scrollbar and other buttons do not start a pull', () => {
  for (const press of [{ target: {} }, { clientX: 1190 }, { button: 1 }]) {
    const { moves, fire } = open();
    fire('pointerdown', press);
    fire('pointermove', { clientY: 50 });
    assert.deepEqual(moves, []);
  }
});

test('the strip kept for a scrollbar can be pulled while there is none', () => {
  const { moves, fire } = open(600);
  fire('pointerdown', { clientX: 1190 });
  fire('pointermove', { clientY: 50 });
  assert.deepEqual(moves, [-50]);
});

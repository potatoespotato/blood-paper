import { test } from 'node:test';
import assert from 'node:assert/strict';
import { motionReader } from './motions.mjs';
import { lineIn } from './goto.mjs';
import { charsIn } from './vlist.mjs';

const LATIN = 'qwertyuiop[]asdfghjkl;\'zxcvbnm,./';
const RUSSIAN = 'йцукенгшщзхъфывапролджэячсмитьбю.';
const codeOf = (c) => (/[a-z]/.test(c) ? `Key${c.toUpperCase()}` : /\d/.test(c) ? `Digit${c}` : c === '/' ? 'Slash' : '');

/** Presses keys: "G" with Shift, "^d" with Ctrl. Returns the last answer. */
function press(reader, text, { russian = false } = {}) {
  let last;
  for (const [, ctrl, char] of text.matchAll(/(\^?)(.)/g)) {
    const low = char.toLowerCase();
    const shiftKey = low !== char;
    if (shiftKey) reader.read({ key: 'Shift', code: 'ShiftLeft', shiftKey });
    if (ctrl) reader.read({ key: 'Control', code: 'ControlLeft', ctrlKey: true });
    const typed = russian && LATIN.includes(low) ? RUSSIAN[LATIN.indexOf(low)] : low;
    last = reader.read({ key: shiftKey ? typed.toUpperCase() : typed, code: codeOf(low), shiftKey, ctrlKey: Boolean(ctrl), altKey: false, metaKey: false });
  }
  return last;
}

const CASES = {
  j: ['down', 0], k: ['up', 0], '10j': ['down', 10], '^d': ['halfDown', 0], '3^u': ['halfUp', 3], gg: ['start', 0], gd: ['define', 0], G: ['end', 0],
  '1500G': ['end', 1500], '1500gg': ['start', 1500], '/': ['find', 0], n: ['next', 0], N: ['previous', 0], c: ['tint', 0], C: ['untint', 0], m: ['mark', 0], f: ['filter', 0],
};

for (const russian of [false, true]) {
  test(`motions on a ${russian ? 'Russian' : 'Latin'} keyboard`, () => {
    for (const [keys, [name, count]] of Object.entries(CASES)) assert.deepEqual(press(motionReader(), keys, { russian }), { name, count }, keys);
  });
}

test('a key that is not a motion drops the count and the g before it', () => {
  for (const first of ['12x', 'gx', '12gx', '12^f', 'gj']) {
    const reader = motionReader();
    assert.equal(press(reader, first), null, first);
    assert.deepEqual(press(reader, 'j'), { name: 'down', count: 0 }, first);
  }
  const reader = motionReader();
  press(reader, '12g');
  assert.equal(reader.read({ key: 'Escape', code: 'Escape' }), null);
  assert.deepEqual(press(reader, 'g'), { name: 'wait' });
  reader.reset();
  assert.deepEqual(press(reader, 'g'), { name: 'wait' });
});

test('keys of the browser and of the page are left alone', () => {
  const reader = motionReader();
  for (const keys of ['0', '^f', '^b', '^p', '^o', '^j', ',', 'J', 'K']) assert.equal(press(reader, keys), null, keys);
  assert.equal(reader.read({ key: 'd', code: 'KeyD', ctrlKey: true, shiftKey: true }), null);
  assert.equal(reader.read({ key: 'j', code: 'KeyJ', altKey: true }), null);
  // A comma on a Russian keyboard is on the slash key.
  assert.equal(reader.read({ key: ',', code: 'Slash', shiftKey: true }), null);
});

test('a count has a limit', () => {
  assert.equal(press(motionReader(), '99999999999999999999G').count, 999_999_999);
});

test('only a line number is taken for one', () => {
  assert.equal(lineIn(' 42 '), 42);
  for (const text of ['', ' ', '0', '-3', '1.5', '1e3', 'x']) assert.equal(lineIn(text), 0, text);
});

test('bytes of UTF-8 are told in characters', () => {
  assert.equal(charsIn('abc', 2), 2);
  assert.equal(charsIn('слово x', 11), 6);
  assert.equal(charsIn('漢👩x', 7), 3);
  assert.equal(charsIn('ab', 99), 2);
});

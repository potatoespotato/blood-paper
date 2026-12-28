import { test } from 'node:test';
import assert from 'node:assert/strict';
import { language } from './i18n.mjs';
import { TINTS, clearTints, tintParam, tints, toggleTint, toggled } from './tints.mjs';

language.value = 'ru';

test('a text takes the first free color, and gives it back', () => {
  const one = toggled(['', '', ''], 'a');
  const two = toggled(one, 'b');
  assert.deepEqual([one, two], [['a', '', ''], ['a', 'b', '']]);
  assert.deepEqual(toggled(toggled(two, 'a'), 'c'), ['c', 'b', '']);
  assert.equal(toggled(['a', 'b'], 'c'), null);
});

test('only a text of one line is colored', () => {
  assert.match(toggleTint('  '), /выделите/);
  assert.match(toggleTint('a\nb'), /одной строке/);
  assert.match(toggleTint('x'.repeat(201)), /200/);
  assert.equal(tintParam(), false);
  for (let i = 0; i < TINTS; i++) assert.equal(toggleTint(`t${i}`), '');
  assert.match(toggleTint('more'), /заняты/);
  assert.equal(tintParam().tints, JSON.stringify(tints.value));
  clearTints();
  assert.equal(tintParam(), false);
});

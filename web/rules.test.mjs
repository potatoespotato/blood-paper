import { test } from 'node:test';
import assert from 'node:assert/strict';
import { language } from './i18n.mjs';
import { blockLabel, canJoin, firstLine, isVisible, joined, moved } from './rules.mjs';

language.value = 'ru';

test('blocks and rules move within their list', () => {
  assert.deepEqual(moved(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a']);
  assert.deepEqual(moved(['a', 'b', 'c'], 2, 1), ['a', 'c', 'b']);
  const list = ['a', 'b'];
  assert.equal(moved(list, 0, -1), list);
  assert.equal(moved(list, 1, 2), list);
});

test('two blocks become one exact text with the look of the first', () => {
  const blocks = [{ kind: 'text', text: 'took ', color: 'ok' }, { kind: 'number', text: '15', color: 'bad' }, { kind: 'any' }];
  assert.deepEqual(joined(blocks, 0), [{ kind: 'text', text: 'took 15', color: 'ok' }, { kind: 'any' }]);
  assert.equal(joined(blocks, 1), blocks);
  assert.equal(joined(blocks, 2), blocks);
  assert.ok(!canJoin([{ kind: 'words', text: 'A B' }, { kind: 'text', text: 'x' }], 0) && !canJoin([{ kind: 'regex', text: 'a+' }, { kind: 'text', text: 'x' }], 0));
});

test('a block says what it stands for', () => {
  assert.equal(blockLabel({ kind: 'text', text: ' id=\t' }), '␣id=⇥');
  assert.equal(blockLabel({ kind: 'words', text: ' ERROR  WARN' }), 'ERROR | WARN');
  assert.equal(blockLabel({ kind: 'number', text: '42' }), 'число');
  assert.equal(blockLabel({ kind: 'text' }), 'точный текст');
});

test('a rule needs a look somewhere', () => {
  assert.ok(!isVisible({ blocks: [{ kind: 'any' }] }) && !isVisible({ line: {}, blocks: [] }));
  assert.ok(isVisible({ blocks: [{ kind: 'any', bold: true }] }) && isVisible({ line: { bg: 'warn' }, blocks: [] }));
});

test('the sample is the first line with something on it', () => {
  assert.equal(firstLine('\n  \n a b\nc'), ' a b');
  assert.equal(firstLine(null), '');
});

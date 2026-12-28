import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { RU, language, pickLanguage, t } from './i18n.mjs';
import { whyNot } from './sheet.mjs';

const sources = readdirSync(import.meta.dirname)
  .filter((name) => name.endsWith('.mjs') && !name.endsWith('.test.mjs') && !['i18n.mjs', 'preact.mjs'].includes(name))
  .map((name) => [name, readFileSync(`${import.meta.dirname}/${name}`, 'utf8')]);
const holes = (text) => [...text.matchAll(/\{(\w+)\}/g)].map(([, name]) => name).sort();

test('the setting wins, then the first known language the browser asks for, then English', () => {
  assert.equal(pickLanguage('ru', ['en-US']), 'ru');
  assert.equal(pickLanguage('auto', ['de', 'ru-RU', 'en']), 'ru');
  assert.equal(pickLanguage('auto', ['EN-gb', 'ru']), 'en');
  assert.equal(pickLanguage('auto', ['de']), 'en');
  assert.equal(pickLanguage('constructor'), 'en');
});

test('values go into the text, numbers as the language writes them', () => {
  language.value = 'en';
  assert.equal(t('line {at} of {lines}', { at: 5, lines: 6000 }), 'line 5 of 6,000');
  assert.equal(t('in {path}', { path: '$& {path}' }), 'in $& {path}');
  language.value = 'ru';
  assert.equal(t('line {at} of {lines}', { at: 5, lines: 6000 }), `строка 5 из ${(6000).toLocaleString('ru')}`);
  assert.equal(t('not in the dictionary'), 'not in the dictionary');
});

test('every text of the interface has a Russian one with the same values, and none is left over', () => {
  const used = new Set(sources.flatMap(([, code]) => [...code.matchAll(/\bt\('([^']+)'/g)].map(([, text]) => text)));
  assert.ok(used.size > 150);
  assert.deepEqual([...used].filter((text) => !Object.hasOwn(RU, text)), []);
  assert.deepEqual(Object.keys(RU).filter((text) => !used.has(text)), []);
  for (const [text, russian] of Object.entries(RU)) assert.deepEqual(holes(russian), holes(text), text);
});

test('texts stand in the dictionary, not in the code', () => {
  assert.deepEqual(sources.filter(([, code]) => /[а-яё]/i.test(code)).map(([name]) => name), []);
});

test('the reason why a diagram is not drawn is said in the language of the interface', () => {
  language.value = 'en';
  assert.equal(whyNot({ why: 'line', what: '3' }), 'line 3 is not understood');
  language.value = 'ru';
  assert.equal(whyNot({ why: 'type', what: 'zen' }), 'тип «zen» пока не рисуется');
  assert.equal(whyNot({ why: 'empty', what: '' }), 'схема пустая');
});

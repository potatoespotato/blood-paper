import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findLangs } from './langs.mjs';
import { readPrefs, validGroup, fontStack, rulesCss, syntaxCss, trustedBy } from './theme.mjs';

const order = (css, ...parts) => parts.map((p) => css.indexOf(p)).every((at, i, all) => at >= 0 && (i === 0 || at > all[i - 1]));

test('a group beats its parent even when the parent is set for the language', () => {
  const css = syntaxCss({ '*': { 'keyword.async': '#111111', keyword: '#333333' }, python: { keyword: '#222222' } });
  assert.ok(order(css, '#333333', '#222222', '#111111'), css);
});

test('a language beats all languages, and the theme beats the common value', () => {
  const css = syntaxCss({ '*': { string: '#111111' }, python: { string: '#222222' } }, { python: { string: '#333333' } });
  assert.ok(order(css, '#111111', '#222222', '#333333'), css);
});

test('only known groups and plain colors reach the page', () => {
  assert.equal(syntaxCss({ python: { keyword: 'red;} body{display:none', nope: '#111111' }, 'x"]': { keyword: '#111111' } }), '');
});

test('fallback fonts follow the main font, chosen or from the theme', () => {
  assert.equal(fontStack('fontMono', 'A', ['B', 'C']), '"A", "B", "C", ui-monospace, monospace');
  assert.equal(fontStack('fontMono', '', ['B'], "'T', Menlo, monospace"), `'T', "B", Menlo, monospace`);
  assert.equal(fontStack('fontMono', '', [], "'T', monospace"), '');
});

test('languages are found by id and by extension', () => {
  const langs = [{ id: 'yaml', files: '*.yaml *.yml' }, { id: 'docker', files: 'dockerfile *.dockerfile' }];
  assert.deepEqual(findLangs(langs, '', 'yaml').map((l) => l.name), ['auto', 'text', 'yaml', 'docker']);
  assert.deepEqual(findLangs(langs, 'YML', '').map((l) => l.name), ['yaml']);
});

test('own groups are colored under a known group only', () => {
  assert.equal(syntaxCss({ python: { 'variable.self': '#111111', 'nope.x': '#111111', 'variable.a}b': '#111111' } }), ':where([data-lang="python"]) .t-variable-self{color:#111111}');
  assert.ok(validGroup('variable.self') && validGroup('keyword.async') && !validGroup('self') && !validGroup('variable.') && !validGroup('a.b.c'));
});

test('a trusted folder covers those below it and not its neighbours', () => {
  const trusted = ['/a/reports', '/b'];
  assert.deepEqual(trustedBy(trusted, '/a/reports'), ['/a/reports']);
  assert.deepEqual(trustedBy(trusted, '/a/reports/2026'), ['/a/reports']);
  assert.deepEqual(trustedBy(trusted, '/a/reports-old'), []);
  assert.deepEqual(trustedBy(['/'], '/x'), ['/']);
});

test('sizes relative to the text become pixels, once', () => {
  const old = readPrefs({ fontSize: 20, codeScale: 0.9, theme: 'sepia' });
  assert.deepEqual([old.fontSize, old.headingFontSize, old.monoFontSize, old.theme, 'codeScale' in old], [20, 32, 18, 'sepia', false]);
  assert.deepEqual(readPrefs({ ...old, fontSize: 10, codeScale: 0.5 }).monoFontSize, 18);
  const fresh = readPrefs({});
  assert.deepEqual([fresh.headingFontSize, fresh.monoFontSize], [21, 12]);
});

test('rules become CSS by their place, a later one after an earlier one', () => {
  const css = rulesCss([{ line: { bg: 'warn' }, blocks: [{ kind: 'any' }, { kind: 'number', color: 'bad', bold: true }] }, { blocks: [{ bg: '#112233' }] }]);
  assert.equal(css, ':where(.row):has(.r-0-line){background:color-mix(in srgb, var(--warn) 24%, transparent)}\n.r-0-1{color:var(--bad);font-weight:700;}\n.r-1-0{background:#112233}');
  assert.equal(rulesCss([{ blocks: [{ color: 'ok' }] }], 100), '.r-100-0{color:var(--ok);}');
});

test('broken rules give no CSS and keep the places of the others', () => {
  assert.equal(rulesCss([null, { blocks: 1 }, { blocks: [{ color: 'red;} body{display:none' }, { color: 'ok' }] }]), '.r-2-1{color:var(--ok);}');
  assert.equal(rulesCss(undefined), '');
});

test('rules of another shape do not reach the editor and leave their places empty', () => {
  assert.deepEqual(readPrefs({ highlights: [1, null, { blocks: [null] }, { blocks: [{ kind: 'any' }] }] }).highlights, [{ on: false, blocks: [] }, { on: false, blocks: [] }, { on: false, blocks: [] }, { blocks: [{ kind: 'any' }] }]);
  assert.deepEqual([readPrefs({}).highlights, readPrefs({ highlights: 'x' }).highlights], [[], []]);
});

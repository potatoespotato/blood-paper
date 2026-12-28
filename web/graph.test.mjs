/** Runs the drawing itself on a few stand-ins for the browser: enough to draw, drag and press buttons. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { language } from './i18n.mjs';

language.value = 'ru';

class Element {
  constructor(tag) { Object.assign(this, { tag, className: '', style: {}, dataset: {}, children: [], attributes: {}, on: {}, hidden: false, clientWidth: 1000, clientHeight: 600 }); }
  get classes() { return new Set((this.attributes.class ?? this.className).split(' ').filter(Boolean)); }
  get classList() {
    const set = (act) => { const c = this.classes; act(c); this.className = [...c].join(' '); if ('class' in this.attributes) this.attributes.class = this.className; };
    return { add: (n) => set((c) => c.add(n)), remove: (n) => set((c) => c.delete(n)), toggle: (n, on) => set((c) => { if (on ?? !c.has(n)) c.add(n); else c.delete(n); }) };
  }
  append(...items) { for (const i of items) { this.children.push(i); i.parentElement = this; } }
  prepend(...items) { this.children.unshift(...items); for (const i of items) i.parentElement = this; }
  replaceChildren(...items) { this.children = []; this.append(...items); }
  setAttribute(n, v) { this.attributes[n] = String(v); }
  getAttribute(n) { return this.attributes[n] ?? null; }
  removeAttribute() {}
  remove() { const all = this.parentElement?.children; if (all) all.splice(all.indexOf(this), 1); }
  addEventListener(n, act) { (this.on[n] ??= new Set()).add(act); }
  removeEventListener(n, act) { this.on[n]?.delete(act); }
  setPointerCapture() {}
  closest() { return null; }
  all(name) { return this.children.flatMap((c) => [...(c.classes.has(name) ? [c] : []), ...c.all(name)]); }
  querySelector(s) { return this.all(s.slice(1))[0] ?? null; }
  fire(n, event = {}) { for (const act of [...(this.on[n] ?? [])]) act({ button: 0, stopPropagation() {}, preventDefault() {}, ...event }); }
}
globalThis.document = { createElement: (t) => new Element(t), createElementNS: (_, t) => new Element(t) };
globalThis.ResizeObserver = class { observe() {} };
globalThis.innerHeight = 900;
const { showDiagrams } = await import('./diagram.mjs');

function open(name) {
  const data = JSON.parse(readFileSync(new URL(`../fixtures/${name}.json`, import.meta.url)));
  const host = new Element('div');
  host.dataset.diagram = JSON.stringify(data);
  showDiagrams({ querySelectorAll: () => [host] });
  const lines = () => host.all('line').map((l) => l.getAttribute('d'));
  const button = (text) => host.all('btn').find((b) => b.textContent === text);
  const block = (id) => host.all('block')[data.nodes.findIndex((n) => n.id === id)];
  const hold = (el, x, y) => {
    el.fire('pointerdown', { clientX: 0, clientY: 0, pointerId: 1 });
    el.fire('pointermove', { clientX: x * host.board.scale, clientY: y * host.board.scale });
  };
  const pull = (el, x, y) => { hold(el, x, y); el.fire('pointerup'); };
  return { data, host, lines, button, block, pull, hold };
}
const place = (el) => el.style.transform.match(/-?[\d.]+/g).slice(0, 2).map(Number);

test('an ER diagram is drawn, dragged by jumps and reset', () => {
  const { host, lines, button, block, pull, data } = open('er');
  const first = lines();
  assert.equal(first.length, data.edges.length);
  assert.ok(first.every((d) => d && !/NaN|undefined/.test(d)));
  // Only lines from a block to itself are curves.
  assert.equal(first.filter((d) => d.includes('C')).length, data.edges.filter((e) => e.from === e.to).length);
  const before = place(block('ITEM'));
  pull(block('ITEM'), 63, 28);
  assert.deepEqual(place(block('ITEM')).map((v, i) => Math.round(v - before[i])), [60, 20]);
  assert.notDeepEqual(lines(), first);
  assert.ok(lines().every((d) => d && !/NaN|undefined/.test(d)));
  button('сброс').onclick();
  assert.deepEqual(lines(), first);
  assert.ok(host.all('wire-label').every((l) => /translate\(-?[\d.]+px, -?[\d.]+px\)/.test(l.style.transform)));
});

test('a dragged block jumps by two cells, stretches, and stops level with a neighbour', () => {
  const { data, block, hold, host } = open('er');
  const order = data.nodes.find((n) => n.id === 'ORDER');
  const item = data.nodes.find((n) => n.id === 'ITEM');
  const el = block('ORDER');
  const played = [];
  el.animate = (frames) => { played.push(frames); return { cancel() {} }; };
  const at = place(el);
  hold(el, 9, 0);
  assert.deepEqual([place(el), played.length], [at, 0]);
  el.fire('pointermove', { clientX: 12 * host.board.scale, clientY: 0 });
  assert.equal(place(el)[0] - at[0], 20);
  assert.equal(played.length, 1);
  el.fire('pointermove', { clientX: (item.x - order.x + 6) * host.board.scale, clientY: 0 });
  assert.equal(Math.round(place(el)[0] - at[0]), item.x - order.x);
  const count = played.length;
  el.fire('pointerup');
  assert.equal(played.length, count + 1);
});

test('blocks make room for the held one, come back, and stay aside once it is let go', () => {
  const { data, block, hold, lines, button, host } = open('er');
  const first = lines();
  const all = () => data.nodes.map((n) => { const [x, y] = place(block(n.id)); return { id: n.id, x, y, w: n.w, h: n.h }; });
  const at = all();
  const [order, item] = ['ORDER', 'ITEM'].map((id) => data.nodes.find((n) => n.id === id));
  const touching = (list) => list.flatMap((p, i) => list.slice(0, i).filter((q) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h).map((q) => `${p.id}/${q.id}`));
  hold(block('ORDER'), item.x - order.x, item.y - order.y);
  const over = all();
  assert.deepEqual(touching(over), []);
  const of = (list, id) => list.find((b) => b.id === id);
  assert.equal(Math.round(of(over, 'ORDER').x + order.w / 2), item.x);
  assert.notDeepEqual(of(over, 'ITEM'), of(at, 'ITEM'));
  assert.ok(lines().every((d) => d && !/NaN|undefined/.test(d)));
  block('ORDER').fire('pointermove', { clientX: 0, clientY: 0 });
  assert.deepEqual(all(), at);
  block('ORDER').fire('pointermove', { clientX: (item.x - order.x) * host.board.scale, clientY: (item.y - order.y) * host.board.scale });
  block('ORDER').fire('pointerup');
  assert.deepEqual(all(), over);
  assert.ok(lines().every((d) => d && !/NaN|undefined/.test(d)));
  button('сброс').onclick();
  assert.deepEqual(all(), at);
  assert.deepEqual(lines(), first);
});

test('the button takes buses apart and puts them back', () => {
  const { lines, button } = open('er');
  const first = lines();
  button('шины').onclick();
  assert.equal(button('шины').getAttribute('aria-pressed'), 'false');
  assert.notDeepEqual(lines(), first);
  button('шины').onclick();
  assert.deepEqual(lines(), first);
});

test('a column moves by its frame and its lines follow', () => {
  const { host, lines, block, pull, data } = open('er');
  const [before, at] = [lines(), place(block('MESSAGE'))];
  const [x, y] = at;
  const frame = host.all('stack').find((f) => { const [l, t] = place(f); return x > l && y > t && x < l + parseFloat(f.style.width) && y < t + parseFloat(f.style.height); });
  pull(frame, 40, 20);
  assert.deepEqual(place(block('MESSAGE')), [x + 40, y + 20]);
  const k = data.edges.findIndex((e) => data.nodes[e.to].id === 'MESSAGE');
  assert.notEqual(lines()[k], before[k]);
});

test('a held block has straight lines, and once let go they are searched and grow', (t) => {
  let queue = [];
  globalThis.requestAnimationFrame = (act) => queue.push(act);
  globalThis.cancelAnimationFrame = () => { queue = []; };
  t.after(() => { delete globalThis.requestAnimationFrame; delete globalThis.cancelAnimationFrame; });
  const run = (time) => { const now = queue; queue = []; now.forEach((act) => act(time)); };
  const { data, host, lines, block, hold, pull, button } = open('er');
  const first = lines();
  const item = data.nodes.findIndex((n) => n.id === 'ITEM');
  const own = data.edges.map((e) => (e.from === item) !== (e.to === item));

  hold(block('ITEM'), 60, 30);
  lines().forEach((d, k) => { if (own[k]) assert.match(d, /^M[^MLCQ]+L[^MLCQ]+$/); else if (data.edges[k].from !== data.edges[k].to) assert.equal(d, first[k]); });
  assert.equal(host.all('web').length, 0);

  block('ITEM').fire('pointerup');
  const straight = lines();
  run(0); run(200);
  const [web] = host.all('web');
  assert.ok(web.children.length > 5 && web.children.some((p) => p.getAttribute('d').length > 20));
  assert.equal(host.all('line').filter((l) => l.classes.has('waiting')).length > 0, true);
  assert.deepEqual(lines(), straight);
  run(450);
  assert.notDeepEqual(lines(), straight);
  assert.equal(host.all('waiting').length, 0);
  run(2000);
  assert.equal(host.all('web').length, 0);
  assert.equal(queue.length, 0);
  const last = lines();
  assert.ok(own.some((o, k) => o && last[k].includes('Q')) && !/NaN|undefined/.test(last.join()));

  // Taking the block again ends the show at once, and a click alone moves nothing.
  pull(block('ITEM'), -40, 0);
  run(0); run(100);
  hold(block('USER'), 0, 0);
  block('USER').fire('pointerup');
  assert.equal(host.all('web').length + host.all('waiting').length + queue.length, 0);
  button('сброс').onclick();
  assert.deepEqual(lines(), first);
});

test('pointing at a block lights its lines', () => {
  const { host, block, data } = open('er');
  const order = data.nodes.findIndex((n) => n.id === 'ORDER');
  block('ORDER').fire('pointerenter');
  host.all('line').forEach((l, k) => assert.equal(l.classes.has('on'), data.edges[k].from === order || data.edges[k].to === order));
  block('ORDER').fire('pointerleave');
  assert.equal(host.all('line').filter((l) => l.classes.has('on')).length, 0);
});

test('texts at the ends of class lines are placed', () => {
  const { host, lines } = open('class');
  assert.ok(lines().every((d) => d && !/NaN|C/.test(d)));
  const ends = host.all('end-label');
  assert.equal(ends.length, 4);
  assert.ok(ends.every((t) => /translate\(-?[\d.]+px, -?[\d.]+px\)/.test(t.style.transform)));
});

test('what the server has placed itself keeps its curves', () => {
  const { lines, button } = open('mindmap');
  assert.ok(lines().length > 0 && lines().every((d) => d.includes('C') && !d.includes('Q')));
  assert.equal(button('шины'), undefined);
});

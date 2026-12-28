/** Draws diagrams the server has read and placed. Blocks can be dragged; only lines and frames follow them. */
import { t } from './i18n.mjs';
import { drag } from './drag.mjs';
import { push } from './push.mjs';
import { jump, slide, splat, wobble } from './slime.mjs';
import { straighten } from './straighten.mjs';
import { BUS_FROM, cut, hopsOf, rounded, route, snap, spotLabels } from './route.mjs';

const NONE = 1_000_000;
const SVG = 'http://www.w3.org/2000/svg';
const PAD = 16;
/** Room for the title of a group, and below it for a line when lines run on the grid. */
const HEAD = 26;
const GRID_HEAD = 40;
const STACK_PAD = 12;
const MIN_SCALE = 0.1;
const MAX_SCALE = 4;
/** How far two blocks move apart before their line forgets its first route. */
const STRAIGHT_AFTER = 90;
/** A dragged block jumps this far at once: two cells, to be felt. */
const HOP = 20;
/** Blocks that are pushed aside keep this distance, along the arrows with room for lines; those in a column stand closer. */
const [CLEAR, CLEAR_ALONG] = [20, 40];
/** With more blocks in hand only their places change. */
const SLIMY = 24;
/** After a drag: how long the search is shown and how long the new lines grow, in milliseconds. */
const [WEB_TIME, GROW_TIME] = [380, 260];
const WEB_STEPS = 22;
/** A larger web is only shown in part. */
const WEB_SIZE = 6000;

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const svg = (tag, attributes = {}) => {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
};
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/* ── geometry: boxes are { x, y, w, h } with x, y in the middle ── */

/** Which sides of two boxes a line should join, as outward directions. `flat` prefers left and right. */
export function sides(a, b, flat) {
  const gapX = Math.abs(a.x - b.x) - (a.w + b.w) / 2;
  const gapY = Math.abs(a.y - b.y) - (a.h + b.h) / 2;
  const horizontal = flat ? gapX > 6 || gapX > gapY : gapY <= 6 && gapX > gapY;
  const sign = horizontal ? Math.sign(b.x - a.x) || 1 : Math.sign(b.y - a.y) || 1;
  return horizontal ? [{ x: sign, y: 0 }, { x: -sign, y: 0 }] : [{ x: 0, y: sign }, { x: 0, y: -sign }];
}

/** A smooth line through points. The ends have a direction, `out` and `in`; points between have a slope `t`. */
export function curve(points) {
  let d = `M${points[0].x},${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const reach = (dir) => Math.max(12, Math.abs(dir.x ? b.x - a.x : b.y - a.y) / 2);
    const from = a.t ?? { x: a.out.x * reach(a.out), y: a.out.y * reach(a.out) };
    const to = b.t ? { x: -b.t.x, y: -b.t.y } : { x: b.in.x * reach(b.in), y: b.in.y * reach(b.in) };
    d += `C${a.x + from.x},${a.y + from.y} ${b.x + to.x},${b.y + to.y} ${b.x},${b.y}`;
  }
  return d;
}

/** The points of the plain curve that joins two boxes, by how far along it they are, 0 to 1. */
export function between(a, b, flat) {
  const [out, into] = sides(a, b, flat);
  const from = { x: a.x + (out.x * a.w) / 2, y: a.y + (out.y * a.h) / 2 };
  const to = { x: b.x + (into.x * b.w) / 2, y: b.y + (into.y * b.h) / 2 };
  const reach = Math.max(12, Math.abs(out.x ? to.x - from.x : to.y - from.y) / 2);
  const along = (t, p, q, r, s) => (1 - t) ** 3 * p + 3 * (1 - t) ** 2 * t * q + 3 * (1 - t) * t * t * r + t ** 3 * s;
  return (t) => ({
    x: along(t, from.x, from.x + out.x * reach, to.x + into.x * reach, to.x),
    y: along(t, from.y, from.y + out.y * reach, to.y + into.y * reach, to.y),
  });
}

/** The mark at the end of a line that arrives at `p` against the direction `out`. */
export function mark(kind, p, out) {
  const at = (along, across) => `${p.x + out.x * along - out.y * across},${p.y + out.y * along + out.x * across}`;
  const ring = (along, r) => `M${at(along - r, 0)}a${r},${r} 0 1 0 ${out.x * 2 * r},${out.y * 2 * r}a${r},${r} 0 1 0 ${-out.x * 2 * r},${-out.y * 2 * r}Z`;
  const bar = (along) => `M${at(along, -5)}L${at(along, 5)}`;
  const foot = `M${at(0, -6)}L${at(10, 0)}L${at(0, 6)}`;
  switch (kind) {
    case 'arrow': return { d: `M${at(0, 0)}L${at(9, -4.5)}L${at(9, 4.5)}Z`, fill: true };
    case 'circle': return { d: ring(4, 4), fill: true };
    case 'cross': return { d: `M${at(2, -4.5)}L${at(11, 4.5)}M${at(11, -4.5)}L${at(2, 4.5)}` };
    case 'open': return { d: `M${at(8, -5)}L${at(0, 0)}L${at(8, 5)}` };
    case 'one': return { d: bar(5) + bar(9) };
    case 'zero-one': return { d: bar(5) + ring(12, 4) };
    case 'many': return { d: foot + bar(13) };
    case 'zero-many': return { d: foot + ring(14, 4) };
    case 'triangle': return { d: `M${at(0, 0)}L${at(13, -7)}L${at(13, 7)}Z`, hollow: true };
    case 'diamond': return { d: `M${at(0, 0)}L${at(8, -5)}L${at(16, 0)}L${at(8, 5)}Z`, hollow: true };
    case 'diamond-full': return { d: `M${at(0, 0)}L${at(8, -5)}L${at(16, 0)}L${at(8, 5)}Z`, fill: true };
    default: return null;
  }
}

/** Outlines that a CSS border cannot draw. */
function outline(shape, w, h) {
  if (shape.startsWith('push-')) {
    // An arrow as wide as the box, turned the way it points.
    const [flat, both] = [/right|left|x/.test(shape), /-(x|y)$/.test(shape)];
    const [long, thick] = flat ? [w - 2, h - 2] : [h - 2, w - 2];
    const tip = Math.min(18, long / 3);
    const side = (across) => [[both ? tip : 0, across], [long - tip, across]];
    const a = side(thick * 0.2);
    const b = side(thick * 0.8).reverse();
    const points = [...(both ? [[0, thick / 2], [tip, 0]] : []), ...a, [long - tip, 0], [long, thick / 2], [long - tip, thick], ...b, ...(both ? [[tip, thick]] : [])];
    const turn = ([x, y]) => (/right|x/.test(shape) ? [x, y] : shape.endsWith('left') ? [long - x, y] : shape.endsWith('up') ? [y, long - x] : [y, x]);
    return `M${points.map(turn).map(([x, y]) => `${x + 1},${y + 1}`).join('L')}Z`;
  }
  if (shape === 'diamond') return `M${w / 2},1L${w - 1},${h / 2}L${w / 2},${h - 1}L1,${h / 2}Z`;
  if (shape === 'hexagon') return `M14,1H${w - 14}L${w - 1},${h / 2}L${w - 14},${h - 1}H14L1,${h / 2}Z`;
  if (shape === 'cylinder') return `M1,9V${h - 9}A${w / 2 - 1},8 0 0 0 ${w - 1},${h - 9}V9A${w / 2 - 1},8 0 0 0 1,9A${w / 2 - 1},8 0 0 0 ${w - 1},9A${w / 2 - 1},8 0 0 0 1,9`;
  return null;
}

/* ── the board: moving and scaling ── */

class Board {
  constructor(host, source) {
    this.scale = 1;
    this.x = 0;
    this.y = 0;
    this.touched = false;
    /** The height chosen by hand; 0 follows the picture. */
    this.height = 0;
    this.el = el('div', 'board');
    this.world = el('div', 'world');
    this.lines = svg('svg', { class: 'lines', width: 1, height: 1 });
    this.world.append(this.lines);
    const code = el('pre', 'diagram-code', source);
    code.hidden = true;
    const button = (text, title, act) => {
      const b = el('button', 'btn', text);
      b.type = 'button';
      b.title = title;
      b.onclick = act;
      return b;
    };
    this.bar = el('div', 'board-bar');
    this.bar.append(
      button('−', t('Zoom out'), () => this.zoom(1 / 1.25)),
      button('+', t('Zoom in (Ctrl + wheel)'), () => this.zoom(1.25)),
      button(t('fit'), t('Show the whole diagram'), () => this.fit()),
      button(t('reset'), t('Put the blocks back'), () => { this.onReset?.(); this.fit(); }),
      button(t('code'), t('Source text'), () => { code.hidden = !code.hidden; this.el.hidden = !code.hidden; if (!this.el.hidden) this.fit(); }),
      button('⛶', t('Full screen'), () => { if (document.fullscreenElement) document.exitFullscreen(); else host.requestFullscreen(); }),
    );
    this.el.append(this.world);
    host.replaceChildren(this.bar, this.el, code);
    this.el.addEventListener('wheel', (event) => {
      // Without Ctrl the page scrolls as usual.
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const box = this.el.getBoundingClientRect();
      this.zoom(Math.exp(-clamp(event.deltaY, -60, 60) / 150), event.clientX - box.left, event.clientY - box.top);
    }, { passive: false });
    drag(this.el, () => {
      const from = { x: this.x, y: this.y };
      return (dx, dy) => { this.touched ||= dx !== 0 || dy !== 0; this.x = from.x + dx; this.y = from.y + dy; this.show(); };
    }, () => 1);
    new ResizeObserver(() => { if (!this.touched) this.fit(); }).observe(this.el);
  }

  show() { this.world.style.transform = `translate(${this.x}px, ${this.y}px) scale(${this.scale})`; }

  zoom(by, x = this.el.clientWidth / 2, y = this.el.clientHeight / 2) {
    const next = clamp(this.scale * by, MIN_SCALE, MAX_SCALE);
    this.x = x - (x - this.x) * (next / this.scale);
    this.y = y - (y - this.y) * (next / this.scale);
    this.scale = next;
    this.touched = true;
    this.show();
  }

  /** Shows the whole picture, never larger than life. */
  fit() {
    const { left, top, right, bottom } = this.bounds();
    const [w, h] = [right - left + PAD * 2, bottom - top + PAD * 2];
    const width = this.el.clientWidth;
    if (!width) return;
    if (this.height) this.el.style.height = `${this.height}px`;
    else if (document.fullscreenElement !== this.el.parentElement) this.el.style.height = `${clamp(h * Math.min(1, width / w), 90, this.el.closest('.drawing') ? Math.max(320, innerHeight - 180) : 640)}px`;
    this.scale = clamp(Math.min(1, width / w, this.el.clientHeight / h), MIN_SCALE, 1);
    this.x = (width - (left + right) * this.scale) / 2;
    this.y = (this.el.clientHeight - (top + bottom) * this.scale) / 2;
    this.touched = false;
    this.show();
  }
}

function drawLine(kind, className = '') {
  const line = svg('path', { class: `line ${kind} ${className}` });
  const ends = [svg('path', { class: 'end' }), svg('path', { class: 'end' })];
  const set = (d, marks) => {
    line.setAttribute('d', d);
    marks.forEach((m, i) => {
      ends[i].setAttribute('d', m?.d ?? '');
      ends[i].classList.toggle('full', !!m?.fill);
      ends[i].classList.toggle('hollow', !!m?.hollow);
    });
  };
  return { parts: [line, ...ends], set };
}

/** Shapes and texts the server has placed; they do not move. */
function drawMarks(board, marks) {
  const texts = [];
  for (const m of marks) {
    const tone = m.tone ? `tone-${m.tone}` : '';
    if (m.kind === 'text') {
      const text = el('div', `mark-text ${m.look}`, m.text);
      const x = /\bleft\b/.test(m.look) ? '0' : /\bright\b/.test(m.look) ? '-100%' : '-50%';
      text.style.transform = `translate(${m.x}px, ${m.y}px) translate(${x}, -50%)`;
      texts.push(text);
    } else {
      board.lines.append(svg(m.kind, { class: `mark ${m.look} ${tone}`, ...(m.kind === 'path' ? { d: m.d } : { x: m.x, y: m.y, width: m.w, height: m.h, rx: 2 }) }));
    }
  }
  board.world.append(...texts);
}

/* ── graphs ── */

const same = (p, q) => p.x === q.x && p.y === q.y && p.w === q.w && p.h === q.h;
/** Whether two boxes come closer than `margin`. */
const near = (p, q, margin) => Math.abs(p.x - q.x) < (p.w + q.w) / 2 + margin && Math.abs(p.y - q.y) < (p.h + q.h) / 2 + margin;
const spans = (points) => points.slice(1).map((q, i) => {
  const p = points[i];
  return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, w: Math.abs(p.x - q.x), h: Math.abs(p.y - q.y) };
});

/** How often a line runs back beside itself, closer than `within`. */
export function turnsBack(points, within) {
  const parts = points.slice(1).map((q, i) => ({ p: points[i], q }));
  let count = 0;
  for (let i = 0; i < parts.length; i++) for (let j = i + 2; j < parts.length; j++) for (const [al, si] of [['x', 'y'], ['y', 'x']]) {
    const [s, t] = [parts[i], parts[j]];
    if ((s.q[al] - s.p[al]) * (t.q[al] - t.p[al]) >= 0 || Math.abs(s.p[si] - t.p[si]) > within) continue;
    if (Math.min(Math.max(s.p[al], s.q[al]), Math.max(t.p[al], t.q[al])) - Math.max(Math.min(s.p[al], s.q[al]), Math.min(t.p[al], t.q[al])) > 5) count++;
  }
  return count;
}

/** The straight line between two boxes, from edge to edge, moved aside by `aside`; null when one covers the middle of the other. */
export function direct(a, b, aside = 0) {
  const far = Math.hypot(b.x - a.x, b.y - a.y);
  if (!far) return null;
  const dir = { x: (b.x - a.x) / far, y: (b.y - a.y) / far };
  // Not past the corner of the smaller one.
  const off = clamp(aside, -Math.min(a.h, b.h) / 2 + 4, Math.min(a.h, b.h) / 2 - 4);
  const from = { x: a.x - dir.y * off, y: a.y + dir.x * off };
  const reach = (box, sign) => {
    const side = (d, half, shift) => (Math.abs(d) < 1e-6 ? Infinity : (half - Math.sign(d) * sign * shift) / Math.abs(d));
    return Math.min(side(dir.x, box.w / 2, -dir.y * off), side(dir.y, box.h / 2, dir.x * off));
  };
  const [first, last] = [reach(a, 1), far - reach(b, -1)];
  if (last <= first) return null;
  const at = (t) => ({ x: from.x + dir.x * t, y: from.y + dir.y * t });
  return { points: [at(first), at(last)], dirs: [dir, { x: -dir.x, y: -dir.y }], middle: at((first + last) / 2) };
}

/** Lines of these are drawn on a grid. What the server has placed itself keeps its short plain curves. */
const onGrid = (data) => !data.placed;
const isStack = (data, g) => data.groups[g]?.dir === 'stack';

/** Which nodes are in each group, at any depth. */
const membersOf = (data) => data.groups.map((_, g) => data.nodes.flatMap((n, i) => {
  for (let at = n.group; at !== NONE; at = data.groups[at].parent) if (at === g) return [i];
  return [];
}));

/** Gives the box of a node or, past them, of a group. A group reaches around what is in it, so it follows its blocks. */
function areas(data, boxes, members) {
  const count = data.nodes.length;
  const head = onGrid(data) ? GRID_HEAD : HEAD;
  const area = (item) => {
    if (item < count) return boxes[item];
    const g = item - count;
    const inside = [
      ...data.nodes.flatMap((n, i) => (n.group === g ? [boxes[i]] : [])),
      ...data.groups.flatMap((other, i) => (other.parent === g && members[i].length ? [area(count + i)] : [])),
    ];
    if (!inside.length) return { x: 0, y: 0, w: 0, h: 0 };
    const stack = isStack(data, g);
    const pad = stack ? STACK_PAD : PAD;
    const left = Math.min(...inside.map((b) => b.x - b.w / 2)) - (stack ? data.groups[g].inset : pad);
    const right = Math.max(...inside.map((b) => b.x + b.w / 2)) + pad;
    const top = Math.min(...inside.map((b) => b.y - b.h / 2)) - pad - (stack ? 0 : head);
    const bottom = Math.max(...inside.map((b) => b.y + b.h / 2)) + pad;
    return { x: (left + right) / 2, y: (top + bottom) / 2, w: right - left, h: bottom - top };
  };
  return area;
}

/**
 * Which of the lines in `kept` can stay without taking a bus apart. Where a line of a moved block arrives at another one,
 * the whole bus there is made again. Further on that is only done where the lines that stay leave no bus to join.
 */
function wholeBuses(links, kept, ways, hasMoved) {
  const left = new Set(kept);
  const ends = links.flatMap((l, i) => [0, 1].map((end) => {
    const dir = left.has(i) ? ways[i].dirs[end] : end ? l.into : l.out;
    return { i, end, key: `${end ? l.b : l.a}:${dir.x}:${dir.y}:${l.kinds[end]}` };
  }));
  const weight = (list) => list.reduce((sum, p) => sum + (links[p.i].weight ?? 1), 0);
  const groups = [...Map.groupBy(ends, (p) => p.key).values()].filter((list) => weight(list) >= BUS_FROM);
  const moved = links.map((l) => hasMoved(l.a) || hasMoved(l.b));
  // With very many lines that would take too long.
  for (let again = true, first = links.length <= 150; again; first = false) {
    again = false;
    for (const list of groups) {
      const old = list.filter((p) => left.has(p.i));
      if (!old.length || old.length === list.length) continue;
      const places = new Set(old.map((p) => { const { x, y } = ways[p.i].starts[p.end]; return `${x}:${y}`; }));
      const joinable = places.size === 1 && weight(old) > 1;
      if (joinable && !(first && list.some((p) => moved[p.i]))) continue;
      for (const p of old) left.delete(p.i);
      again = true;
    }
  }
  return left;
}

/**
 * Lays the lines of a graph on the grid. `boxes` are where the blocks are now. For every edge gives null or
 * { points, own, dirs, bused, label }, from its first block to its second. After `before`, an earlier result, only lines
 * of blocks that moved are laid again, lines such a block now stands on, and buses these are part of; all others stay.
 */
export function layLines(data, boxes, { merge = true, before = null, watch = false } = {}) {
  const count = data.nodes.length;
  const flat = data.dir === 'LR' || data.dir === 'RL';
  const members = membersOf(data);
  const area = areas(data, boxes, members);
  const areaAtFirst = areas(data, data.nodes, members);
  const all = [...boxes, ...data.groups.map((_, g) => area(count + g))];
  const moved = (item) => { const [now, then] = [all[item], areaAtFirst(item)]; return { x: now.x - then.x, y: now.y - then.y }; };

  const links = [];
  const linkOf = data.edges.map(() => null);
  const names = data.edges.map(() => null);
  const twins = new Map();
  const columns = new Map();
  const ways = data.edges.map((e, k) => {
    if (e.from === e.to || e.line === 'none') return null;
    const kinds = [e.start, e.end].map((m) => `${e.line} ${m} ${e.tone ?? ''}`);
    const leaf = [e.from, e.to].findIndex((i) => i < count && isStack(data, data.nodes[i].group));
    if (leaf >= 0) {
      // One line leads to a column and goes on along its side.
      const [hub, item] = leaf ? [e.from, e.to] : [e.to, e.from];
      const frame = count + data.nodes[item].group;
      if (!columns.has(frame)) {
        const down = Math.sign(all[frame].y - all[hub].y) || 1;
        const rail = snap(all[frame].x - all[frame].w / 2 + STACK_PAD);
        columns.set(frame, { rail, link: links.length });
        links.push({ a: hub, b: frame, out: { x: 0, y: down }, into: { x: 0, y: -down }, kinds: [kinds[1 - leaf], ''], label: null, fixed: [null, rail], weight: 0 });
      }
      const { rail, link } = columns.get(frame);
      links[link].weight++;
      linkOf[k] = link;
      return { leaf, rail, item };
    }
    const [a, b] = [all[e.from], all[e.to]];
    // A label moves half as far as each of its two blocks, and a line without one turns to where they are.
    const [da, db] = [moved(e.from), moved(e.to)];
    const apart = Math.min(1, Math.hypot(da.x - db.x, da.y - db.y) / STRAIGHT_AFTER);
    const straight = between(a, b, flat);
    const label = e.label ? (() => {
      const p = e.via[e.mid] ?? straight(0.5);
      const t = e.via.length ? (e.mid + 1) / (e.via.length + 1) : 0.5;
      const own = e.via.length ? { x: p.x + da.x * (1 - t) + db.x * t, y: p.y + da.y * (1 - t) + db.y * t } : p;
      const to = straight(t);
      return { x: snap(own.x + (to.x - own.x) * apart), y: snap(own.y + (to.y - own.y) * apart), w: textWidth(e.label) + 10, h: e.label.split('\n').length * 18 };
    })() : null;
    const still = apart === 0;
    // Where the label of a moved line goes is found out later.
    const [out] = sides(a, still && e.via.length ? { ...e.via[0], w: 0, h: 0, x: e.via[0].x + da.x, y: e.via[0].y + da.y } : still && label ? label : b, flat);
    const [, into] = sides(still && e.via.length ? { ...e.via.at(-1), w: 0, h: 0, x: e.via.at(-1).x + db.x, y: e.via.at(-1).y + db.y } : still && label ? label : a, b, flat);
    names[k] = label;
    // Lines of the same kinds between the same two blocks are one line with the labels of all.
    const pair = [e.from, e.to, ...kinds].join('\n');
    if (merge && twins.has(pair)) {
      linkOf[k] = twins.get(pair);
      links[linkOf[k]].weight++;
      return {};
    }
    twins.set(pair, links.length);
    linkOf[k] = links.length;
    links.push({ a: e.from, b: e.to, out, into, kinds, label, weight: 1 });
    return {};
  });

  const shown = data.groups.map((g, i) => i).filter((i) => members[i].length && !isStack(data, i));
  const placed = all.map((b, i) => ({
      ...b, pointed: ['diamond', 'circle', 'hexagon', 'start', 'stop'].includes(data.nodes[i]?.shape), open: i >= count && !isStack(data, i - count),
    }));
  const titles = shown.filter((i) => data.groups[i].label).map((i) => {
      const [a, w] = [all[count + i], textWidth(data.groups[i].label) + 20];
      return { x: a.x - a.w / 2 + w / 2, y: a.y - a.h / 2 + 13, w, h: 18 };
    }).concat(data.edges.filter((e) => e.from === e.to).map((e) => {
      // A line from a block to itself.
      const [a, w] = [all[e.from], 40 + (e.label ? textWidth(e.label) + 10 : 0)];
      return { x: a.x + (a.w + w) / 2, y: a.y, w, h: 26 };
    }));
  let kept = new Set();
  if (before?.merge === merge) {
    // Nor may a line pass right in front of a block, where the marks of its lines are.
    const news = [
      ...placed.filter((b, i) => !b.open && b.w > 0 && !same(b, before.placed[i])).map((b) => [b, 26]),
      ...titles.filter((b, i) => !same(b, before.titles[i])).map((b) => [b, 3]),
    ];
    links.forEach((l, i) => {
      const way = before.ways[i];
      if (!same(all[l.a], before.placed[l.a]) || !same(all[l.b], before.placed[l.b])) return;
      const parts = spans(way.points);
      if (news.some(([b, margin]) => parts.some((p) => near(p, b, margin)))) return;
      kept.add(i);
    });
    if (merge) kept = wholeBuses(links, kept, before.ways, (i) => !same(all[i], before.placed[i]));
    for (const i of kept) {
      const way = before.ways[i];
      Object.assign(links[i], { kept: way, out: way.dirs[0], into: way.dirs[1] });
    }
  }
  const task = {
    boxes: placed,
    titles,
    frames: shown.map((i) => all[count + i]),
    links,
    hints: data.edges.flatMap((e) => e.via),
    // After a drag the answer should come at once.
    merge, watch, ...(kept.size ? { rounds: 2, budget: 25 } : {}),
  };
  const walls = [...placed.filter((b) => !b.open && b.w > 0), ...titles];
  /** Lines go as if there were no labels. A line between two buses gets a part of its own where it would go by itself. */
  const lay = (list, more) => {
    const bare = list.map((l) => ({ ...l, label: null }));
    const point = (l) => (l.kept ? l : { ...l, label: { x: 0, y: 0, w: 0, h: 0 } });
    const { ways: rough } = route({ ...task, links: bare, rounds: 1, pull: 2, watch: false });
    const meets = spotLabels(bare.map(point), rough, walls).map((l) => (l.kept ? l.kept.meet : l.label));
    const back = (got) => got.ways.flatMap((w, k) => (!list[k].kept && turnsBack(w.points, 30) ? [k] : []));
    const by = (places, quick) => route({ ...task, ...more, ...(quick ? { rounds: 1, pull: 2, watch: false } : {}), links: bare.map((l, k) => ({ ...l, meet: places[k] })) });
    // Big diagrams try places for these points on a single round.
    const quick = list.length > 60;
    let got = by(meets, quick);
    // Without room for that part a line turns back beside itself. Then it meets elsewhere, or else joins one bus only.
    let crooked = back(got);
    if (crooked.length) {
      let places = meets;
      const attempt = (next) => {
        const other = by(next, quick);
        const left = back(other);
        if (left.length < crooked.length) [got, crooked, places] = [other, left, next];
      };
      const without = (some) => places.map((m, k) => (some.includes(k) ? null : m));
      // On a big diagram more tries after a drag would take too long.
      if (!(kept.size && list.length > 60) && list.length <= 150) {
        const single = by(without(crooked), quick).ways;
        const again = spotLabels(bare.map((l, k) => (crooked.includes(k) ? point(l) : { ...l, kept: single[k] })), single, walls);
        const first = crooked;
        attempt(places.map((m, k) => (first.includes(k) ? again[k].label : m)));
        if (crooked.length) attempt(places.map((m, k) => (first.includes(k) ? { ...cut(single[k].points, 0.5).at(-1), w: 0, h: 0 } : m)));
        for (const k of crooked.length <= 6 ? [...crooked] : []) if (crooked.includes(k)) attempt(without([k]));
      }
      if (crooked.length) attempt(without(crooked));
      if (quick) got = by(places);
    } else if (quick) got = by(meets);
    got.ways = got.ways.map((w, k) => (list[k].kept ? w : { ...w, meet: w.label, label: null }));
    const keys = got.ways.map((w, k) => [0, 1].map((end) => { const p = w.points.at(end ? -1 : 0); return `${end ? list[k].b : list[k].a} ${p.x} ${p.y} ${list[k].kinds[end]}`; }));
    const { lines, meets: spots, own, straightened } = straighten(got.ways, list, walls, keys);
    // Lines share other parts now, so the places between buses move too.
    if (straightened.size) got.ways = got.ways.map((w, k) => (list[k].kept ? w : { ...w, points: lines[k], own: own[k], meet: w.meet && spots[k] ? { ...spots[k], w: 0, h: 0 } : w.meet }));
    return got;
  };
  const started = performance.now();
  let laid = lay(links);
  // Between lines that stay there may be no room left; then all of them move, unless that would take too long.
  const bad = (s) => s.hits + s.over;
  if (kept.size && performance.now() - started < 120 && bad(laid.stats) > bad(before.stats)) {
    const again = lay(links.map((l) => ({ ...l, kept: undefined })), { pull: 2, rounds: 2, budget: 25 });
    if (bad(again.stats) < bad(laid.stats)) laid = again;
  }
  // Labels lie on top of the lines. One stays where it was as long as its line does and nothing has come there.
  const clear = (label) => !walls.some((b) => near(b, label, 4));
  const own = data.edges.map((_, k) => k).filter((k) => ways[k] && ways[k].leaf === undefined);
  const labels = data.edges.map(() => null);
  const rails = [...columns.values()].map(({ link }) => link);
  spotLabels([...own.map((k) => {
    const way = laid.ways[linkOf[k]];
    const old = before?.labels[k];
    const stays = old && way === links[linkOf[k]].kept && clear(old);
    return { line: linkOf[k], label: stays ? old : names[k], kept: stays ? way : undefined };
  }), ...rails.map((line) => ({ line, label: null }))], [...own.map((k) => linkOf[k]), ...rails].map((i) => laid.ways[i]), walls).slice(0, own.length).forEach((l, i) => { labels[own[i]] = l.label; });
  const lines = ways.map((way, k) => {
    if (!way) return null;
    const found = laid.ways[linkOf[k]];
    if (way.leaf === undefined) return { ...found, label: labels[k] };
    const box = boxes[way.item];
    const end = { x: box.x - box.w / 2, y: box.y };
    const turn = { x: way.rail, y: box.y };
    const line = {
      points: [...found.points, turn, end], own: [found.points[0], end], dirs: [found.dirs[0], { x: -1, y: 0 }], bused: [false, false],
      label: { x: (way.rail + 8 + end.x - 20) / 2, y: box.y },
    };
    return way.leaf ? line : { points: line.points.reverse(), own: line.own.reverse(), dirs: line.dirs.reverse(), bused: line.bused, label: line.label };
  });
  const hops = hopsOf(lines.map((l) => l && l.points));
  return {
    stats: laid.stats,
    cells: laid.cells,
    webs: laid.webs,
    ways: laid.ways,
    labels,
    placed, titles, merge,
    areas: shown.map((i) => ({ ...all[count + i], label: data.groups[i].label })),
    lines: lines.map((l, k) => l && { ...l, hops: hops[k] }),
  };
}

function graph(board, data) {
  const flat = data.dir === 'LR' || data.dir === 'RL';
  const count = data.nodes.length;
  const grid = onGrid(data);
  let merge = true;
  let laid = null;
  /** Where everything was when the drag began, and whether it has moved since. */
  let base = [];
  let dragged = false;
  /** Ends the animation that is running. */
  let finish = () => {};
  const boxes = data.nodes.map(({ x, y, w, h }) => ({ x, y, w, h }));
  const start = boxes.map((b) => ({ ...b }));
  const members = membersOf(data);
  const area = areas(data, boxes, members);
  const depth = (g) => (g === NONE ? 0 : 1 + depth(data.groups[g].parent));

  const linked = data.nodes.map((_, i) => data.edges.flatMap((e) => (e.from === i ? [e.to] : e.to === i ? [e.from] : [])).filter((k) => k !== i && k < count));
  /** Where a block may stop: every second cell, or level with a block it has a line to, so that this can be straight. */
  const hop = (items, from, axis, by) => {
    const to = Math.round(by / HOP) * HOP;
    if (items.length > 1) return to;
    const level = linked[items[0]].map((k) => rest[k][axis] - from[0][axis]).filter((v) => v % (HOP / 2) === 0 && Math.abs(v - by) <= HOP / 2);
    return level.length ? level.reduce((p, q) => (Math.abs(q - by) < Math.abs(p - by) ? q : p)) : to;
  };
  let carried = [];
  /** Where all blocks were when the drag began: those in the way come back once the held one has passed. */
  let rest = boxes;

  const parentOf = (item) => (item < count ? data.nodes[item].group : data.groups[item - count].parent);
  const inside = (item) => (item < count ? [item] : members[item - count]);
  /** Makes room around what is held, and then around each group it is in, which may have grown. */
  function makeRoom(held, ways) {
    for (let item = held; ; item = count + parentOf(item)) {
      const level = parentOf(item);
      const row = [...data.nodes.keys(), ...data.groups.map((_, g) => count + g)].filter((i) => parentOf(i) === level && inside(i).length);
      if (!ways.has(level)) ways.set(level, new Map());
      const gap = level !== NONE && isStack(data, level) ? { x: STACK_PAD, y: STACK_PAD } : flat ? { x: CLEAR_ALONG, y: CLEAR } : { x: CLEAR, y: CLEAR_ALONG };
      for (const [i, { x, y }] of push(row.map(area), row.indexOf(item), gap, ways.get(level))) for (const k of inside(row[i])) { boxes[k].x += x; boxes[k].y += y; }
      if (level === NONE) return;
    }
  }

  const moving = (items, held) => () => {
    const from = items.map((i) => ({ ...boxes[i] }));
    const last = { x: 0, y: 0 };
    finish();
    carried = items;
    rest = boxes.map((b) => ({ ...b }));
    const ways = new Map();
    if (grid) base = everything();
    return (dx, dy) => {
      if (grid) [dx, dy] = [hop(items, from, 'x', dx), hop(items, from, 'y', dy)];
      if (dx === last.x && dy === last.y) return;
      const [stepX, stepY] = [dx - last.x, dy - last.y];
      Object.assign(last, { x: dx, y: dy });
      const old = boxes.map(({ x, y }) => ({ x, y }));
      if (grid) boxes.forEach((b, i) => { b.x = rest[i].x; b.y = rest[i].y; });
      items.forEach((i, k) => { boxes[i].x = from[k].x + dx; boxes[i].y = from[k].y + dy; });
      if (grid) {
        makeRoom(held, ways);
        putBlocks();
        const mine = new Set(items);
        boxes.forEach((b, i) => { if (!mine.has(i) && (b.x !== old[i].x || b.y !== old[i].y)) wobble(blocks[i], slide(b.x - old[i].x, b.y - old[i].y)); });
        drawHeld(dx, dy);
        if (items.length <= SLIMY) for (const i of items) wobble(blocks[i], jump(boxes[i], stepX, stepY));
      } else draw();
      dragged = true;
    };
  };
  const settle = () => {
    if (!grid || !dragged) return;
    dragged = false;
    if (carried.length <= SLIMY) for (const i of carried) wobble(blocks[i], splat(boxes[i]));
    const before = laid;
    laid = layLines(data, boxes, { merge, before, watch: canPlay() });
    play(before);
  };
  const scale = () => board.scale;

  const frames = data.groups.map((g, i) => {
    const frame = el('div', isStack(data, i) ? 'group stack' : 'group');
    frame.style.zIndex = depth(i) - 100;
    const title = el('div', 'group-title', g.label);
    // A column has no title: it is moved by its frame.
    drag(isStack(data, i) ? frame : title, moving(members[i], count + i), scale, settle);
    if (!isStack(data, i)) frame.append(title);
    frame.hidden = !members[i].length;
    return frame;
  });

  const blocks = data.nodes.map((n, i) => {
    const block = el('div', `block ${n.shape}${n.tone ? ` toned tone-${n.tone}` : ''}`);
    Object.assign(block.style, { width: `${n.w}px`, height: `${n.h}px` });
    const path = outline(n.shape, n.w, n.h);
    if (path) {
      const back = svg('svg', { class: 'outline', width: n.w, height: n.h });
      back.append(svg('path', { d: path }));
      block.append(back);
    }
    block.append(el('span', 'block-label', n.label));
    if (n.rows.length) {
      const rows = el('div', 'block-rows');
      rows.append(...n.rows.map((r) => el('div', r ? '' : 'between', r)));
      block.append(rows);
    }
    drag(block, moving([i], i), scale, settle);
    block.addEventListener('pointerenter', () => focus(i));
    block.addEventListener('pointerleave', () => focus(-1));
    return block;
  });

  const wires = data.edges.map((e) => {
    const wire = drawLine(e.line, e.tone ? `toned tone-${e.tone}` : '');
    const label = e.label ? el('div', 'wire-label', e.label) : null;
    const texts = [e.near, e.far].map((t) => (t ? el('div', 'end-label', t) : null));
    return { ...wire, label, texts };
  });

  function focus(i) {
    if (board.el.querySelector('.held')) return;
    board.el.classList.toggle('focused', i >= 0);
    const near = new Set([i]);
    data.edges.forEach((e, k) => {
      const on = e.from === i || e.to === i;
      if (on) near.add(e.from).add(e.to);
      for (const part of [...wires[k].parts, wires[k].label, ...wires[k].texts]) part?.classList.toggle('on', on);
    });
    blocks.forEach((b, k) => b.classList.toggle('on', near.has(k)));
  }

  const shifted = (item, original) => {
    const now = area(item);
    return { x: now.x - original[item].x, y: now.y - original[item].y };
  };
  const origin = [...start, ...data.groups.map((_, g) => ({ ...area(count + g) }))];

  const everything = () => [...boxes.map((b) => ({ ...b })), ...data.groups.map((_, g) => ({ ...area(count + g) }))];

  function putBlocks() {
    blocks.forEach((b, i) => { b.style.transform = `translate(${boxes[i].x - boxes[i].w / 2}px, ${boxes[i].y - boxes[i].h / 2}px)`; });
    frames.forEach((f, g) => {
      const a = area(count + g);
      Object.assign(f.style, { transform: `translate(${a.x - a.w / 2}px, ${a.y - a.h / 2}px)`, width: `${a.w}px`, height: `${a.h}px` });
    });
  }

  function draw() {
    finish();
    putBlocks();
    if (!grid) { drawCurves(); return; }
    laid = layLines(data, boxes, { merge });
    data.edges.forEach((_, k) => putLine(k));
  }

  function waiting(k, on) {
    for (const part of [...wires[k].parts, wires[k].label, ...wires[k].texts]) part?.classList.toggle('waiting', on);
  }

  function putLine(k) {
      const e = data.edges[k];
      const line = laid.lines[k];
      waiting(k, false);
      if (e.from === e.to) { drawLoop(k, area(e.from)); return; }
      const { set, label, texts } = wires[k];
      if (!line) { set('', [null, null]); return; }
      const { points, own, dirs, bused } = line;
      set(rounded(points, undefined, line.hops), [mark(e.start, points[0], dirs[0]), mark(e.end, points.at(-1), dirs[1])]);
      if (label) label.style.transform = `translate(${line.label.x}px, ${line.label.y}px) translate(-50%, -50%)`;
      texts.forEach((text, i) => {
        if (!text) return;
        // Beside the line, past its mark, and where a bus is shared on the part that is only its own.
        const [p, dir] = [own[i], dirs[i]];
        const off = bused[i] ? 8 : 22;
        text.style.transform = `translate(${p.x + dir.x * off + (dir.x ? 0 : 6)}px, ${p.y + dir.y * off - (dir.x ? 10 : 0)}px) translate(${dir.x ? '-50%' : '0'}, -50%)`;
      });
  }

  /** Edges between the same two items stand side by side while they are straight. */
  const twins = [...Map.groupBy(data.edges.keys(), (k) => [data.edges[k].from, data.edges[k].to].sort((p, q) => p - q).join()).values()];
  const asideOf = data.edges.map(() => 0);
  for (const list of twins) list.forEach((k, i) => { asideOf[k] = (i - (list.length - 1) / 2) * 20 * (data.edges[k].from > data.edges[k].to ? -1 : 1); });

  /** While a block is held, its lines run straight; what is dragged along as a whole keeps its lines, and the rest stays. */
  function drawHeld(dx, dy) {
    const now = everything();
    const how = now.map((b, i) => (same(b, base[i]) ? 'still' : same(b, { ...base[i], x: base[i].x + dx, y: base[i].y + dy }) ? 'along' : 'changed'));
    data.edges.forEach((e, k) => {
      if (e.from === e.to) { drawLoop(k, now[e.from]); return; }
      if (!laid.lines[k]) return;
      const { set, label, texts } = wires[k];
      if (how[e.from] === 'still' && how[e.to] === 'still') { putLine(k); return; }
      if (how[e.from] === 'along' && how[e.to] === 'along') {
        const { points, dirs, label: at } = laid.lines[k];
        const on = points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
        set(rounded(on), [mark(e.start, on[0], dirs[0]), mark(e.end, on.at(-1), dirs[1])]);
        if (label) label.style.transform = `translate(${at.x + dx}px, ${at.y + dy}px) translate(-50%, -50%)`;
        texts.forEach((t) => t?.classList.toggle('waiting', true));
        return;
      }
      const line = direct(now[e.from], now[e.to], asideOf[k]);
      waiting(k, false);
      texts.forEach((t) => t?.classList.toggle('waiting', true));
      label?.classList.toggle('waiting', !line);
      if (!line) { set('', [null, null]); return; }
      set(rounded(line.points), [mark(e.start, line.points[0], line.dirs[0]), mark(e.end, line.points[1], line.dirs[1])]);
      if (label) label.style.transform = `translate(${line.middle.x}px, ${line.middle.y}px) translate(-50%, -50%)`;
    });
  }

  const canPlay = () => typeof requestAnimationFrame === 'function' && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  /** Shows how the new lines were found: the cells the search has visited spread as a web, then the lines grow. */
  function play(before) {
    const text = (line) => line && rounded(line.points);
    const fresh = [...data.edges.keys()].filter((k) => laid.lines[k] && text(laid.lines[k]) !== text(before.lines[k]));
    const isFresh = new Set(fresh);
    data.edges.forEach((_, k) => { if (!isFresh.has(k)) putLine(k); });
    if (!canPlay() || !fresh.length) { fresh.forEach(putLine); return; }

    fresh.forEach((k) => waiting(k, true));
    const share = Math.floor(WEB_SIZE / Math.max(1, laid.webs.length));
    const steps = Array.from({ length: WEB_STEPS }, () => '');
    for (const { steps: way } of laid.webs) {
      const size = Math.min(share, way.length / 2);
      for (let i = 0; i < size; i++) steps[Math.floor((i / size) * WEB_STEPS)] += `M${way[2 * i].x},${way[2 * i].y}L${way[2 * i + 1].x},${way[2 * i + 1].y}`;
    }
    const web = svg('g', { class: 'web' });
    board.lines.append(web);
    // A line grows from the block that has moved.
    const backward = new Map(fresh.map((k) => {
      const { from, to } = data.edges[k];
      return [k, same(laid.placed[from], before.placed[from]) && !same(laid.placed[to], before.placed[to])];
    }));

    let frame = 0;
    let shown = 0;
    let growing = false;
    let began = null;
    finish = () => {
      cancelAnimationFrame(frame);
      web.remove();
      fresh.forEach(putLine);
      finish = () => {};
    };
    const step = (time) => {
      began ??= time;
      const past = time - began;
      for (; shown < WEB_STEPS && shown <= (past / WEB_TIME) * WEB_STEPS; shown++) web.append(svg('path', { d: steps[shown] }));
      if (past >= WEB_TIME + GROW_TIME) { finish(); return; }
      if (past >= WEB_TIME) {
        if (!growing) { growing = true; fresh.forEach(putLine); }
        const part = (past - WEB_TIME) / GROW_TIME;
        web.style.opacity = String(1 - part);
        for (const k of fresh) {
          const { points, dirs, hops } = laid.lines[k];
          const e = data.edges[k];
          const turned = backward.get(k);
          const marks = [mark(e.start, points[0], dirs[0]), mark(e.end, points.at(-1), dirs[1])];
          marks[turned ? 0 : 1] = null;
          wires[k].set(rounded(cut(turned ? points.toReversed() : points, 1 - (1 - part) ** 2), undefined, hops), marks);
        }
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  function drawLoop(k, box) {
    const e = data.edges[k];
    const { set, label } = wires[k];
    const [x, y] = [box.x + box.w / 2, box.y];
    const right = { x: 1, y: 0 };
    set(`M${x},${y - 9}C${x + 46},${y - 26} ${x + 46},${y + 26} ${x},${y + 9}`, [mark(e.start, { x, y: y - 9 }, right), mark(e.end, { x, y: y + 9 }, right)]);
    if (label) label.style.transform = `translate(${x + 38}px, ${y}px) translate(0, -50%)`;
  }

  function drawCurves() {
    // Moved together, two blocks keep their line as it was. Moved apart, the line loses the bends that only
    // made sense in the first layout, until it runs straight from one to the other.
    const routes = data.edges.map((e, k) => {
      const [a, b] = [area(e.from), area(e.to)];
      const [da, db] = [shifted(e.from, origin), shifted(e.to, origin)];
      const loose = Math.min(1, Math.hypot(da.x - db.x, da.y - db.y) / STRAIGHT_AFTER);
      const direct = loose > 0 && e.from !== e.to ? between(a, b, flat) : null;
      const via = loose === 1 ? [] : e.via.map((p, k) => {
        const t = (k + 1) / (e.via.length + 1);
        const own = { x: p.x + da.x * (1 - t) + db.x * t, y: p.y + da.y * (1 - t) + db.y * t };
        const to = direct?.(t) ?? own;
        return { x: own.x + (to.x - own.x) * loose, y: own.y + (to.y - own.y) * loose, w: 0, h: 0 };
      });
      const [out] = sides(a, via[0] ?? b, flat);
      const [, into] = sides(via.at(-1) ?? a, b, flat);
      return { a, b, via, out, into, direct };
    });

    // Lines on one side of a block stand next to each other, in the order of where they go.
    const ports = new Map();
    const port = (item, dir, k, end, toward) => {
      const key = `${item}:${dir.x}:${dir.y}`;
      if (!ports.has(key)) ports.set(key, { item, dir, list: [] });
      ports.get(key).list.push({ k, end, order: dir.x ? toward.y : toward.x });
    };
    routes.forEach((r, k) => {
      const e = data.edges[k];
      if (e.from === e.to) return;
      port(e.from, r.out, k, 0, r.via[0] ?? r.b);
      port(e.to, r.into, k, 1, r.via.at(-1) ?? r.a);
    });
    const offsets = data.edges.map(() => [0, 0]);
    for (const { item, dir, list } of ports.values()) {
      const pointed = ['diamond', 'circle', 'hexagon', 'start', 'stop'].includes(data.nodes[item]?.shape);
      const { w, h } = area(item);
      const step = pointed ? 0 : Math.min(22, ((dir.x ? h : w) - 12) / list.length);
      list.sort((p, q) => p.order - q.order).forEach((p, i) => { offsets[p.k][p.end] = (i - (list.length - 1) / 2) * step; });
    }

    routes.forEach((r, k) => {
      const e = data.edges[k];
      const { set, label, texts } = wires[k];
      if (e.from === e.to) { drawLoop(k, r.a); return; }
      const edgePoint = (box, dir, offset) => ({
        x: box.x + (dir.x * box.w) / 2 + (dir.x ? 0 : offset), y: box.y + (dir.y * box.h) / 2 + (dir.y ? 0 : offset),
      });
      const first = { ...edgePoint(r.a, r.out, offsets[k][0]), out: r.out };
      const last = { ...edgePoint(r.b, r.into, offsets[k][1]), in: r.into };
      const middle = r.via.map((p, i) => {
        const next = r.via[i + 1] ?? last;
        const before = r.via[i - 1] ?? first;
        return { x: p.x, y: p.y, t: { x: (next.x - before.x) / 6, y: (next.y - before.y) / 6 } };
      });
      set(curve([first, ...middle, last]), [mark(e.start, first, r.out), mark(e.end, last, r.into)]);
      if (label) {
        const at = r.via[e.mid] ?? r.direct?.(e.via.length ? (e.mid + 1) / (e.via.length + 1) : 0.5) ?? { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 };
        label.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -50%)`;
      }
      [[first, r.out], [last, r.into]].forEach(([p, dir], i) => {
        // Beside the line, past its mark.
        const [x, y] = [p.x + dir.x * 22 + (dir.x ? 0 : 6), p.y + dir.y * 22 - (dir.x ? 10 : 0)];
        if (texts[i]) texts[i].style.transform = `translate(${x}px, ${y}px) translate(${dir.x ? '-50%' : '0'}, -50%)`;
      });
    });
  }

  drawMarks(board, data.marks);
  const title = data.title ? el('div', 'board-title', data.title) : null;
  if (title) board.world.append(title);
  board.lines.append(...wires.flatMap((w) => w.parts));
  board.world.prepend(...frames);
  board.world.append(...wires.flatMap((w) => [w.label, ...w.texts]).filter(Boolean), ...blocks);
  board.onReset = () => { boxes.forEach((b, i) => Object.assign(b, start[i])); draw(); };
  // The button only shows where it changes something.
  const sides3 = data.edges.flatMap((e) => [`${e.from} out`, `${e.to} in`]);
  if (grid && sides3.some((s) => sides3.filter((o) => o === s).length >= BUS_FROM)) {
    const toggle = el('button', 'btn', t('buses'));
    toggle.type = 'button';
    toggle.title = t('Bring the lines of one block together');
    toggle.setAttribute('aria-pressed', 'true');
    toggle.onclick = () => { merge = !merge; toggle.setAttribute('aria-pressed', String(merge)); draw(); };
    board.bar.prepend(toggle);
  }
  board.bounds = () => {
    const all = [...boxes, ...data.groups.flatMap((_, g) => (members[g].length ? [area(count + g)] : [])), ...(grid ? laid.lines.flatMap((l) => (l ? [...l.points.map((p) => ({ ...p, w: 4, h: 4 })), ...(l.label ? [{ w: 60, h: 20, ...l.label }] : [])] : [])) : data.edges.flatMap((e) => e.via.map((p) => ({ ...p, w: 60, h: 20 }))))];
    if (data.marks.length) all.push({ x: (data.left + data.wide) / 2, y: (data.top + data.tall) / 2, w: data.wide - data.left, h: data.tall - data.top });
    if (!all.length) return { left: 0, top: 0, right: 0, bottom: 0 };
    const loops = data.edges.filter((e) => e.from === e.to).map((e) => {
      const b = area(e.from);
      return b.x + b.w / 2 + 40 + (e.label ? textWidth(e.label) + 10 : 0);
    });
    const box = {
      left: Math.min(...all.map((b) => b.x - b.w / 2)), right: Math.max(...all.map((b) => b.x + b.w / 2), ...loops),
      top: Math.min(...all.map((b) => b.y - b.h / 2)), bottom: Math.max(...all.map((b) => b.y + b.h / 2)),
    };
    if (title) {
      const [middle, half] = [(box.left + box.right) / 2, textWidth(data.title) * 0.6];
      const tall = data.title.split('\n').length * 20;
      title.style.transform = `translate(${middle}px, ${box.top - 12 - tall}px) translate(-50%, 0)`;
      Object.assign(box, { left: Math.min(box.left, middle - half), right: Math.max(box.right, middle + half), top: box.top - 12 - tall });
    }
    return box;
  };
  draw();
}

/* ── sequences ── */

const CHAR = 7.4;
const textWidth = (text) => Math.max(...text.split('\n').map((l) => l.length)) * CHAR;
const textHeight = (text) => text.split('\n').length * 17;

/** Where columns stand so that every message fits between its two people. `order[i]` is who stands i-th. */
export function columns(data, order) {
  const place = new Map(order.map((p, i) => [p, i]));
  const width = data.people.map((p) => Math.max(70, textWidth(p.label) + 28));
  const x = [];
  order.forEach((p, i) => {
    let at = i ? x[i - 1] + (width[order[i - 1]] + width[p]) / 2 + 30 : width[p] / 2;
    for (const s of data.steps) {
      if (!['message', 'over', 'left', 'right'].includes(s.kind)) continue;
      const [a, b] = [place.get(s.from), place.get(s.to)].sort((m, n) => m - n);
      const need = textWidth(s.text) + 30;
      if (a !== b && b === i && s.kind === 'message') at = Math.max(at, x[a] + need);
      // A message to oneself and a note take room beside the line or on both sides of it.
      if (a === b && a === i - 1 && (s.kind === 'message' || s.kind === 'right')) at = Math.max(at, x[a] + need + 30);
      if (a === b && i && a === i && s.kind === 'left') at = Math.max(at, x[i - 1] + need + 30);
      if (a === b && s.kind === 'over' && i && (a === i || a === i - 1)) at = Math.max(at, x[i - 1] + need / 2 + 40);
    }
    x.push(at);
  });
  return { x: new Map(order.map((p, i) => [p, x[i]])), width };
}

function sequence(board, data) {
  const everyone = data.people.map((_, i) => i);
  let order = [...everyone];
  let size = { left: 0, top: 0, right: 0, bottom: 0 };
  let held = null;
  const layer = el('div', 'sequence');
  const headHeight = Math.max(34, ...data.people.map((p) => textHeight(p.label) + 16));

  const heads = data.people.map((p, i) => {
    const head = el('div', p.actor ? 'person actor' : 'person', p.label);
    drag(head, () => {
      const from = columns(data, order).x.get(i);
      return (dx) => {
        held = { who: i, x: from + dx };
        // The column changes places with a neighbour once it is past the middle of it.
        const { x } = columns(data, order);
        const at = order.indexOf(i);
        const swap = (other) => { [order[at], order[other]] = [order[other], order[at]]; };
        if (at > 0 && held.x < x.get(order[at - 1])) swap(at - 1);
        else if (at < order.length - 1 && held.x > x.get(order[at + 1])) swap(at + 1);
        draw();
      };
    }, () => board.scale, () => { held = null; draw(); });
    return head;
  });

  function draw() {
    const { x: xs, width } = columns(data, order);
    if (held) xs.set(held.who, held.x);
    const lines = [];
    const texts = [];
    const active = new Map();
    const open = [];
    const text = (className, content, x, y, w, h) => {
      const t = el('div', className, content);
      Object.assign(t.style, { transform: `translate(${x}px, ${y}px)` });
      if (w) t.style.width = `${w}px`;
      if (h) t.style.height = `${h}px`;
      texts.push(t);
    };
    const shapes = [];
    const all = [...xs.values()];
    let [left, right] = [Math.min(...everyone.map((p) => xs.get(p) - width[p] / 2)), Math.max(...everyone.map((p) => xs.get(p) + width[p] / 2))];
    const outer = [Math.min(...all) - 40, Math.max(...all) + 40];
    let y = headHeight + 20;
    let number = 0;
    const edge = (p, toward) => xs.get(p) + (active.get(p)?.length ? 5 * Math.sign(toward - xs.get(p)) : 0);
    const stop = (p, at) => {
      const from = active.get(p)?.pop();
      if (from !== undefined) shapes.push(svg('rect', { class: 'active', x: xs.get(p) - 5, y: from, width: 10, height: Math.max(8, at - from) }));
    };

    for (const s of data.steps) {
      if (s.kind === 'message') {
        const label = data.numbered ? `${++number}. ${s.text}` : s.text;
        const tall = label ? textHeight(label) : 0;
        y += tall + 12;
        const wire = drawLine(s.line);
        if (s.from === s.to) {
          const x = xs.get(s.from) + (active.get(s.from)?.length ? 5 : 0);
          wire.set(`M${x},${y - 6}h24a6,6 0 0 1 6,6v8a6,6 0 0 1 -6,6h-24`, [mark(s.head === 'both' ? 'arrow' : s.head, { x, y: y + 14 }, { x: 1, y: 0 })]);
          if (label) text('message', label, x + 38, y - 4 - tall / 2);
          right = Math.max(right, x + 46 + textWidth(label));
          y += 18;
        } else {
          const [a, b] = [edge(s.from, xs.get(s.to)), edge(s.to, xs.get(s.from))];
          const dir = { x: Math.sign(a - b), y: 0 };
          wire.set(`M${a},${y}L${b},${y}`, [mark(s.head === 'both' ? 'arrow' : s.head, { x: b, y }, dir), s.head === 'both' ? mark('arrow', { x: a, y }, { x: -dir.x, y: 0 }) : null]);
          if (label) text('message between', label, Math.min(a, b), y - tall - 3, Math.abs(a - b));
        }
        lines.push(...wire.parts);
        y += 10;
      } else if (s.kind === 'on') {
        if (!active.has(s.from)) active.set(s.from, []);
        active.get(s.from).push(y - 10);
      } else if (s.kind === 'off') {
        stop(s.from, y - 8);
      } else if (s.kind === 'open') {
        y += 10;
        open.push({ top: y, text: s.text, parts: [], inset: open.length * 7 });
        y += s.text ? textHeight(s.text) + 10 : 6;
      } else if (s.kind === 'else' && open.length) {
        y += 8;
        open.at(-1).parts.push({ y, text: s.text });
        y += textHeight(s.text) + 8;
      } else if (s.kind === 'close' && open.length) {
        const box = open.pop();
        y += 10;
        const [from, to] = [outer[0] + box.inset, outer[1] - box.inset];
        shapes.push(svg('rect', { class: 'frame', x: from, y: box.top, width: to - from, height: y - box.top, rx: 2 }));
        if (box.text) text('frame-title', box.text, from, box.top);
        for (const p of box.parts) {
          lines.push(svg('path', { class: 'line dotted split', d: `M${from},${p.y}H${to}` }));
          text('frame-part', p.text, from + 8, p.y + 3);
        }
        y += 6;
      } else if (s.text) {
        const w = Math.max(60, textWidth(s.text) + 20);
        const h = textHeight(s.text) + 12;
        const [a, b] = [xs.get(s.from), xs.get(s.to)];
        const span = Math.max(w, Math.abs(a - b) + 40);
        const x = s.kind === 'left' ? a - w - 12 : s.kind === 'right' ? a + 12 : (a + b) / 2 - span / 2;
        y += 8;
        text('remark', s.text, x, y, s.kind === 'over' ? span : w, h);
        left = Math.min(left, x);
        right = Math.max(right, x + (s.kind === 'over' ? span : w));
        y += h + 6;
      }
    }
    y += 14;
    for (const [p, starts] of active) while (starts.length) stop(p, y);
    const posts = everyone.map((p) => svg('path', { class: 'line post', d: `M${xs.get(p)},${headHeight}V${y}` }));
    heads.forEach((head, p) => Object.assign(head.style, { transform: `translate(${xs.get(p) - width[p] / 2}px, 0)`, width: `${width[p]}px`, height: `${headHeight}px` }));
    board.lines.replaceChildren(...shapes.filter((s) => s.classList.contains('frame')), ...posts, ...shapes.filter((s) => !s.classList.contains('frame')), ...lines);
    layer.replaceChildren(...texts);
    size = { left: Math.min(left, outer[0]), top: 0, right: Math.max(right, outer[1]), bottom: y };
  }

  board.world.append(layer, ...heads);
  board.onReset = () => { order = [...everyone]; draw(); };
  board.bounds = () => size;
  draw();
}

/** Turns the diagrams the server left in `box` into live ones. */
export function showDiagrams(box) {
  for (const host of box.querySelectorAll('.diagram[data-diagram]')) {
    const source = host.textContent;
    const data = JSON.parse(host.dataset.diagram);
    host.removeAttribute('data-diagram');
    const board = new Board(host, source);
    if (data.kind === 'sequence') sequence(board, data); else graph(board, data);
    board.fit();
    host.board = board;
  }
}

/**
 * Lines on a grid. Every line is found by A* and runs along the axes; blocks, labels and titles are walls. Lines of one
 * kind that share a block grow as a tree: the search for the next one starts from every point already drawn.
 * Boxes are { x, y, w, h } with x, y in the middle, directions are outward from a block.
 */

export const CELL = 10;
/** Two lines are a bus already: what counts is that they go the same way. */
export const BUS_FROM = 2;
const CORNER = 7;
/** A line runs straight at least this far from a block, to have room for its mark. */
const STUB = 20;
/** Free lines around the picture. */
const OUTSIDE = 10;
/** Lines closer than this look like one. */
const CLOSE = 6;

/** Costs, in cells. What costs WALL or OVER is only taken when there is no other way, so a line is never lost. */
const [BEND, CROSS, TOUCH, ALONG, WALL, OVER] = [12, 15, 150, 6, 400, 400];
/** Going along the ready part of a bus is cheap, but not free: a line should not go far around to join. */
const RIDE = 0.85;

const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];
const turnOf = (d) => (d.x ? (d.x > 0 ? 0 : 2) : d.y > 0 ? 1 : 3);
const back = (d) => (d + 2) & 3;
export const snap = (v) => Math.round(v / CELL) * CELL;

/** How wide and high a line hops over another one. */
const HOP = 5;

/** A path along straight parts with round corners. At the places in `hops`, on its level parts, it hops over another line. */
export function rounded(points, r = CORNER, hops = []) {
  const p = points.filter((q, i) => !i || Math.abs(q.x - points[i - 1].x) + Math.abs(q.y - points[i - 1].y) > 0.5);
  let d = `M${p[0].x},${p[0].y}`;
  const to = (a, b, q) => {
    if (a.y === b.y) {
      const way = Math.sign(b.x - a.x);
      const end = q.x * way;
      const over = hops.filter((h) => h.y === a.y && (h.x - a.x) * way > 0).map((h) => h.x * way).sort((s, t) => s - t);
      for (let i = 0; i < over.length; i++) {
        const from = over[i];
        // Lines close to each other are passed in one hop.
        while (over[i + 1] - over[i] <= HOP * 2) i++;
        if (from - HOP >= end) break;
        const [half, middle] = [(over[i] - from) / 2 + HOP, (over[i] + from) / 2];
        const arc = `L${(from - HOP) * way},${a.y}A${half},${HOP} 0 0 ${way > 0 ? 1 : 0} `;
        // A line that is still growing may end in the middle of a hop.
        if (end < middle + half) { d += `${arc}${q.x},${a.y - HOP * Math.sqrt(1 - ((end - middle) / half) ** 2)}`; return; }
        d += `${arc}${(over[i] + HOP) * way},${a.y}`;
      }
    }
    d += `L${q.x},${q.y}`;
  };
  for (let i = 1; i < p.length; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]];
    if (!c) { to(a, b, b); break; }
    const [before, after] = [Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(c.x - b.x, c.y - b.y)];
    const cut = Math.min(r, before / 2, after / 2);
    const at = (q, len) => ({ x: b.x + ((q.x - b.x) / len) * cut, y: b.y + ((q.y - b.y) / len) * cut });
    to(a, b, at(a, before));
    const end = at(c, after);
    d += `Q${b.x},${b.y} ${end.x},${end.y}`;
  }
  return d;
}

/** Where each of the `lines`, lists of points or null, has to hop on its level parts over another one that runs up and down. */
export function hopsOf(lines) {
  const upright = lines.flatMap((l) => (l ? l.slice(1).flatMap((q, i) => (q.x === l[i].x && q.y !== l[i].y ? [{ x: q.x, y1: Math.min(q.y, l[i].y), y2: Math.max(q.y, l[i].y) }] : [])) : []));
  const room = CORNER + HOP;
  return lines.map((l) => (l ? l.slice(1).flatMap((q, i) => {
    const [y, x1, x2] = [q.y, Math.min(q.x, l[i].x) + room, Math.max(q.x, l[i].x) - room];
    if (l[i].y !== y) return [];
    return [...new Set(upright.filter((o) => o.x >= x1 && o.x <= x2 && o.y1 < y && o.y2 > y).map((o) => o.x))].map((x) => ({ x, y }));
  }) : []));
}

/** The first part of a path, up to a share of its length. */
export function cut(points, share) {
  const sizes = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  let left = sizes.reduce((sum, v) => sum + v, 0) * share;
  const out = [points[0]];
  for (let i = 0; i < sizes.length; i++) {
    const [p, q] = [points[i], points[i + 1]];
    if (sizes[i] >= left) { const t = sizes[i] ? left / sizes[i] : 0; out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }); break; }
    left -= sizes[i];
    out.push(q);
  }
  return out;
}

/* ── places on the sides of blocks ── */

const edgeOf = (box, dir) => (dir.x ? box.x + (dir.x * box.w) / 2 : box.y + (dir.y * box.h) / 2);

/**
 * Gives each end of each line a slot: { item, dir, ends, at, reach }, where `at` is the place along the side and `reach`
 * the place across it where the line may turn. Ends on one bus share a slot.
 */
/** Shifts single ends along their sides so that a line between facing sides needs no small step. */
function alignSlots(boxes, links, slots, slotOf) {
  const sides = Map.groupBy(slots, (s) => `${s.item}:${s.dir.x}:${s.dir.y}`);
  const fits = (s, at, k, end) => {
    if (s.held || s.ends.length > 1 || boxes[s.item].pointed || links[k].fixed?.[end] != null) return false;
    const box = boxes[s.item];
    const [middle, size] = s.dir.x ? [box.y, box.h] : [box.x, box.w];
    if (Math.abs(at - middle) > (size - 12) / 2) return false;
    return sides.get(`${s.item}:${s.dir.x}:${s.dir.y}`).every((o) => o === s || (Math.abs(o.at - at) >= CELL * 2 && Math.sign(o.at - at) === Math.sign(o.at - s.at)));
  };
  links.forEach((l, k) => {
    const [s, t] = slotOf[k];
    if (l.kept || s.dir.x !== -t.dir.x || s.dir.y !== -t.dir.y) return;
    const gap = Math.abs(s.at - t.at);
    if (!gap || gap > CELL * 4) return;
    if (fits(s, t.at, k, 0)) s.at = t.at;
    else if (fits(t, s.at, k, 1)) t.at = s.at;
  });
}

function makeSlots({ boxes, links, merge }) {
  const sides = new Map();
  links.forEach((link, k) => [link.a, link.b].forEach((item, end) => {
    const dir = end ? link.into : link.out;
    const key = `${item}:${dir.x}:${dir.y}`;
    if (!sides.has(key)) sides.set(key, { item, dir, ends: [] });
    const toward = link.label ?? boxes[end ? link.a : link.b];
    sides.get(key).ends.push({ k, end, order: dir.x ? toward.y : toward.x });
  }));

  // Lines that stay keep their places. A new line may join a bus among them.
  const slotOf = links.map(() => [null, null]);
  const held = [];
  links.forEach(({ a, b, kept, kinds }, k) => kept?.starts.forEach((start, end) => {
    const item = end ? b : a;
    const dir = kept.dirs[end];
    let slot = held.find((s) => s.item === item && s.start.x === start.x && s.start.y === start.y);
    if (!slot) held.push(slot = { item, dir, ends: [], start, edge: kept.points.at(end ? -1 : 0), at: dir.x ? start.y : start.x, kind: kinds[end], held: true });
    slot.ends.push({ k, end, order: slot.at });
    slotOf[k][end] = slot;
  }));
  const weigh = (ends) => ends.reduce((sum, p) => sum + (links[p.k].weight ?? 1), 0);
  if (merge && held.length) {
    const buses = held.filter((s) => weigh(s.ends) > 1);
    for (const { item, dir, ends } of sides.values()) for (const p of ends) {
      const { label, meet, kinds } = links[p.k];
      if (slotOf[p.k][p.end] || (!label && !meet && slotOf[p.k][1 - p.end])) continue;
      const bus = buses.find((s) => s.item === item && s.dir.x === dir.x && s.dir.y === dir.y && s.kind === kinds[p.end]);
      if (bus) { bus.ends.push(p); slotOf[p.k][p.end] = bus; }
    }
  }
  if (merge) {
    const groups = [...sides.values()].flatMap(({ item, dir, ends }) => [...Map.groupBy(ends, (p) => links[p.k].kinds[p.end]).values()].map((alike) => ({ item, dir, ends: alike })));
    groups.sort((p, q) => weigh(q.ends) - weigh(p.ends));
    for (const g of groups) {
      // Without a place of its own between them, a line could join two buses at once and seem to lead where it does not.
      const ends = g.ends.filter((p) => !slotOf[p.k][p.end] && (links[p.k].label || links[p.k].meet || !slotOf[p.k][1 - p.end]));
      // A bus that has lost lines to other buses stays one down to two of them.
      if (weigh(g.ends) < BUS_FROM || (weigh(ends) < BUS_FROM && ends.length < 2)) continue;
      const slot = { item: g.item, dir: g.dir, ends };
      for (const p of ends) slotOf[p.k][p.end] = slot;
    }
  }

  const slots = [];
  for (const { item, dir, ends } of sides.values()) {
    const own = new Set();
    for (const p of ends) own.add(slotOf[p.k][p.end] ??= { item, dir, ends: [p] });
    const list = [...own];
    for (const s of list) s.order = s.ends.reduce((sum, p) => sum + p.order, 0) / s.ends.length;
    list.sort((p, q) => p.order - q.order);
    slots.push(...list);
  }

  // Only the tip of a pointed shape can hold a line, so more of them move to its free sides.
  const taken = new Set(slots.map((s) => `${s.item}:${s.dir.x}:${s.dir.y}`));
  for (const { item, dir } of [...sides.values()]) {
    if (!boxes[item].pointed) continue;
    const list = slots.filter((s) => s.item === item && s.dir === dir && !s.held);
    const tip = held.some((s) => s.item === item && s.dir.x === dir.x && s.dir.y === dir.y);
    const middle = dir.x ? boxes[item].y : boxes[item].x;
    for (const s of list.sort((p, q) => Math.abs(q.order - middle) - Math.abs(p.order - middle)).slice(0, tip ? undefined : -1)) {
      const sign = Math.sign(s.order - middle) || 1;
      const to = [sign, -sign].map((v) => (dir.x ? { x: 0, y: v } : { x: v, y: 0 })).find((d) => !taken.has(`${item}:${d.x}:${d.y}`));
      if (!to) break;
      taken.add(`${item}:${to.x}:${to.y}`);
      s.dir = to;
    }
  }

  for (const list of Map.groupBy(slots, (s) => `${s.item}:${s.dir.x}:${s.dir.y}`).values()) {
    const { item, dir } = list[0];
    const box = boxes[item];
    const [middle, room] = dir.x ? [box.y, box.h - 12] : [box.x, box.w - 12];
    const taken = list.filter((s) => s.held).map((s) => s.at);
    if (taken.length) {
      const free = [middle];
      for (let v = CELL; v <= room / 2 && !box.pointed; v += CELL) free.push(middle - v, middle + v);
      for (const s of list) {
        if (s.held) continue;
        const price = (v) => { const gap = Math.min(...taken.map((t) => Math.abs(t - v))); return (gap >= CELL * 2 ? 0 : gap >= CELL ? 1e4 : 1e6) + Math.abs(v - s.order); };
        s.at = free.reduce((p, q) => (price(q) < price(p) ? q : p));
        for (const { k, end } of s.ends) s.at = links[k].fixed?.[end] ?? s.at;
        taken.push(s.at);
      }
      continue;
    }
    const wide = [CELL * 2, CELL].find((step) => (list.length - 1) * step <= room);
    const step = box.pointed ? 0 : wide ?? room / list.length;
    // An odd number of single steps would fall between the grid lines.
    const shift = wide === CELL && list.length % 2 === 0 ? CELL / 2 : 0;
    list.forEach((s, i) => {
      s.at = middle + (i - (list.length - 1) / 2) * step + shift;
      for (const { k, end } of s.ends) s.at = links[k].fixed?.[end] ?? s.at;
    });
  }
  alignSlots(boxes, links, slots, slotOf);
  for (const s of slots) {
    if (s.held) continue;
    const sign = s.dir.x || s.dir.y;
    const edge = edgeOf(boxes[s.item], s.dir);
    let near = Infinity;
    for (const { k, end } of s.ends) {
      const link = links[k];
      const [axis, size] = s.dir.x ? ['x', 'w'] : ['y', 'h'];
      const other = boxes[end ? link.a : link.b];
      for (const [to, share] of [[other, 2], [link.label, 1]]) {
        const gap = to ? sign * (to[axis] - edge) - to[size] / 2 : -1;
        if (gap > 0) near = Math.min(near, gap / share);
      }
    }
    // Close to the other end there is less room to go straight.
    const tight = sign * Math.floor((sign * edge + Math.min(STUB, near)) / CELL) * CELL;
    s.reach = near >= STUB + CELL ? sign * Math.ceil((sign * edge + STUB) / CELL) * CELL : sign * (tight - edge) >= 7 ? tight : edge + sign * Math.min(STUB, near);
    s.start = s.dir.x ? { x: s.reach, y: s.at } : { x: s.at, y: s.reach };
    s.edge = s.dir.x ? { x: edge, y: s.at } : { x: s.at, y: edge };
  }
  return { slots, slotOf };
}

const spansOf = (points) => points.slice(1).map((q, i) => {
  const p = points[i];
  return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, w: Math.abs(p.x - q.x), h: Math.abs(p.y - q.y) };
});

/** What it costs a label to cover a block or label, to cover the mark at the end of a line, to lie on a part shared with other lines, in front of a block, beside its line, and on a crossing line. */
const [COVERS, MARK, SHARED, IN_FRONT, BESIDE, ACROSS] = [4000, 1500, 900, 700, 160, 120];

/**
 * Puts the labels of links on their `ways`: best near the middle of a straight part that no other line shares, clear of
 * `walls` and of each other. Links with the same `line` lie on one line and share it. Where that part is too short, a label moves beside it. Links with `kept` have their labels already.
 */
export function spotLabels(links, ways, walls) {
  const parts = ways.map((w) => spansOf(w.points));
  const marks = ways.flatMap(({ points, dirs }) => [points[0], points.at(-1)].map((p, end) => {
    const d = dirs[end];
    return { x: p.x + (d.x * STUB) / 2, y: p.y + (d.y * STUB) / 2, w: d.x ? STUB : 16, h: d.x ? 16 : STUB };
  }));
  const taken = [...walls, ...links.flatMap((l) => (l.kept && l.label ? [l.label] : []))];
  const meets = (p, q, gap) => Math.abs(p.x - q.x) < (p.w + q.w) / 2 + gap && Math.abs(p.y - q.y) < (p.h + q.h) / 2 + gap;
  return links.map((l, k) => {
    if (!l.label || l.kept) return l;
    const others = parts.filter((_, j) => j !== k && (l.line === undefined || links[j].line !== l.line));
    const { points } = ways[k];
    const { w, h } = l.label;
    const whole = parts[k].reduce((sum, s) => sum + s.w + s.h, 0);
    let best = null;
    let past = 0;
    parts[k].forEach((s, i) => {
      const long = s.w + s.h;
      const [p, q] = [points[i], points[i + 1]];
      // The place between two buses should have room on both sides.
      const half = w ? (s.w ? w : h) / 2 : 30;
      const aside = w ? [0, ...(s.w ? [-h / 2 - 3, h / 2 + 3] : [w / 2 + 3, -w / 2 - 3])] : [0];
      for (let v = CELL; v < long; v += CELL) {
        const on = { x: s.w ? snap(p.x + ((q.x - p.x) * v) / long) : p.x, y: s.w ? p.y : snap(p.y + ((q.y - p.y) * v) / long), w: 0, h: 0 };
        const shared = others.some((other) => other.some((o) => (s.w ? o.w : o.h) && meets(w ? on : { ...on, w: s.w ? 40 : 0, h: s.w ? 0 : 40 }, o, w ? 3 : CELL - 1)));
        const free = Math.min(v + (i ? 0 : -STUB), long - v - (i < parts[k].length - 1 ? 0 : STUB)) - half;
        for (const off of aside) {
          const at = { ...l.label, x: on.x + (s.w ? 0 : off), y: on.y + (s.w ? off : 0) };
          let price = Math.abs(past + v - whole / 2) * 0.3 + (shared ? SHARED : 0) + (off ? BESIDE : Math.min(14, Math.max(0, 14 - free)) * 12);
          if (best && price >= best.price) continue;
          for (const b of taken) if (meets(at, b, off ? 4 : 8)) price += COVERS;
          if (w && marks.some((b) => meets(at, b, 1))) price += MARK;
          // Right in front of a block a label is hard to tell from those of other lines.
          if (walls.some((b) => meets(at, b, STUB + (off ? 0 : 4)))) price += IN_FRONT;
          for (const other of others) if (other.some((o) => meets(at, o, 2))) price += ACROSS;
          if (off && parts[k].some((o) => meets(at, o, 1))) price += ACROSS;
          if (!best || price < best.price) best = { price, at };
        }
      }
      past += long;
    });
    if (!best) return l;
    taken.push(best.at);
    return { ...l, label: best.at };
  });
}

/** Moves labels that stand almost in line with an end of their line to where no bend is needed, if there is room. */
function straightLabels(links, slotOf, walls) {
  const labels = links.map((l) => l.label && { ...l.label });
  const clear = (p, q, gap) => Math.abs(p.x - q.x) >= (p.w + q.w) / 2 + gap || Math.abs(p.y - q.y) >= (p.h + q.h) / 2 + gap;
  labels.forEach((label, k) => {
    if (!label || links[k].kept) return;
    // The place between two buses was found when lines still had entries of their own beside the common one.
    const near = slotOf[k].filter((s) => s.ends.length === 1 || !label.w).map((s) => ({ axis: s.dir.x ? 'y' : 'x', at: s.at }))
      .filter(({ axis, at }) => Math.abs(at - label[axis]) <= CELL * 3).sort((p, q) => Math.abs(p.at - label[p.axis]) - Math.abs(q.at - label[q.axis]));
    for (const { axis, at } of near) {
      const moved = { ...label, [axis]: at };
      if (labels.some((o, i) => o && i !== k && !clear(moved, o, 14)) || walls.some((b) => !clear(moved, b, 14))) continue;
      labels[k] = moved;
      return;
    }
  });
  return links.map((l, k) => (l.label ? { ...l, label: labels[k] } : l));
}

/* ── the grid ── */

class Heap {
  k = []; v = []; n = 0;

  push(k, v) {
    const { k: K, v: V } = this;
    let i = this.n++;
    while (i) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; }
    K[i] = k; V[i] = v;
  }

  pop() {
    const { k: K, v: V } = this;
    const top = V[0];
    const n = --this.n;
    const [k, v] = [K[n], V[n]];
    for (let i = 0; ;) {
      let c = 2 * i + 1;
      if (c < n) { if (c + 1 < n && K[c + 1] < K[c]) c++; }
      if (c >= n || K[c] >= k) { K[i] = k; V[i] = v; break; }
      K[i] = K[c]; V[i] = V[c]; i = c;
    }
    return top;
  }
}

/** Grid lines across one axis: only those a line has a use for, beside boxes, in free bands and at `needed` places. */
function axis(rects, needed, hints) {
  const down = (v) => Math.floor(v / CELL) * CELL;
  const up = (v) => Math.ceil(v / CELL) * CELL;
  const some = new Set(hints.map(snap));
  const spans = rects.map(([low, high]) => [low, high]).sort((p, q) => p[0] - q[0]);
  if (!spans.length) spans.push([0, 0]);
  for (const [low, high] of spans) for (let i = 0; i < 3; i++) some.add(down(low) - i * CELL).add(up(high) + i * CELL);
  let end = down(spans[0][0]) - OUTSIDE * CELL;
  for (const [low, high] of [...spans, [Math.max(...spans.map((s) => s[1])) + (OUTSIDE + 1) * CELL, 0]]) {
    for (let v = up(end); v <= low; v += CELL) some.add(v);
    end = Math.max(end, high);
  }
  // Lines closer than a cell would look like one.
  const fixed = [...new Set(needed)].sort((p, q) => p - q);
  const free = [...some].filter((v) => { const i = lower(fixed, v - 6); return i >= fixed.length || fixed[i] >= v + 6; });
  return Float64Array.from([...new Set([...fixed, ...free])]).sort();
}

/** The first place in a sorted list that is not below `v`. */
function lower(list, v) {
  let [low, high] = [0, list.length];
  while (low < high) { const mid = (low + high) >> 1; if (list[mid] < v) low = mid + 1; else high = mid; }
  return low;
}

const SOLID = -1;

class Grid {
  constructor(xs, ys) {
    this.xs = xs;
    this.ys = ys;
    this.w = xs.length;
    /** Which neighbours of a column or a row are so close that two lines there would look like one: 1 before, 2 after. */
    const close = (list) => Uint8Array.from(list, (v, i) => (i && v - list[i - 1] < CLOSE ? 1 : 0) | (i + 1 < list.length && list[i + 1] - v < CLOSE ? 2 : 0));
    [this.closeX, this.closeY] = [close(xs), close(ys)];
    const n = xs.length * ys.length;
    /** 0 is free, SOLID a wall for all, anything else a wall for all but its owner. */
    this.owner = new Int32Array(n);
    /** Set where a line would run on the frame of a group: 1 for sideways, 2 for up and down. */
    this.frame = new Uint8Array(n);
    /** How many buses or lines leave a cell to the right, leave it down, pass it and turn in it. */
    this.right = new Uint16Array(n);
    this.below = new Uint16Array(n);
    this.used = new Uint16Array(n);
    this.turned = new Uint16Array(n);
    this.cost = new Float64Array(n * 4);
    this.seen = new Int32Array(n * 4);
    this.shut = new Int32Array(n * 4);
    this.from = new Int32Array(n * 4);
    this.run = 0;
    /** When set, gets each cell a search visits after the one it came from. */
    this.trace = null;
    this.heap = new Heap();
  }

  cell({ x, y }) { return lower(this.ys, y) * this.w + lower(this.xs, x); }
  point(c) { return { x: this.xs[c % this.w], y: this.ys[(c / this.w) | 0] }; }

  each({ x, y, w, h }, margin, act) {
    for (let j = lower(this.ys, y - h / 2 - margin); j < this.ys.length && this.ys[j] <= y + h / 2 + margin; j++) {
      for (let i = lower(this.xs, x - w / 2 - margin); i < this.w && this.xs[i] <= x + w / 2 + margin; i++) act(j * this.w + i);
    }
  }

  next(c, d) {
    const [i, j] = [(c % this.w) + DX[d], ((c / this.w) | 0) + DY[d]];
    return i < 0 || j < 0 || i >= this.w || j >= this.ys.length ? -1 : j * this.w + i;
  }

  /** The states of a line through `points` that starts in the cell of the state `root`; null when it leaves the grid. */
  walk(points, root) {
    const out = [root];
    for (let i = 1; i < points.length; i++) {
      const [p, q] = [points[i - 1], points[i]];
      if (p.x === q.x && p.y === q.y) continue;
      const d = p.x === q.x ? (q.y > p.y ? 1 : 3) : q.x > p.x ? 0 : 2;
      const goal = this.cell(q);
      for (let c = out.at(-1) >> 2; c !== goal;) {
        c = this.next(c, d);
        if (c < 0) return null;
        out.push(c * 4 + d);
      }
    }
    return out;
  }

  /**
   * The way from a tree to a cell. `tree` maps states, a cell and the direction of arrival, to { along, from }.
   * `goal` is { cell, own, last(d) }: who owns the walls it may pass and what arriving in a direction adds.
   */
  search(tree, own, goal, pull) {
    const { xs, ys, w, closeX, closeY, owner, frame, right, below, used, turned, cost, seen, shut, from, heap } = this;
    const run = ++this.run;
    const to = this.point(goal.cell);
    const relax = (state, g, before) => {
      if (seen[state] === run && cost[state] <= g) return;
      seen[state] = run;
      cost[state] = g;
      from[state] = before;
      const c = state >> 2;
      heap.push(g + (pull * (Math.abs(to.x - xs[c % w]) + Math.abs(to.y - ys[(c / w) | 0]))) / CELL, state);
    };
    heap.n = 0;
    // Nothing leaves a bus behind a label on it. Its root is always open, even when another block is right before it.
    for (const [state, { along, from: past }] of tree) if (past < 0 || !owner[state >> 2] || owner[state >> 2] === own) relax(state, (along / CELL) * RIDE, -1);
    while (heap.n) {
      const state = heap.pop();
      if (shut[state] === run) continue;
      shut[state] = run;
      const [c, d] = [state >> 2, state & 3];
      if (this.trace && from[state] >= 0) this.trace.push(from[state] >> 2, c);
      if (c === goal.cell) {
        const path = [];
        for (let s = state; s >= 0; s = from[s]) path.push(s);
        return path.reverse();
      }
      const first = from[state] < 0;
      const inLabel = !goal.free && goal.own !== 0 && owner[c] === goal.own;
      for (let e = 0; e < 4; e++) {
        if (e === back(d) || (inLabel && e !== d)) continue;
        const n = this.next(c, e);
        if (n < 0) continue;
        const a = Math.min(c, n);
        const upright = e & 1;
        const len = (upright ? Math.abs(ys[(n / w) | 0] - ys[(c / w) | 0]) : Math.abs(xs[n % w] - xs[c % w])) / CELL;
        let g = cost[state] + len;
        if (e !== d) g += BEND + (used[c] > (first ? 1 : 0) ? TOUCH : 0);
        else if (turned[c] && !first) g += TOUCH;
        const beside = upright ? closeX[c % w] : closeY[(c / w) | 0];
        if (upright ? below[a] : right[a]) g += OVER;
        else if (beside && ((beside & 1 && (upright ? below[a - 1] : right[a - w])) || (beside & 2 && (upright ? below[a + 1] : right[a + w])))) g += OVER;
        else if (used[n]) g += CROSS;
        if (frame[c] & frame[n] & (upright ? 2 : 1)) g += len * ALONG;
        if (n === goal.cell) g += goal.last(e);
        else if (owner[n] && owner[n] !== own && owner[n] !== goal.own) g += WALL;
        relax(n * 4 + e, g, state);
      }
    }
    return null;
  }
}

/* ── all lines ── */

/** One bus or one single line: a tree that grows from its slot. */
class Net {
  constructor(grid, slot, own) {
    Object.assign(this, { grid, slot, own, root: grid.cell(slot.start) * 4 + turnOf(slot.dir), halves: [] });
    this.clear();
  }

  clear() {
    for (const [list, i] of this.marks ?? []) list[i]--;
    this.marks = [];
    this.cells = new Set();
    this.tree = new Map([[this.root, { along: 0, from: -1 }]]);
  }

  /** Adds a path of states that starts in the tree. */
  grow(path) {
    const { grid, tree, cells } = this;
    const put = (list, i) => { list[i]++; this.marks.push([list, i]); };
    for (let i = 0; i < path.length; i++) {
      const [c, d] = [path[i] >> 2, path[i] & 3];
      if (!cells.has(c)) { cells.add(c); put(grid.used, c); }
      if (i + 1 < path.length && (path[i + 1] & 3) !== d) put(grid.turned, c);
      if (!i) continue;
      const before = path[i - 1] >> 2;
      put(d & 1 ? grid.below : grid.right, Math.min(c, before));
      const [p, q] = [grid.point(before), grid.point(c)];
      const along = tree.get(path[i - 1]).along + Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
      if (!tree.has(path[i])) tree.set(path[i], { along, from: path[i - 1] });
    }
  }

  /** From the block to a state of the tree. */
  way(state) {
    const path = [];
    for (let s = state; s >= 0; s = this.tree.get(s).from) path.push(s);
    return path.reverse();
  }
}

/** Drops the points in the middle of straight parts. */
function corners(points) {
  const out = [];
  for (const p of points) {
    const [a, b] = [out.at(-2), out.at(-1)];
    if (b && b.x === p.x && b.y === p.y) continue;
    if (a && ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y))) out.pop();
    out.push(p);
  }
  return out;
}

/**
 * Finds a way for every link: { a, b, out, into, kinds, label, fixed, weight }. `a` and `b` are places in `boxes`, `kinds`
 * tells for each end which lines may run together, `label` is a box the line has to pass, `meet` a point where it is on its own if both its ends are in buses, `fixed` gives an end its
 * place, and `weight` how many lines a link stands for. Boxes with `open` set are no walls.
 * A link with `kept`, the way it had before, stays exactly there. With `watch` set, `webs` tells for each new part of a
 * line the cells its search has visited: { k, end, steps: [from, to, from, to…] } as points.
 * `rounds` is how often lines are laid again once all others are known; the best round is kept.
 *
 * Returns ways: { points, own, dirs, bused, label, starts }; `own` is where each end of the line leaves what it shares with others.
 */
export function route({ boxes, titles = [], frames = [], links, hints = [], merge = true, pull = 1.5, rounds = 4, budget = 150, watch = false }) {
  if (!links.length) return { ways: [], webs: [], cells: 0, stats: { walls: 0, hits: 0, over: 0, touches: 0, crossings: 0, turns: 0, length: 0 } };
  const { slots, slotOf } = makeSlots({ boxes, links, merge });
  // Between two buses a line has a part of its own; `meet` tells where.
  links = links.map((l, k) => (l.meet && !l.label && slotOf[k].every((s) => s.ends.length > 1) ? { ...l, label: { ...l.meet, w: 0, h: 0 } } : l));
  const solid = boxes.filter((b) => !b.open && b.w > 0);
  const stay = links.flatMap(({ kept }) => (kept ? spansOf(kept.points) : []));
  links = straightLabels(links, slotOf, [...solid, ...titles, ...stay]);
  const labels = links.flatMap((l) => (l.label ? [l.label] : []));
  const lines = (at, size) => {
    const span = (b, margin) => [b[at] - b[size] / 2 - margin, b[at] + b[size] / 2 + margin];
    const rects = [...solid.map((b) => span(b, 7)), ...labels.map((b) => span(b, 3)), ...titles.map((b) => span(b, 3))];
    return axis(rects, [...slots.map((s) => s.start[at]), ...labels.map((b) => b[at]), ...links.flatMap(({ kept }) => (kept ? kept.points.slice(1, -1).map((p) => p[at]) : []))], [...solid, ...titles, ...hints].map((b) => b[at]));
  };
  const grid = new Grid(lines('x', 'w'), lines('y', 'h'));
  const wall = (box, margin, who) => grid.each(box, margin, (c) => { grid.owner[c] = who; });
  for (const b of titles) wall(b, 2, SOLID);
  for (const b of solid) wall(b, 6, SOLID);
  links.forEach((l, k) => { if (l.label) wall(l.label, 2, k + 1); });
  for (const { x, y, w, h } of frames) {
    for (const at of [x - w / 2, x + w / 2]) grid.each({ x: at, y, w: 0, h }, 4, (c) => { if (Math.abs(grid.point(c).x - at) <= 4) grid.frame[c] |= 2; });
    for (const at of [y - h / 2, y + h / 2]) grid.each({ x, y: at, w, h: 0 }, 4, (c) => { if (Math.abs(grid.point(c).y - at) <= 4) grid.frame[c] |= 1; });
  }
  slots.forEach((s, i) => {
    s.own = links.length + 1 + i;
    wall({ x: (s.edge.x + s.start.x) / 2, y: (s.edge.y + s.start.y) / 2, w: Math.abs(s.edge.x - s.start.x), h: Math.abs(s.edge.y - s.start.y) }, 0, s.own);
  });

  // A line with a label is two halves that meet in it, each part of its own net.
  const nets = new Map();
  const netOf = (slot) => { if (!nets.has(slot)) nets.set(slot, new Net(grid, slot, slot.own)); return nets.get(slot); };
  const halfOf = links.map(() => [null, null]);
  const far = (slot, p) => Math.abs(slot.start.x - p.x) + Math.abs(slot.start.y - p.y);
  links.forEach((l, k) => {
    const [p, q] = slotOf[k];
    if (l.label) [p, q].forEach((slot, end) => { netOf(slot).halves.push(halfOf[k][end] = { k, end, cell: grid.cell(l.label), own: k + 1, far: far(slot, l.label) }); });
    else {
      const end = q.ends.length > p.ends.length ? 1 : 0;
      netOf(slotOf[k][end]).halves.push(halfOf[k][end] = { k, end, cell: grid.cell(slotOf[k][1 - end].start), own: 0, into: turnOf(slotOf[k][1 - end].dir), far: far(slotOf[k][end], slotOf[k][1 - end].start) });
    }
  });
  for (const [k, { kept }] of links.entries()) {
    if (!kept) continue;
    const [p, q] = slotOf[k];
    const inner = [p.start, ...kept.points.slice(1, -1), q.start];
    const there = grid.walk(inner, grid.cell(p.start) * 4 + turnOf(p.dir));
    const home = grid.walk(inner.toReversed(), grid.cell(q.start) * 4 + turnOf(q.dir));
    halfOf[k].forEach((half, end) => {
      if (!half) return;
      const way = end ? home : there;
      const stop = way ? way.findIndex((s) => s >> 2 === half.cell) : -1;
      half.kept = stop < 0 ? null : way.slice(0, stop + 1);
    });
    // Without its old way on the new grid the line is laid like all others.
    if (halfOf[k].some((half) => half && !half.kept)) return route({ ...arguments[0], links: arguments[0].links.map((l) => ({ ...l, kept: undefined })) });
  }
  const order = [...nets.values()];
  for (const net of order) net.halves.sort((p, q) => !!q.kept - !!p.kept || p.far - q.far);
  order.sort((p, q) => p.halves[0].far - q.halves[0].far);

  const lastOf = (half) => {
    if (half.into !== undefined) return (d) => (d === half.into ? WALL : d === back(half.into) ? 0 : BEND + 3);
    const other = halfOf[half.k][1 - half.end]?.path?.at(-1);
    const l = links[half.k];
    const away = turnOf(slotOf[half.k][half.end].dir);
    // Through a label the line goes straight, best the short way and not back to where it came from.
    return (d) => (d === back(away) ? BEND * 2 : 0) + (other === undefined ? 0 : d === (other & 3) ? WALL : d === back(other & 3) ? 0 : BEND) + (l.label.w > l.label.h && !(d & 1) ? 4 : 0);
  };
  const measure = () => {
    const s = { walls: 0, hits: 0, over: 0, touches: 0, crossings: 0, turns: 0, length: 0 };
    const { w, right, below, used, turned, owner, xs, ys } = grid;
    for (let c = 0; c < used.length; c++) {
      if (right[c]) { s.length += xs[(c % w) + 1] - xs[c % w]; s.over += right[c] - 1; }
      if (below[c]) { s.length += ys[((c / w) | 0) + 1] - ys[(c / w) | 0]; s.over += below[c] - 1; }
      s.turns += turned[c];
      if (used[c] > 1 && owner[c] <= 0) { if (turned[c]) s.touches++; else s.crossings++; }
    }
    for (const net of nets.values()) for (const h of net.halves) for (const p of h.path) {
      const o = owner[p >> 2];
      if (!o || o === net.own || o === h.own || p >> 2 === h.cell) continue;
      s.walls++;
      // The rest is only the room in front of a block.
      if (o <= links.length) s.hits++;
    }
    s.score = (s.walls + s.over) * WALL + s.touches * TOUCH + s.crossings * CROSS + s.turns * BEND + s.length / CELL;
    return s;
  };

  /** Puts a kept half back; what it shares with the tree is there already. */
  const restore = (net, half) => {
    let i = 0;
    while (i + 1 < half.kept.length && net.tree.has(half.kept[i + 1])) i++;
    half.path = half.kept.slice(i);
    net.grow(half.path);
  };
  for (const net of order) for (const half of net.halves) if (half.kept) restore(net, half);

  let best = null;
  const webs = [];
  const visited = (half, trace) => {
    const seen = new Set();
    const steps = [];
    for (let i = 0; i < trace.length; i += 2) if (!seen.has(trace[i + 1])) { seen.add(trace[i + 1]); steps.push(grid.point(trace[i]), grid.point(trace[i + 1])); }
    webs.push({ k: half.k, end: half.end, steps });
  };
  if (links.every((l) => l.kept)) rounds = 0;
  const started = performance.now();
  for (let round = 0; round < rounds; round++) {
    for (const net of order) {
      if (net.halves.every((half) => half.kept)) continue;
      net.clear();
      for (const half of net.halves) half.path = null;
      for (const half of net.halves) {
        if (half.kept) { restore(net, half); continue; }
        grid.trace = watch && !round ? [] : null;
        const goal = { cell: half.cell, own: half.own, last: lastOf(half) };
        // In a corner a line may have to turn within its label.
        half.path = grid.search(net.tree, net.own, goal, pull) ?? grid.search(net.tree, net.own, { ...goal, free: true }, pull);
        if (grid.trace) visited(half, grid.trace);
        net.grow(half.path);
      }
    }
    const stats = measure();
    const gain = best ? best.stats.score - stats.score : Infinity;
    if (gain > 0) best = { stats, ways: links.map((_, k) => wayOf(k)) };
    // Another round that hardly helped will not be followed by one that does.
    if (gain < best.stats.score * 0.01 || performance.now() - started > budget) break;
  }

  best ??= { stats: measure(), ways: links.map((_, k) => wayOf(k)) };

  function wayOf(k) {
    if (links[k].kept) return links[k].kept;
    const own = [null, null];
    const parts = [0, 1].map((end) => {
      const slot = slotOf[k][end];
      const half = halfOf[k][end];
      own[end] = { ...slot.edge };
      if (!half) return [slot.edge, slot.start];
      const net = nets.get(slot);
      const whole = net.way(half.path.at(-1));
      if (slot.ends.length > 1) own[end] = grid.point(half.path[Math.min(1, half.path.length - 1)] >> 2);
      return [slot.edge, ...whole.map((s) => grid.point(s >> 2))];
    });
    return { points: corners([...parts[0], ...parts[1].reverse()]), own, dirs: slotOf[k].map((s) => s.dir), bused: slotOf[k].map((s) => s.ends.length > 1), label: links[k].label, starts: slotOf[k].map((s) => s.start) };
  }
  return { ways: best.ways, webs, stats: best.stats, cells: grid.used.length };
}

/**
 * Takes small steps out of ready lines: a part of a line moves sideways to where the line goes on, together with all lines
 * that take the same step. It moves only if no block is hit, no line that is not of the same bus is covered, and every line
 * between two buses keeps a part of its own: without one it would seem to lead elsewhere.
 */

import { cut } from './route.mjs';

/** Steps up to this height go. */
const STEP = 60;
/** How near a line may come to a block and to a line beside it. */
const [OFF_BLOCK, OFF_LINE] = [7, 6];

const same = (p, q) => p.x === q.x && p.y === q.y;
const long = (p, q) => Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
const partsOf = (points) => points.slice(1).map((q, i) => {
  const p = points[i];
  return { flat: p.y === q.y, x1: Math.min(p.x, q.x), x2: Math.max(p.x, q.x), y1: Math.min(p.y, q.y), y2: Math.max(p.y, q.y) };
});

/** Drops repeated points and those in the middle of straight parts; null when the line would turn back on itself. */
function clean(points) {
  const out = [];
  for (const p of points) {
    if (out.length && same(out.at(-1), p)) continue;
    const [a, b] = [out.at(-2), out.at(-1)];
    if (a && ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y))) {
      if ((b.x - a.x) * (p.x - b.x) < 0 || (b.y - a.y) * (p.y - b.y) < 0) return null;
      out.pop();
    }
    out.push(p);
  }
  return out;
}

/** How far two lines run together from their starts. */
function together(p, q) {
  let sum = 0;
  if (!same(p[0], q[0])) return 0;
  for (let i = 1; i < p.length && i < q.length; i++) {
    if (same(p[i], q[i])) { sum += long(p[i - 1], p[i]); continue; }
    const [a, b, c] = [p[i - 1], p[i], q[i]];
    const along = (Math.sign(b.x - a.x) === Math.sign(c.x - a.x) && Math.sign(b.y - a.y) === Math.sign(c.y - a.y));
    return sum + (along ? Math.min(long(a, b), long(a, c)) : 0);
  }
  return sum;
}

/** How far two lines lie on each other, or nearly, and how often they cross. */
function meeting(p, q) {
  let [over, near, crossings] = [0, 0, 0];
  for (const s of p) for (const o of q) {
    if (s.x1 > o.x2 + OFF_LINE || o.x1 > s.x2 + OFF_LINE || s.y1 > o.y2 + OFF_LINE || o.y1 > s.y2 + OFF_LINE) continue;
    if (s.flat === o.flat) {
      const [gap, run] = s.flat ? [Math.abs(s.y1 - o.y1), Math.min(s.x2, o.x2) - Math.max(s.x1, o.x1)] : [Math.abs(s.x1 - o.x1), Math.min(s.y2, o.y2) - Math.max(s.y1, o.y1)];
      if (run > 0 && gap < OFF_LINE) { if (gap) near += run; else over += run; }
    } else if (s.x1 <= o.x2 && o.x1 <= s.x2 && s.y1 <= o.y2 && o.y1 <= s.y2) crossings++;
  }
  return { over, near, crossings };
}

/** The shortest part of its own that a line keeps between two buses. */
const OWN = 10;
/** How much longer a line may get to leave its bus together with others. */
const LONGER = 20;

export function straighten(ways, links, walls, slotKeys) {
  const lines = ways.map((w) => w.points);
  const parts = lines.map(partsOf);
  const hits = (list) => list.reduce((n, s) => n + walls.reduce((m, b) => m + (s.x2 > b.x - b.w / 2 - OFF_BLOCK && s.x1 < b.x + b.w / 2 + OFF_BLOCK && s.y2 > b.y - b.h / 2 - OFF_BLOCK && s.y1 < b.y + b.h / 2 + OFF_BLOCK ? 1 : 0), 0), 0);
  /** What is wrong between two lines: running on each other where they are not one bus, and crossings. */
  const trouble = (p, pp, q, qp, j, k) => {
    const m = meeting(pp, qp);
    let shared = 0;
    for (const e of [0, 1]) for (const f of [0, 1]) if (slotKeys[k][e] === slotKeys[j][f]) shared += together(e ? p.toReversed() : p, f ? q.toReversed() : q);
    return { bad: Math.max(0, m.over - shared) + m.near, crossings: shared ? 0 : m.crossings };
  };
  /** The line after its step number `i` is gone; `side` tells which of the two parts beside the step moves. */
  const without = (p, i, side) => {
    const [b, c] = [p[i], p[i + 1]];
    const axis = b.y === c.y ? 'x' : 'y';
    if (side ? i + 2 >= p.length - 1 : i - 1 <= 0) return null;
    const out = p.map((q) => ({ ...q }));
    if (side) out[i + 1][axis] = out[i + 2][axis] = b[axis];
    else out[i][axis] = out[i - 1][axis] = c[axis];
    return clean(out);
  };
  const stepAt = (p, i) => {
    const [a, b, c, d] = p.slice(i - 1, i + 3);
    const [al, si] = b.y === c.y ? ['y', 'x'] : ['x', 'y'];
    return Math.abs(b[si] - c[si]) <= STEP && (b[al] - a[al]) * (d[al] - c[al]) > 0;
  };
  // Lines that start or end in the same place as an end of line `k`.
  const mates = lines.map((_, k) => [0, 1].map((e) => lines.flatMap((_, j) => [0, 1].flatMap((f) => (j !== k && slotKeys[k][e] === slotKeys[j][f] ? [{ j, f }] : [])))));
  const sizeOf = (p) => p.reduce((sum, q, i) => (i ? sum + long(p[i - 1], q) : 0), 0);
  /** From where to where a line is on its own. */
  const ownPart = (k, get) => {
    const p = get(k);
    const [from, back] = [0, 1].map((e) => mates[k][e].reduce((most, { j, f }) => Math.max(most, together(e ? p.toReversed() : p, f ? get(j).toReversed() : get(j))), 0));
    return [from, sizeOf(p) - back];
  };
  const between = (k) => mates[k].every((list) => list.length);
  const straightened = new Set();
  /** Puts new points of some lines in place, unless that makes anything worse. */
  const accept = (next) => {
    if (next.some((g) => !g.points || links[g.j].kept)) return false;
    for (const g of next) g.parts = partsOf(g.points);
    if (next.some((g) => hits(g.parts) > hits(parts[g.j]))) return false;
    const moved = new Map(next.map((g) => [g.j, g]));
    let crossings = 0;
    for (const g of next) for (let j = 0; j < lines.length; j++) {
      if (j === g.j || (moved.has(j) && j < g.j)) continue;
      const o = moved.get(j);
      const now = trouble(g.points, g.parts, o?.points ?? lines[j], o?.parts ?? parts[j], j, g.j);
      const then = trouble(lines[g.j], parts[g.j], lines[j], parts[j], j, g.j);
      if (now.bad > then.bad) return false;
      crossings += now.crossings - then.crossings;
    }
    if (crossings > 0) return false;
    const get = (j) => moved.get(j)?.points ?? lines[j];
    const touched = new Set(next.flatMap(({ j }) => [j, ...mates[j].flat().map((m) => m.j)]));
    for (const j of touched) {
      if (!between(j)) continue;
      const [[from, to], [was, till]] = [ownPart(j, get), ownPart(j, (n) => lines[n])];
      if (to - from < Math.min(OWN, till - was)) return false;
    }
    for (const g of next) { lines[g.j] = g.points; parts[g.j] = g.parts; straightened.add(g.j); }
    return true;
  };

  const unstep = () => {
    for (let pass = 0, again = true; again && pass < 4; pass++) {
      again = false;
      for (let k = 0; k < lines.length; k++) {
        if (links[k].kept) continue;
        for (let i = 1; i < lines[k].length - 2; i++) {
          if (!stepAt(lines[k], i)) continue;
          const [b, c] = [lines[k][i], lines[k][i + 1]];
          // Lines on the same step go along, whichever way they run.
          const group = [];
          for (let j = 0; j < lines.length; j++) {
            const p = lines[j];
            for (let n = 1; n < p.length - 2; n++) {
              const turned = same(p[n], c) && same(p[n + 1], b);
              if (turned || (same(p[n], b) && same(p[n + 1], c))) group.push({ j, n, turned });
            }
          }
          if ([0, 1].some((side) => accept(group.map(({ j, n, turned }) => ({ j, points: without(lines[j], n, turned ? 1 - side : side) }))))) { again = true; i = 0; }
        }
      }
    }
  };

  /** Lets the lines of a bus leave it at one height where they can. */
  const level = () => {
    const buses = new Map();
    lines.forEach((_, j) => [0, 1].forEach((f) => { const key = slotKeys[j][f]; if (!buses.has(key)) buses.set(key, []); buses.get(key).push({ j, f }); }));
    for (const list of buses.values()) {
      if (list.length < 2) continue;
      const heights = new Map();
      for (const { j, f } of list) {
        const p = f ? lines[j].toReversed() : lines[j];
        if (p.length < 4) continue;
        const axis = p[0].x === p[1].x ? 'y' : 'x';
        const at = p[1][axis];
        if (!heights.has(at)) heights.set(at, []);
        heights.get(at).push({ j, f, axis });
      }
      const order = [...heights.keys()].sort((p, q) => heights.get(q).length - heights.get(p).length || p - q);
      for (let n = order.length - 1; n > 0; n--) for (const to of order.slice(0, n)) {
        const next = heights.get(order[n]).map(({ j, f, axis }) => {
          const p = (f ? lines[j].toReversed() : lines[j]).map((q) => ({ ...q }));
          // An earlier move may have changed this line.
          if (p.length < 4 || p[1][axis] !== order[n] || p[2][axis] !== order[n]) return { j, points: null };
          const before = sizeOf(p);
          p[1][axis] = p[2][axis] = to;
          const points = clean(p);
          return { j, points: points && sizeOf(points) <= before + LONGER ? (f ? points.reverse() : points) : null };
        });
        if (new Set(next.map((g) => g.j)).size === next.length && accept(next)) { heights.get(to).push(...heights.get(order[n])); break; }
      }
    }
  };

  unstep();
  level();
  unstep();
  const meets = lines.map((p, k) => {
    if (!between(k)) return null;
    const [from, to] = ownPart(k, (j) => lines[j]);
    return cut(p, Math.max(0, Math.min(1, (from + to) / 2 / sizeOf(p)))).at(-1);
  });
  // Where each end of a line leaves what it shares with others.
  const own = lines.map((p, k) => {
    const [from, to] = ownPart(k, (j) => lines[j]);
    const size = sizeOf(p);
    return [from, size - to].map((far, e) => ({ ...(far ? cut(e ? p.toReversed() : p, Math.min(1, (far + 10) / size)).at(-1) : p.at(e ? -1 : 0)) }));
  });
  return { lines, meets, own, straightened };
}

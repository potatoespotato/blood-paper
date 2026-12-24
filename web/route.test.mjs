import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cut, hopsOf, route, rounded } from './route.mjs';
import { direct, layLines, turnsBack } from './diagram.mjs';
import { straighten } from './straighten.mjs';

const fixture = (name) => JSON.parse(readFileSync(new URL(`../fixtures/${name}.json`, import.meta.url)));
const [down, up] = [{ x: 0, y: 1 }, { x: 0, y: -1 }];
const link = (a, b, more = {}) => ({ a, b, out: down, into: up, kinds: ['s', 'e'], label: null, ...more });

/** Counts, from the points alone, parts that are slanted, lie in a block or on the track of a line of other blocks. */
function faults(lines, boxes, edges) {
  const parts = lines.flatMap((l, k) => (l ? l.points.slice(1).map((p, i) => {
    const q = l.points[i];
    return { k, x1: Math.min(p.x, q.x), x2: Math.max(p.x, q.x), y1: Math.min(p.y, q.y), y2: Math.max(p.y, q.y) };
  }) : []));
  const kin = (p, q) => [edges[p].from, edges[p].to].some((i) => i === edges[q].from || i === edges[q].to);
  const found = { slanted: 0, through: 0, shared: 0 };
  parts.forEach((s, i) => {
    if (s.x1 !== s.x2 && s.y1 !== s.y2) found.slanted++;
    for (const b of boxes) if (s.x2 > b.x - b.w / 2 + 1 && s.x1 < b.x + b.w / 2 - 1 && s.y2 > b.y - b.h / 2 + 1 && s.y1 < b.y + b.h / 2 - 1) found.through++;
    for (const o of parts.slice(0, i)) {
      if (o.k === s.k || kin(o.k, s.k)) continue;
      const [flat, tall] = [s.y1 === s.y2 && o.y1 === o.y2, s.x1 === s.x2 && o.x1 === o.x2];
      if (flat && Math.abs(s.y1 - o.y1) < 6 && Math.min(s.x2, o.x2) - Math.max(s.x1, o.x1) > 1) found.shared++;
      if (tall && Math.abs(s.x1 - o.x1) < 6 && Math.min(s.y2, o.y2) - Math.max(s.y1, o.y1) > 1) found.shared++;
    }
  });
  return found;
}
const CLEAN = { slanted: 0, through: 0, shared: 0 };

test('corners are round and straight parts stay straight', () => {
  assert.equal(rounded([{ x: 0, y: 0 }, { x: 0, y: 20 }, { x: 40, y: 20 }], 5), 'M0,0L0,15Q0,20 5,20L40,20');
  assert.equal(rounded([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 9 }]), 'M0,0L0,9');
});

test('blocks in line get a straight line, and a block between them is passed', () => {
  const boxes = [{ x: 0, y: 0, w: 80, h: 30 }, { x: 0, y: 300, w: 80, h: 30 }];
  const [free] = route({ boxes, links: [link(0, 1)] }).ways;
  assert.deepEqual(free.points, [{ x: 0, y: 15 }, { x: 0, y: 285 }]);
  const wall = { x: 0, y: 150, w: 100, h: 40 };
  const { ways: [around], stats } = route({ boxes: [...boxes, wall], links: [link(0, 1)] });
  assert.equal(stats.walls, 0);
  assert.deepEqual(faults([around], [wall], [{ from: 0, to: 1 }]), CLEAN);
  // Straight for two cells at both ends, for the marks.
  assert.ok(around.points[1].y - 15 >= 20 && 285 - around.points.at(-2).y >= 20);
});

test('an end moves aside so that a line to a shared side stays straight', () => {
  const boxes = [{ x: 0, y: 0, w: 160, h: 40 }, { x: 0, y: 280, w: 200, h: 40 }, { x: 400, y: 0, w: 80, h: 40 }];
  for (const label of [null, { x: 0, y: 140, w: 106, h: 18 }]) {
    const { ways } = route({ boxes, links: [link(0, 1, { label }), link(2, 1, { kinds: ['s', 'other'] })] });
    assert.deepEqual(ways[0].points.map((p) => p.x), [-10, -10]);
    if (label) assert.equal(ways[0].label.x, -10);
  }
});

test('lines of one kind share a bus, other kinds do not', () => {
  const boxes = [{ x: 0, y: 0, w: 120, h: 30 }, ...[-200, 0, 200].map((x) => ({ x, y: 200, w: 80, h: 30 }))];
  const links = [1, 2, 3].map((b) => link(0, b));
  const starts = (o) => new Set(route({ boxes, links, ...o }).ways.map((w) => `${w.points[0].x}`)).size;
  assert.equal(starts(), 1);
  assert.equal(starts({ merge: false }), 3);
  links[0].kinds = ['other', 'e'];
  assert.equal(starts(), 2);
});

test('a line goes through its own label and around the others', () => {
  const boxes = [{ x: 0, y: 0, w: 80, h: 30 }, { x: 0, y: 300, w: 80, h: 30 }, { x: 200, y: 0, w: 80, h: 30 }, { x: 200, y: 300, w: 80, h: 30 }];
  const labels = [{ x: 200, y: 150, w: 60, h: 18 }, { x: 0, y: 150, w: 60, h: 18 }];
  const { ways, stats } = route({ boxes, links: [link(0, 1, { label: labels[0] }), link(2, 3, { label: labels[1] })] });
  assert.equal(stats.walls + stats.over + stats.touches, 0);
  ways.forEach((w, k) => {
    assert.equal(faults([w], [w.label], [{ from: 0, to: 1 }]).through, 1);
    assert.equal(faults([w], [ways[1 - k].label], [{ from: 0, to: 1 }]).through, 0);
  });
});

test('a line that is walled in is still drawn', () => {
  const boxes = [{ x: 0, y: 0, w: 40, h: 30 }, { x: 0, y: 400, w: 40, h: 30 }, { x: 0, y: 200, w: 4000, h: 40 }, { x: 0, y: 0, w: 200, h: 200 }];
  const { ways: [w] } = route({ boxes, links: [link(0, 1)] });
  assert.deepEqual([w.points[0], w.points.at(-1)], [{ x: 0, y: 15 }, { x: 0, y: 385 }]);
  assert.equal(faults([w], [], [{ from: 0, to: 1 }]).slanted, 0);
});

test('lines of an ER diagram cross no block and share no track', () => {
  const data = fixture('er');
  for (const options of [{}, { merge: false }]) {
    const { lines, stats } = layLines(data, data.nodes.map((b) => ({ ...b })), options);
    assert.deepEqual(faults(lines, data.nodes, data.edges), CLEAN, JSON.stringify(options));
    assert.equal(stats.walls + stats.over + stats.touches, 0);
    data.edges.forEach((e, k) => assert.equal(!!lines[k], e.from !== e.to));
    lines.forEach((l) => { if (l) assert.ok(l.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))); });
  }
  // All nine lines into ITEM arrive at one place.
  const item = data.nodes.findIndex((n) => n.id === 'ITEM');
  const { lines } = layLines(data, data.nodes);
  assert.equal(new Set(data.edges.flatMap((e, k) => (e.to === item && e.from !== item ? [JSON.stringify(lines[k].points.at(-1))] : []))).size, 1);
});

test('after a drag lines are clean and most of them stay', () => {
  const data = fixture('er');
  const at = (id) => data.nodes.findIndex((n) => n.id === id);
  for (const merge of [true, false]) for (const [id, dx, dy] of [['ITEM', 200, 40], ['MESSAGE', 30, 60], ['USER', -150, 100], ['ORDER', 0, -40], ['SHOP', 0, -100]]) {
    const before = layLines(data, data.nodes, { merge });
    const boxes = data.nodes.map((b, i) => (i === at(id) ? { ...b, x: b.x + dx, y: b.y + dy } : { ...b }));
    const { lines, stats, webs } = layLines(data, boxes, { merge, before, watch: true });
    const name = `${id} ${merge}`;
    assert.deepEqual(faults(lines, boxes, data.edges), CLEAN, name);
    assert.equal(stats.over, 0, name);
    assert.ok(webs.length && webs.every((w) => w.steps.length % 2 === 0), name);
    const stayed = data.edges.filter((e, k) => lines[k] && JSON.stringify(lines[k].points) === JSON.stringify(before.lines[k].points)).length;
    assert.ok(stayed >= 5, `${name}: ${stayed} stayed`);
  }
});

test('a bus stays whole when one of its blocks is dragged', () => {
  const data = fixture('er');
  const at = (id) => data.nodes.findIndex((n) => n.id === id);
  // Sides of blocks where three or more lines of one kind leave from more than one place.
  const split = (lines) => {
    const places = new Map();
    data.edges.forEach((e, k) => { if (lines[k]) [e.from, e.to].forEach((item, end) => {
      const [p, d] = [lines[k].points.at(end ? -1 : 0), lines[k].dirs[end]];
      const key = `${data.nodes[item].id} ${d.x} ${d.y} ${end ? e.end : e.start}`;
      places.set(key, [...(places.get(key) ?? []), `${p.x}:${p.y}`]);
    }); });
    return [...places].filter(([, list]) => list.length >= 3 && new Set(list).size > 1).map(([key]) => key);
  };
  const before = layLines(data, data.nodes);
  assert.deepEqual(split(before.lines), []);
  for (const [id, dx, dy] of [['ORDER', -170, 110], ['ORDER', 0, -40], ['ITEM', 200, 40], ['USER', -150, 100], ['SHOP_STAFF', 60, 60], ['SHOP', 0, -100]]) {
    const boxes = data.nodes.map((b, i) => (i === at(id) ? { ...b, x: b.x + dx, y: b.y + dy } : { ...b }));
    const { lines } = layLines(data, boxes, { before });
    assert.deepEqual(split(lines), [], `${id} ${dx} ${dy}`);
    // Labels are on their lines or right beside them, and off the blocks.
    lines.forEach((l, k) => {
      if (!l?.label?.w) return;
      assert.ok(l.points.slice(1).some((q, i) => { const p = l.points[i]; const [w, h] = [l.label.w / 2 + 4, l.label.h / 2 + 4]; return Math.min(p.x, q.x) <= l.label.x + w && Math.max(p.x, q.x) >= l.label.x - w && Math.min(p.y, q.y) <= l.label.y + h && Math.max(p.y, q.y) >= l.label.y - h; }), `${id}: label ${k}`);
      assert.ok(boxes.every((b) => Math.abs(b.x - l.label.x) >= (b.w + l.label.w) / 2 || Math.abs(b.y - l.label.y) >= (b.h + l.label.h) / 2), `${id}: label ${k} on a block`);
    });
  }
});

test('a drag and a drag back, many times, keep lines clean', () => {
  const data = fixture('er');
  const boxes = data.nodes.map((b) => ({ ...b }));
  let drags = 0;
  let laid = layLines(data, boxes);
  let seed = 5;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 150; i++) {
    const b = boxes[random(boxes.length)];
    const next = { ...b, x: b.x + (random(41) - 20) * 10, y: b.y + (random(21) - 10) * 10 };
    if (boxes.some((o) => o !== b && Math.abs(o.x - next.x) < (o.w + b.w) / 2 + 70 && Math.abs(o.y - next.y) < (o.h + b.h) / 2 + 70)) continue;
    // Under the frame of a column no line can get out.
    const { placed } = layLines(data, boxes.map((o) => (o === b ? next : o)));
    if (placed.some((g, j) => j >= boxes.length && !g.open && placed.some((o, n) => n < boxes.length && data.nodes[n].group !== j - boxes.length && Math.abs(o.x - g.x) < (o.w + g.w) / 2 + 30 && Math.abs(o.y - g.y) < (o.h + g.h) / 2 + 30))) continue;
    Object.assign(b, next);
    drags++;
    laid = layLines(data, boxes, { before: laid });
    assert.deepEqual(faults(laid.lines, boxes, data.edges), CLEAN, String(i));
    assert.ok(laid.lines.every((l) => !l || l.points.every((p) => Number.isFinite(p.x + p.y))));
    assert.equal(laid.stats.over, 0, String(i));
  }
  assert.ok(drags >= 8, String(drags));
});

test('a line hardly ever turns back beside itself', () => {
  assert.equal(turnsBack([{ x: 0, y: 0 }, { x: 0, y: 80 }, { x: 10, y: 80 }, { x: 10, y: 0 }], 30), 1);
  assert.equal(turnsBack([{ x: 0, y: 0 }, { x: 0, y: 80 }, { x: 10, y: 80 }, { x: 10, y: 160 }], 30), 0);
  const data = fixture('er');
  let count = 0;
  for (let seed of [11, 23, 37, 51]) {
    const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
    const boxes = data.nodes.map((b) => ({ ...b }));
    let laid = layLines(data, boxes);
    for (let i = 0, moved = 0; i < 300 && moved < 8; i++) {
      const n = random(boxes.length);
      const [b, to] = [boxes[n], { x: boxes[n].x + (random(21) - 10) * 20, y: boxes[n].y + (random(11) - 5) * 20 }];
      if (data.nodes[n].group < 1e6) continue;
      const others = [...boxes.filter((o) => o !== b), ...laid.placed.slice(boxes.length).filter((p) => !p.open)];
      if (others.some((o) => Math.abs(o.x - to.x) < (o.w + b.w) / 2 + 20 && Math.abs(o.y - to.y) < (o.h + b.h) / 2 + 40)) continue;
      Object.assign(b, to);
      moved++;
      laid = layLines(data, boxes, { before: laid });
      for (const l of laid.lines) if (l) count += turnsBack(l.points, 30);
    }
  }
  assert.ok(count <= 8, `${count} tight loops`);
});

test('a level line hops over an upright one, and once over two that are close', () => {
  const at = (...list) => list.map(([x, y]) => ({ x, y }));
  const [level, back, up] = [at([0, 50], [200, 50]), at([200, 50], [0, 50]), at([100, 0], [100, 100])];
  assert.deepEqual(hopsOf([level, up, null]), [[{ x: 100, y: 50 }], [], []]);
  assert.equal(rounded(level, 7, [{ x: 100, y: 50 }]), 'M0,50L95,50A5,5 0 0 1 105,50L200,50');
  assert.equal(rounded(back, 7, [{ x: 100, y: 50 }]), 'M200,50L105,50A5,5 0 0 0 95,50L0,50');
  assert.equal(rounded(level, 7, [{ x: 100, y: 50 }, { x: 108, y: 50 }]), 'M0,50L95,50A9,5 0 0 1 113,50L200,50');
  // A growing line stops on the hop it has reached and does not know of those ahead.
  const hop = [{ x: 100, y: 50 }];
  assert.equal(rounded(at([0, 50], [90, 50]), 7, hop), 'M0,50L90,50');
  assert.equal(rounded(at([0, 50], [100, 50]), 7, hop), 'M0,50L95,50A5,5 0 0 1 100,45');
  assert.equal(rounded(at([200, 50], [97, 50]), 7, hop), 'M200,50L105,50A5,5 0 0 0 97,46');
  // Where a line ends on another one they join.
  assert.deepEqual(hopsOf([level, at([100, 50], [100, 100])]), [[], []]);
});

test('small steps go, but not into a block or onto another line', () => {
  const at = (...list) => list.map(([x, y]) => ({ x, y }));
  const stepped = at([0, 0], [0, 40], [80, 40], [80, 120], [90, 120], [90, 200], [200, 200], [200, 240]);
  const run = (lines, walls = [], keys = lines.map((_, k) => [`a${k}`, `b${k}`])) => straighten(lines.map((points) => ({ points })), lines.map(() => ({})), walls, keys).lines;
  assert.deepEqual(run([stepped])[0], at([0, 0], [0, 40], [90, 40], [90, 200], [200, 200], [200, 240]));
  const walls = [{ x: 98, y: 80, w: 10, h: 20 }, { x: 72, y: 160, w: 10, h: 20 }];
  assert.deepEqual(run([stepped], walls)[0], stepped);
  assert.equal(run([stepped, at([90, 50], [90, 110]), at([80, 130], [80, 190])])[0].length, stepped.length);
});

test('two lines of one kind enter a block together', () => {
  const boxes = [{ x: 0, y: 0, w: 80, h: 40 }, { x: 300, y: 0, w: 80, h: 40 }, { x: 150, y: 260, w: 120, h: 40 }];
  const [p, q] = route({ boxes, links: [link(0, 2), link(1, 2)] }).ways;
  assert.deepEqual(p.points.at(-1), q.points.at(-1));
  const [r, s] = route({ boxes, links: [link(0, 2), link(1, 2)], merge: false }).ways;
  assert.notDeepEqual(r.points.at(-1), s.points.at(-1));
});

test('two blocks linked to the same two blocks: one entry for each, and no label covers a mark', () => {
  const node = (id, x, y) => ({ id, label: id, x, y, w: Math.max(90, id.length * 8.2 + 36), h: 40, group: 1e6, rows: [], shape: 'entity' });
  const edge = (from, to, label) => ({ from, to, label, line: 'solid', start: 'one', end: 'zero-many', via: [], mid: 0 });
  const scenes = [
    { nodes: [node('PRODUCT', 0, 0), node('PRODUCT_REVIEWS', 0, 210), node('USER_PRODUCT_SUBSCRIPTION', 280, 210), node('USER', 240, -250)], edges: [edge(0, 1, 'product_id'), edge(3, 1, 'user_id'), edge(0, 2, 'product_id'), edge(3, 2, 'user_id')], ends: [[0, 1], [2, 3]] },
    { nodes: [node('SHOP', 0, 0), node('USER', 70, 200), node('SHOPS_STAFF_LIST', 160, 330), node('DELIVERY', 350, 480)], edges: [edge(0, 2, 'staff_lists'), edge(1, 2, 'staff_lists'), edge(0, 1, 'nearest_shop_id'), edge(1, 3, 'courier_id'), edge(1, 3, 'receiver_id')], ends: [[0, 1], [3, 4]] },
  ];
  for (const { ends, ...scene } of scenes) {
    const data = { kind: 'er', dir: 'TB', groups: [], marks: [], ...scene };
    const { lines } = layLines(data, data.nodes);
    for (const [p, q] of ends) assert.deepEqual(lines[p].points.at(-1), lines[q].points.at(-1));
    for (const l of lines) for (const o of lines) [o.points[0], o.points.at(-1)].forEach((p, end) => {
      const y = p.y + o.dirs[end].y * 10;
      assert.ok(Math.abs(l.label.x - p.x) >= l.label.w / 2 + 8 || Math.abs(l.label.y - y) >= l.label.h / 2 + 10, `${data.edges[lines.indexOf(l)].label} on a mark`);
    });
    assert.equal(lines.reduce((sum, l) => sum + turnsBack(l.points, 30), 0), 0);
  }
});

test('two links of one kind between the same blocks are one line with two labels', () => {
  const node = (id, x, y) => ({ id, label: id, x, y, w: 110, h: 32, group: 1e6, rows: [], shape: 'entity' });
  const edge = (from, to, label) => ({ from, to, label, line: 'solid', start: 'one', end: 'zero-many', via: [], mid: 0 });
  const data = { kind: 'er', dir: 'TB', groups: [], marks: [], nodes: [node('CUSTOMER', 0, 0), node('DELIVERY', 400, 200), node('SHOP', -100, 200)], edges: [edge(0, 1, 'courier_id'), edge(0, 1, 'receiver_id'), edge(0, 2, 'shop_id')] };
  const first = layLines(data, data.nodes);
  const boxes = data.nodes.map((b, i) => (i === 1 ? { ...b, y: 260 } : { ...b }));
  for (const { lines } of [first, layLines(data, boxes, { before: first })]) {
    const [p, q, r] = lines;
    assert.deepEqual(p.points, q.points);
    assert.deepEqual(p.points[0], r.points[0]);
    assert.ok(Math.abs(p.label.x - q.label.x) >= (p.label.w + q.label.w) / 2 || Math.abs(p.label.y - q.label.y) >= (p.label.h + q.label.h) / 2);
  }
  const apart = layLines(data, data.nodes, { merge: false }).lines;
  assert.notDeepEqual(apart[0].points, apart[1].points);
});

test('labels do not change the lines', () => {
  const data = fixture('er');
  const bare = { ...data, edges: data.edges.map((e) => ({ ...e, label: e.label && e.from !== e.to ? 'x' : e.label })) };
  assert.deepEqual(layLines(data, data.nodes).lines.map((l) => l?.points), layLines(bare, data.nodes).lines.map((l) => l?.points));
});

test('part of a path and a straight line between blocks', () => {
  const p = [{ x: 0, y: 0 }, { x: 0, y: 30 }, { x: 10, y: 30 }];
  assert.deepEqual(cut(p, 0.5), [{ x: 0, y: 0 }, { x: 0, y: 20 }]);
  assert.deepEqual(cut(p, 1), p);
  const [a, b] = [{ x: 0, y: 0, w: 40, h: 20 }, { x: 0, y: 100, w: 40, h: 20 }];
  assert.deepEqual(direct(a, b).points, [{ x: 0, y: 10 }, { x: 0, y: 90 }]);
  assert.deepEqual(direct(a, { ...b, x: 100, y: 0 }, 5).points, [{ x: 20, y: 5 }, { x: 80, y: 5 }]);
  assert.equal(direct(a, a), null);
});

test('hundreds of links are laid cleanly', (t) => {
  for (const count of [100, 300]) {
    let seed = count;
    const random = (n) => Math.floor(((seed = (seed * 48271) % 2147483647) / 2147483647) * n);
    const per = Math.ceil(Math.sqrt(count * 0.8));
    const boxes = Array.from({ length: Math.round(count * 0.6) }, (_, i) => ({ x: (i % per) * 220, y: Math.floor(i / per) * (200 + count), w: 160, h: 30 }));
    const edges = [];
    while (edges.length < count) {
      const from = random(boxes.length - per);
      const to = random(10) < 3 ? per + random(5) : (Math.floor(from / per) + 1) * per + random(per);
      if (to < boxes.length && boxes[to].y > boxes[from].y && !edges.some((e) => e.from === from && e.to === to)) edges.push({ from, to });
    }
    const links = edges.map((e) => link(e.from, e.to));
    for (const [name, options] of [['still', {}], ['moving', { pull: 2, rounds: 1 }]]) {
      const started = performance.now();
      const { ways, stats, cells } = route({ boxes, links, ...options });
      t.diagnostic(`${count} links, ${name}: ${(performance.now() - started).toFixed(0)} ms, ${cells} cells, ${stats.crossings} crossings`);
      assert.deepEqual(faults(ways, boxes, edges), CLEAN);
      assert.equal(stats.over + stats.walls, 0);
    }
  }
});

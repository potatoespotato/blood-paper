/** Moves boxes out of the way of one that is dragged over them. Boxes are { x, y, w, h } with x, y in the middle. */

const CELL = 10;
const WAYS = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
/** How much farther a box may go to keep the way it was pushed before, so that it does not flicker between two. */
const KEEP = 40;

const meets = (p, q, gap) => Math.abs(p.x - q.x) < (p.w + q.w) / 2 + gap.x && Math.abs(p.y - q.y) < (p.h + q.h) / 2 + gap.y;

/**
 * Gives a Map from the index of each box that has to move to its { x, y } shift. The box `held` stays, what it touches
 * goes the shortest way that is free, and in turn pushes others. `gap` is { x, y }. `before` remembers the ways between calls.
 */
export function push(boxes, held, gap, before = new Map()) {
  const settled = [boxes[held]];
  const shifts = new Map();
  const open = new Set(boxes.keys());
  open.delete(held);
  for (;;) {
    // The nearest one first: it needs its place more than those behind it.
    let next = -1;
    let near = Infinity;
    for (const i of open) {
      const far = Math.hypot(boxes[i].x - boxes[held].x, boxes[i].y - boxes[held].y);
      if (far < near && settled.some((s) => meets(boxes[i], s, gap))) { next = i; near = far; }
    }
    if (next < 0) break;
    const box = boxes[next];
    const tries = WAYS.map((way, n) => {
      const at = { ...box };
      let far = 0;
      for (let hit; (hit = settled.find((s) => meets(at, s, gap)));) {
        const need = way.x ? (at.w + hit.w) / 2 + gap.x - way.x * (at.x - hit.x) : (at.h + hit.h) / 2 + gap.y - way.y * (at.y - hit.y);
        far += Math.max(CELL, Math.ceil(need / CELL) * CELL);
        at.x = box.x + way.x * far;
        at.y = box.y + way.y * far;
      }
      return { n, at, far, price: far - (before.get(next) === n ? KEEP : 0) };
    });
    const best = tries.reduce((p, q) => (q.price < p.price ? q : p));
    before.set(next, best.n);
    shifts.set(next, { x: best.at.x - box.x, y: best.at.y - box.y });
    settled.push(best.at);
    open.delete(next);
  }
  for (const i of before.keys()) if (!shifts.has(i)) before.delete(i);
  return shifts;
}

/** The slimy look of a dragged block. It only stretches what is drawn: the block itself is at its new place at once. */

/** How far behind a block still sticks when it jumps, in pixels, and which part of a jump that is. */
const STICK = 18;
const SOFT = 0.45;

/** Keyframes for a jump by (dx, dy) that ends in `box`: pulled out from the old place, squeezed, at rest. */
export function jump(box, dx, dy) {
  const [far, tall] = [Math.min(STICK, Math.abs(dx) * SOFT), Math.min(STICK, Math.abs(dy) * SOFT)];
  // Pulled one way it gets thinner the other way.
  const from = [(1 + far / box.w) * (1 - tall / 220), (1 + tall / box.h) * (1 - far / 220)];
  const squeeze = [1 - far / box.w / 3 + tall / 500, 1 - tall / box.h / 4 + far / 300];
  return {
    // The front edge stays where the lines are.
    origin: `${box.x + (Math.sign(dx) * box.w) / 2}px ${box.y + (Math.sign(dy) * box.h) / 2}px`,
    frames: [{ scale: text(from), easing: 'ease-in' }, { scale: text(squeeze), offset: 0.55, easing: 'ease-out' }, { scale: '1 1' }],
    time: 140,
  };
}

/** Keyframes for a block that is let go: it flattens on its lower edge and bounces back. */
export function splat(box) {
  const [wide, low] = [1 + 6 / box.w, 1 - Math.min(0.12, 3.5 / box.h)];
  return {
    origin: `${box.x}px ${box.y + box.h / 2}px`,
    frames: [{ scale: '1 1', easing: 'ease-out' }, { scale: text([wide, low]), offset: 0.3 }, { scale: text([1 - 2 / box.w, 1 + 1 / box.h]), offset: 0.65 }, { scale: '1 1' }],
    time: 220,
  };
}

/** Keyframes for a block that is pushed aside by (dx, dy): it slides over, a little too far. */
export function slide(dx, dy) {
  const at = (part) => `${Math.round(dx * part)}px ${Math.round(dy * part)}px`;
  return { origin: '', frames: [{ translate: at(-1), easing: 'ease-out' }, { translate: at(0.06), offset: 0.7 }, { translate: '0px 0px' }], time: 200 };
}

const text = (scale) => scale.map((v) => +Math.max(0.6, v).toFixed(3)).join(' ');

const running = new WeakMap();

/** Plays one of the above on an element that is placed by a translation. */
export function wobble(element, { origin, frames, time }) {
  if (!element.animate || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  running.get(element)?.cancel();
  element.style.transformOrigin = origin;
  running.set(element, element.animate(frames, { duration: time }));
}

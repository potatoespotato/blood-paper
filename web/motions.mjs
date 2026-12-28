/** Reads keys the way Vim does: a count, then a motion. What a motion does is up to view.mjs. */

const MAX_COUNT = 999_999_999;
/** Keys that only go with others: Shift on the way to G must not drop the count. */
const HELD = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock']);
const PLAIN = { j: 'down', k: 'up', n: 'next', c: 'tint', m: 'mark', f: 'filter' };
const SHIFTED = { g: 'end', n: 'previous', c: 'untint' };
const AFTER_G = { g: 'start', d: 'define' };
const WITH_CTRL = { d: 'halfDown', u: 'halfUp' };

/** The Latin letter of a key; in another alphabet it is told by the place of the key. */
function letterOf({ key, code }) {
  if (/^[a-z]$/i.test(key)) return key.toLowerCase();
  return /^Key[A-Z]$/.test(code) && !/^[\x20-\x7e]$/.test(key) ? code[3].toLowerCase() : '';
}

export function motionReader() {
  let count = 0;
  let begun = false;
  const reset = () => { count = 0; begun = false; };
  /** Ends a command: { name, count }, where `count` is 0 when none was typed. */
  const done = (name) => {
    const motion = name ? { name, count } : null;
    reset();
    return motion;
  };

  /** Takes a keydown. Returns a motion, { name: 'wait' } in the middle of one, or null for a key that is not ours. */
  function read(event) {
    if (HELD.has(event.key)) return null;
    if (event.altKey || event.metaKey) return done();
    const letter = letterOf(event);
    if (event.ctrlKey) return done(!event.shiftKey && !begun && WITH_CTRL[letter]);
    if (!begun && /^\d$/.test(event.key) && (count || event.key !== '0')) {
      count = Math.min(count * 10 + Number(event.key), MAX_COUNT);
      return { name: 'wait' };
    }
    if (begun) return done(!event.shiftKey && AFTER_G[letter]);
    if (letter === 'g' && !event.shiftKey) { begun = true; return { name: 'wait' }; }
    // On a Russian keyboard this key types a dot.
    if (event.key === '/' || (event.code === 'Slash' && !event.shiftKey)) return done('find');
    return done((event.shiftKey ? SHIFTED : PLAIN)[letter]);
  }
  return { read, reset };
}

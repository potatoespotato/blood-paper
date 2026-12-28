/** Handles that change the size of a block by dragging its edges. A double click brings the usual size back. */
import { t } from './i18n.mjs';
import { drag } from './drag.mjs';

const MIN_WIDTH = 60;
const MIN_HEIGHT = 120;

/**
 * The width after the right edge moved by `dx`. A centered block grows to both sides, so it changes twice as fast;
 * one that starts at the left of a column `column` wide does so only once it is wider than that.
 */
export function widthAfter(width, dx, column) {
  if (column === undefined) return width + dx * 2;
  const edge = (width > column ? (width + column) / 2 : width) + dx;
  return edge > column ? column + (edge - column) * 2 : edge;
}

/**
 * @param box the element that gets the handles
 * @param size { width, height } of it now; without `height` only the width can be changed
 * @param column the width of the text column for a block that stands at its left, undefined for a centered one
 * @param apply shows a size; 0 is the usual one
 * @param save keeps [width, height], or null for the usual size
 */
export function addHandles(box, { size, column, apply, save, stored }) {
  let [width, height] = stored ?? [0, 0];
  if (stored) apply(width, height);
  const handle = (kind, across, down) => {
    const grip = document.createElement('div');
    grip.className = `grip grip-${kind}`;
    grip.title = t('Pull to change the size. Double-click for the usual size');
    let moved = false;
    drag(grip, () => {
      const from = size();
      const wide = column?.();
      moved = false;
      return (dx, dy) => {
        if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return;
        moved = true;
        if (across) width = Math.round(Math.max(MIN_WIDTH, widthAfter(from.width, dx, wide)));
        if (down) height = Math.round(Math.max(MIN_HEIGHT, from.height + dy));
        apply(width, height);
      };
    }, () => 1, () => { if (moved) save([width, height]); });
    grip.addEventListener('dblclick', (event) => {
      event.stopPropagation();
      [width, height] = [0, 0];
      apply(0, 0);
      save(null);
    });
    // On a picture inside a link, a drag must not follow the link.
    grip.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); });
    return grip;
  };
  box.append(handle('right', true, false));
  if (size().height !== undefined) box.append(handle('bottom', false, true));
  box.append(handle('corner', true, size().height !== undefined));
}

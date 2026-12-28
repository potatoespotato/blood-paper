/** Texts the user has given a color to. They belong to the tab and hold in every file, until it is closed. */
import { html, signal } from './preact.mjs';
import { t } from './i18n.mjs';

/** How many colors there are: `MAX_TINTS` in highlights.blood, `.tint-N` in app.css. */
export const TINTS = 6;
const LONGEST = 200;

/** The text of each color, '' where the color is free. */
export const tints = signal(Array(TINTS).fill(''));

/** The colors after `text` got the first free one, or lost its own; null when none is free. */
export function toggled(list, text) {
  if (list.includes(text)) return list.map((t) => (t === text ? '' : t));
  const free = list.indexOf('');
  return free < 0 ? null : list.map((t, i) => (i === free ? text : t));
}

/** Colors `text` or takes its color away. Returns what is wrong, if anything. */
export function toggleTint(text) {
  if (!text.trim()) return t('Select some text first');
  if (text.includes('\n')) return t('Select text within one line');
  if (text.length > LONGEST) return t('Select no more than {most} characters', { most: LONGEST });
  const next = toggled(tints.value, text);
  if (!next) return t('All {count} colors are taken: remove one', { count: TINTS });
  tints.value = next;
  return '';
}

export const clearTints = () => { if (tints.value.some(Boolean)) tints.value = Array(TINTS).fill(''); };

/** The colors for a request about lines. */
export const tintParam = () => tints.value.some(Boolean) && { tints: JSON.stringify(tints.value) };

export function Tints() {
  if (!tints.value.some(Boolean)) return null;
  return html`<span class="tints">${tints.value.map((text, i) => text && html`
    <span class=${`tint tint-${i}`} key=${i}><span title=${text}>${text}</span><button type="button" title=${t('Remove the color')} aria-label=${t('Remove the color')} onClick=${() => toggleTint(text)}>×</button></span>`)}</span>`;
}

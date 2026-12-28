/** Marked lines of the file on screen. The server keeps them, see marks.blood. */
import { html, signal } from './preact.mjs';
import { t } from './i18n.mjs';
import { post } from './api.mjs';
import { ask, root } from './state.mjs';

const MOST = 1000;

/** The marked lines, from 0, in order. */
export const marks = signal([]);
/** Those that the filter leaves in sight. */
export const marksInSight = signal([]);
/** Which file they belong to, as the server is asked about it. */
let file = null;
let saving = Promise.resolve();

/** Reads the marks of a file; null for a view without lines. Code can be shown without them. */
export async function loadMarks(next) {
  file = next && { root: root.value, ...next };
  const mine = file;
  // A mark put a moment ago must be there already.
  await saving;
  take(mine, mine ? await ask('/api/marks', next).catch(() => NONE) : NONE);
}

const NONE = { lines: [], shown: [] };

function take(mine, answer) {
  if (mine !== file) return;
  // The same marks are no news.
  if (String(answer.lines) !== String(marks.value)) marks.value = answer.lines;
  marksInSight.value = answer.shown;
}

/** Resolves once the last change has reached the server. */
export const marksSaved = () => saving;

/** The lines with `line` added or taken out, in order. */
export const toggledLine = (lines, line) => (lines.includes(line) ? lines.filter((l) => l !== line) : [...lines, line].sort((a, b) => a - b));

/** The mark after `from`, or with `back` the one before it; past the end it is the first again. */
export function nextMark(lines, from, back) {
  return back ? lines.findLast((l) => l < from) ?? lines.at(-1) : lines.find((l) => l > from) ?? lines[0];
}

/** Saves one at a time, so that an older list never comes last. Returns what is wrong, if anything. */
function setMarks(lines) {
  const mine = file;
  marks.value = lines;
  saving = saving.then(() => post('/api/marks', { lines }, mine)).then((answer) => { if (marks.value === lines) take(mine, answer); return ''; }, (error) => t('Marks are not saved: {error}', { error: error.message }));
  return saving;
}

export function toggleMark(line) {
  const lines = toggledLine(marks.value, line);
  return lines.length > MOST ? t('A file has no more than {most} marks', { most: MOST }) : setMarks(lines);
}

export function Marks() {
  const { length } = marks.value;
  if (!length) return null;
  return html`<span title=${t('F2 for the next one, Shift+F2 for the previous one')}>${t('marks: {count}', { count: length })} <button type="button" class="btn" onClick=${() => setMarks([])}>${t('remove all')}</button></span>`;
}

/** What this tab knows. The address stays the same; the place in the project lives here and in the browser's history. */
import { batch, computed, signal } from './preact.mjs';
import { t } from './i18n.mjs';
import { api, post } from './api.mjs';
import { DEFAULTS, readPrefs } from './theme.mjs';

export const prefs = signal({ ...DEFAULTS });
/** Of a row of code, in pixels. */
export const rowHeight = computed(() => Math.round(prefs.value.monoFontSize * 1.55));
export const langs = signal([]);
/** The folders seen before, the latest first: { root, path, line, top }. */
export const folders = signal([]);
/** The full path of the open folder, and the files in it. */
export const root = signal('');
export const files = signal([]);

/**
 * Where the tab is: `root` the folder, `p` a file in it, `l` a line to mark, `code` to see the source of a page; or `q` a search with `case`, `word`
 * and `p` for one file only. `source` asks for the text of `p` as it is in the file, not laid out, `filter` for some of its lines, see filter.mjs. `line` and `top` are how far it was scrolled when the user left.
 */
export const place = signal({});
/** What is on screen: { path, info, coded } for a file, { found, query } for search results, {} for neither. */
export const shown = signal({});
/** The headings of the text on screen, null for anything else. */
export const toc = signal(null);
export const status = signal('');
export const filesOpen = signal(true);
export const settingsOpen = signal(false);
export const foldersOpen = signal(false);
/** The dialog that asks for a line, see goto.mjs. */
export const lineOpen = signal(false);
/** The list dialog on top of everything, see picker.mjs. */
export const picker = signal(null);
/** The rule in the editor, null when it is closed: { at, sample }, `at` its place in `prefs.highlights` or -1. See rules.mjs. */
export const ruleOpen = signal(null);
/** Rises once settings that change the server's answers are saved. */
export const rulesSaved = signal(0);

/* ── places ── */
let scrolled = () => ({});
/** Tells how to read the scroll position. */
export const readScroll = (read) => { scrolled = read; };

/** Writes the scroll position into the history, so that going back, or loading the page again, returns to it. */
export function remember() {
  history.replaceState({ ...place.value, ...scrolled() }, '');
}

/** Asks about files of the open folder. */
export const ask = (path, params) => api(path, { root: root.value, ...params });
export const rawUrl = (path) => `/raw?${new URLSearchParams({ root: root.value, p: path })}`;

const PLACE = ['root', 'p', 'l', 'code', 'q', 'case', 'word', 'source', 'filter'];
const samePlace = (a, b) => PLACE.every((key) => a[key] === b[key]);

/** Goes to a place, in the open folder unless it names another. With `instead`, going back skips the present one. */
export function go(to, instead = false) {
  const next = { root: root.value, ...to };
  if (samePlace(next, place.value)) return;
  if (instead) history.replaceState(next, '');
  else { remember(); history.pushState(next, ''); }
  place.value = next;
}

/** An address that opens a place in a new tab. It is read once, and the tab then has the plain address. */
export const linkTo = ({ p }) => `/?${new URLSearchParams({ root: root.value, p })}`;

/** A plain click stays in the tab; one with a key or another button is left to the browser. */
export function follow(event, next) {
  if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  go(next);
}

/** Where the user was last in a folder. */
export function placeIn(folder, seen) {
  const last = seen.find((s) => s.root === folder);
  return last?.path ? { root: folder, p: last.path, line: last.line, top: last.top } : { root: folder };
}

/** The first place of a tab: what the address asks for, where the tab was before, or the last folder. */
export function firstPlace(search, before, seen) {
  const asked = new URLSearchParams(search);
  const folder = asked.get('root');
  if (folder) return asked.has('p') ? { root: folder, p: asked.get('p') } : placeIn(folder, seen);
  if (before?.root) return before;
  return seen.length ? placeIn(seen[0].root, seen) : {};
}

let listed;
/** Reads the files of a folder. Returns false when `current()` says that the answer is late. */
export async function openFolder(folder, current) {
  if (folder === listed) return true;
  const listing = await api('/api/files', { root: folder });
  if (!current()) return false;
  listed = folder;
  batch(() => {
    root.value = listing.root;
    files.value = listing.files;
    shown.value = {};
    toc.value = null;
  });
  return true;
}

let visiting = Promise.resolve();
/** Tells the server where the user is, for the next start. That shows the text laid out, where a line of the source is another one. */
export function saveVisit() {
  if (!root.value || document.hidden) return;
  const { line = 0, top = 0 } = scrolled();
  const { path = '', info } = shown.value;
  const visit = { root: root.value, path, line: info?.source ? 0 : line, top: Math.round(top), files: filesOpen.value };
  visiting = visiting.then(() => post('/api/state', visit)).catch((error) => console.warn('state', error));
}

export async function loadFolders() {
  const known = await api('/api/state');
  folders.value = known.folders;
  return known;
}

/* ── settings ── */
let saveTimer;
let saving = Promise.resolve();
const FOR_SERVER = ['languages', 'words', 'highlights', 'trusted'];

export function changePrefs(patch) {
  prefs.value = { ...prefs.value, ...patch };
  clearTimeout(saveTimer);
  // The server colors by the saved settings, so these go first and the text is asked for again.
  if (FOR_SERVER.some((key) => key in patch)) savePrefs().then(() => { rulesSaved.value++; });
  else saveTimer = setTimeout(savePrefs, 300);
}

/** Saves one at a time: requests sent together could arrive in another order and leave old settings behind. */
export function savePrefs() {
  clearTimeout(saveTimer);
  saving = saving.then(async () => {
    try { await post('/api/prefs', prefs.value); } catch (error) { status.value = t('Settings are not saved: {error}', { error: error.message }); }
  });
  return saving;
}

export async function load() {
  prefs.value = readPrefs(await api('/api/prefs').catch(() => ({})));
  const [memory, known] = await Promise.all([loadFolders(), api('/api/langs')]);
  filesOpen.value = memory.files;
  langs.value = known.langs;
}

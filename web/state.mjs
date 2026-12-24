/** What this tab knows. The address stays the same; the place in the project lives here and in the browser's history. */
import { computed, signal } from './preact.mjs';
import { api, post } from './api.mjs';
import { DEFAULTS } from './theme.mjs';

export const prefs = signal({ ...DEFAULTS });
/** Of a row of code, in pixels. */
export const rowHeight = computed(() => Math.round(prefs.value.fontSize * prefs.value.codeScale * 1.55));
export const langs = signal([]);
/** The full path of the open folder, and the files in it. */
export const root = signal('');
export const files = signal([]);

/**
 * Where the tab is: `p` a file, `l` a line to mark, `code` to see the source of a page; or `q` a search with `case`, `word`
 * and `p` for one file only. `line` and `top` are how far it was scrolled when the user left.
 */
export const place = signal({});
/** What is on screen: { path, info, coded } for a file, { found, query } for search results, {} for neither. */
export const shown = signal({});
/** The headings of the text on screen, null for anything else. */
export const toc = signal(null);
export const status = signal('');
export const filesOpen = signal(true);
export const settingsOpen = signal(false);
/** The list dialog on top of everything, see picker.mjs. */
export const picker = signal(null);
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

const PLACE = ['p', 'l', 'code', 'q', 'case', 'word'];
const samePlace = (a, b) => PLACE.every((key) => a[key] === b[key]);

export function go(next) {
  if (samePlace(next, place.value)) return;
  remember();
  history.pushState(next, '');
  place.value = next;
}

/** An address that opens a place in a new tab. It is read once, and the tab then has the plain address. */
export const linkTo = ({ p }) => `/?${new URLSearchParams({ p })}`;

/** A plain click stays in the tab; one with a key or another button is left to the browser. */
export function follow(event, next) {
  if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  go(next);
}

/** The first place of a tab: what the address asks for, where the tab was before, or the file the server names. */
export function firstPlace(search, before, start) {
  const asked = new URLSearchParams(search);
  if (asked.has('p')) return { p: asked.get('p') };
  if (before) return before;
  return start ? { p: start } : {};
}

/* ── settings ── */
let saveTimer;
let saving = Promise.resolve();
const FOR_SERVER = ['languages', 'words', 'trusted'];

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
    try { await post('/api/prefs', prefs.value); } catch (error) { status.value = `Настройки не сохранены: ${error.message}`; }
  });
  return saving;
}

export async function load() {
  prefs.value = { ...DEFAULTS, ...(await api('/api/prefs').catch(() => ({}))) };
  const [listing, known] = await Promise.all([api('/api/files'), api('/api/langs')]);
  files.value = listing.files;
  root.value = listing.root;
  langs.value = known.langs;
  return listing.start;
}

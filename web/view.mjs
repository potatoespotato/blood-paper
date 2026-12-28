/** Shows the current place: a file as a page, a picture or code, or the results of a search. */
import { html, computed, effect, signal, untracked } from './preact.mjs';
import { language, t } from './i18n.mjs';
import { ask, changePrefs, filesOpen, follow, foldersOpen, go, openFolder, place, prefs, readScroll, remember, root, rowHeight, rulesSaved, saveVisit, shown, status, toc } from './state.mjs';
import { trustedBy } from './theme.mjs';
import { enliven, makePart, pictureBox } from './sheet.mjs';
import { Hits, asked, focusSearch } from './search.mjs';
import { listen } from './events.mjs';
import { pullMargins } from './drag.mjs';
import { VirtualList, copiedText } from './vlist.mjs';
import { define, isName, nameAt } from './def.mjs';
import { startFilter, toggleFilter, usesMarks } from './filter.mjs';
import { loadMarks, marks, marksInSight, marksSaved, nextMark, toggleMark } from './marks.mjs';
import { clearTints, tints, tintParam, toggleTint } from './tints.mjs';

const REMEMBER_MS = 300;
const SETTLE_FRAMES = 10;

/** What fills the view: { note }, { hits } or {} for the elements put into `content` below. */
const body = signal({});
let view;
let content;
/** The list that shows code, null while something else is on screen. */
let list = null;
/** Rises with every navigation, so a late answer for an earlier one is dropped. */
let turn = 0;
let loading = false;
/** The query whose matches are marked in the code, null for none. */
let sought = null;
/** The match gone to last: { key, line, start, end }. */
let match = null;
let stepping = false;
/** Said in the status line until the list is scrolled: { text, row }. */
let remark = null;

export const codeOnScreen = () => list !== null;

/** Files the server renders: Markdown, and a diagram on its own. */
export const isSheet = (info) => info.kind === 'markdown' || info.kind === 'diagram';

/** Replaces what is on screen. Elements go into the page as they are; notes and hits are drawn by `View`. */
function put(next, ...elements) {
  list?.destroy();
  list = null;
  content.replaceChildren(...elements);
  body.value = next;
}

const fail = (error) => {
  shown.value = {};
  toc.value = null;
  put({ note: error.message });
};

const folderName = () => root.value.split('/').pop() || root.value || 'paper';

async function navigate(at) {
  const mine = ++turn;
  loading = true;
  sought = match = remark = null;
  try {
    if (!at.root) foldersOpen.value = true;
    else if (!await openFolder(at.root, () => mine === turn)) return;
    if (at.q) await showSearch(at, mine);
    else if (at.p) await showFile(at, mine);
    else {
      shown.value = {};
      toc.value = null;
      status.value = '';
      document.title = folderName();
      put({ note: at.root ? t('Choose a file on the left or start a search.') : t('Choose a folder (Ctrl+O).') });
    }
  } catch (error) {
    if (mine === turn) fail(error);
  }
  if (mine !== turn) return;
  loading = false;
  saveVisit();
  listen(reload);
}

/** A query as the server takes it. */
const asParams = (query) => query && { q: query.q, ...(query.case && { case: 1 }), ...(query.word && { word: 1 }) };

const asSource = (source) => source && { source: 1 };
const asFilter = (filter) => filter && { filter };

async function showSearch(at, mine) {
  const { q, p, source } = at;
  status.value = t('searching…');
  const found = await ask('/api/search', { ...asParams(at), ...(p && { p, ...asSource(source) }) });
  if (mine !== turn) return;
  shown.value = { found, query: at };
  toc.value = null;
  document.title = `${q} — ${folderName()}`;
  status.value = t('matches: {hits} · files: {files}', { hits: found.hits, files: found.files.length }) + (found.partial ? ` · ${t('only a part is shown, narrow the query')}` : '');
  put(found.files.length ? { hits: found, source } : { note: t('Nothing found.') });
}

/** What a file is; `at` in the answer is the row where `line` starts. */
async function openInfo(path, line, source, filter) {
  const { wrap } = prefs.value;
  return { ...await ask('/api/open', { p: path, line, wrap, ...asSource(source), ...asFilter(filter) }), line, wrap, source: Boolean(source), filter };
}

async function showFile({ p: path, l: mark = -1, code, source, filter, line, top }, mine) {
  const info = await openInfo(path, line ?? Math.max(mark, 0), source, filter);
  if (mine !== turn) return;
  // Markdown opens as a page; its source is only shown when a search result leads to a line of it.
  const coded = info.kind !== 'image' && (mark >= 0 || (info.kind === 'html' ? Boolean(code) : !isSheet(info)));
  await loadMarks(coded ? { p: path, ...asSource(source), ...asFilter(filter) } : null);
  if (mine !== turn) return;
  shown.value = { path, info, coded };
  // The headings of the last text stay until the new ones are known, or the page would jump twice.
  if (info.kind !== 'markdown' || coded) toc.value = null;
  document.title = `${path.split('/').pop()} — ${folderName()}`;
  await draw(mine, { mark, top, row: info.at, exact: line !== undefined });
}

/** Draws `shown`. `exact` puts `row` at the very top; otherwise a marked line stands a little lower. */
async function draw(mine, { mark = -1, top, row, exact = true }) {
  const { info, coded } = shown.value;
  if (coded) showCode(info, row, mark, exact);
  else if (info.kind === 'image') { status.value = ''; put({}, pictureBox(info)); }
  else if (info.kind === 'html') showPage(info);
  else await showMarkdown(info, mine, top);
}

/** An HTML file as a page. The server decides what it may do; the frame only repeats that. */
function showPage(info) {
  const frame = document.createElement('iframe');
  frame.className = 'page';
  frame.setAttribute('sandbox', `allow-popups allow-popups-to-escape-sandbox${trustedBy(prefs.value.trusted, info.dir).length ? ' allow-scripts allow-forms allow-modals' : ''}`);
  // The server has to know how many steps of the path are the folder.
  const steps = root.value.split('/').filter(Boolean);
  frame.src = `/page/${[steps.length, ...steps, ...info.path.split('/')].map(encodeURIComponent).join('/')}`;
  status.value = 'html';
  put({}, frame);
}

function showCode(info, row, mark = -1, exact = true) {
  if (info.filter && !info.kept) { status.value = ''; put({ note: t('No line fits the filter.') }); return; }
  put({});
  list = new VirtualList(content, {
    ...info, lang: info.lang || 'text', rowHeight: rowHeight.value,
    onNumber: markLine,
    onPick: (line, text, at) => { const name = nameAt(text, at); if (name) openDefinition(name, line); },
    load: (from, count) => ask('/api/lines', { p: info.path, from, count, wrap: info.wrap, ...asSource(info.source), ...asFilter(info.filter), ...asParams(sought), ...tintParam() }),
    onStale: () => reload(),
    onMove: (at) => {
      if (remark && Math.abs((list?.topRow ?? Infinity) - remark.row) > 1) remark = null;
      status.value = `${remark ? `${remark.text} · ` : ''}${t('line {at} of {lines}', { at: at + 1, lines: info.lines })}`;
    },
  });
  list.setMarks(marks.value);
  if (row > 0 || mark >= 0) list.goTo(row, Math.min(mark, info.lines - 1), !exact);
  list.el.focus({ preventScroll: true });
}

async function showMarkdown(info, mine, top = 0) {
  const { path } = info;
  const sheet = document.createElement('article');
  sheet.className = info.kind === 'diagram' ? 'sheet drawing' : 'sheet';
  const ids = new Set();
  let parts = 1;
  for (let part = 0; part < parts; part++) {
    const answer = await ask('/api/md', { p: path, part, ...asSource(info.source) });
    if (mine !== turn) return;
    parts = answer.parts;
    const box = makePart(sheet, answer.html, path, ids);
    if (part === 0) { put({}, sheet); view.scrollTop = 0; }
    enliven(box, sheet, path);
    // Lets the browser paint and take input between parts.
    await new Promise((done) => setTimeout(done));
    if (mine !== turn) return;
  }
  if (top > 0) view.scrollTop = top;
  status.value = `${info.kind === 'diagram' ? t('diagram') : 'markdown'} · ${t('lines: {lines}', { lines: info.lines })}`;
  // Also without chapters: pages of the same width do not jump when one follows another.
  if (info.kind === 'markdown') toc.value = [...sheet.querySelectorAll('h1, h2, h3')].slice(0, 500).map((el) => ({ el, text: el.textContent, level: Number(el.tagName[1]) }));
}

/** Shows the file again after it, or the way it is shown, has changed; the place is kept. */
export async function reload() {
  const { path, coded, info: before } = shown.value;
  if (!path || loading) return;
  const mine = ++turn;
  const { top } = scroll();
  try {
    const info = await openInfo(path, list?.topLine ?? lineBefore, before.source, before.filter);
    if (mine !== turn) return;
    // The text under a mark may be another one now.
    if (coded) await loadMarks({ p: path, ...asSource(before.source), ...asFilter(before.filter) });
    if (mine !== turn) return;
    shown.value = { path, info, coded };
    await draw(mine, { top, row: info.at });
  } catch (error) {
    // Still the same file: it may come back.
    if (mine === turn) put({ note: error.message });
  }
}

/* ── moving in the text ── */
function say(...texts) {
  const text = texts.filter(Boolean).join(' · ');
  remark = text ? { text, row: list.topRow } : null;
  list.moved();
}

/** Makes sure that the list shows revision `rev` of the file. */
async function caughtUp(rev) {
  if (list && list.rev !== rev) await reload();
  return list?.rev === rev;
}

function markMatches(query) {
  if (JSON.stringify(query) === JSON.stringify(sought)) return;
  sought = query;
  list.refresh();
}

/** Goes to the next match in the code on screen, or to the one before. A press while one is on its way is dropped. */
export async function stepMatch(back) {
  if (!list || stepping) return;
  const query = asked();
  if (!query) {
    markMatches(null);
    focusSearch(true);
    return;
  }
  const mine = turn;
  const key = JSON.stringify(query);
  const from = match?.key === key ? { line: match.line, at: back ? match.start : match.end } : { line: list.target >= 0 ? list.target : list.topLine, at: 0 };
  const { path, info } = shown.value;
  stepping = true;
  try {
    const found = await ask('/api/find', { p: path, ...asParams(query), ...from, wrap: info.wrap, ...asSource(info.source), ...asFilter(info.filter), ...(back && { back: 1 }) });
    if (mine !== turn || !await caughtUp(found.rev)) return;
    markMatches(query);
    if (!found.found) { say(t('Nothing found')); return; }
    match = { key, line: found.line, start: found.start, end: found.end };
    list.goTo(found.row, found.line);
    if (!found.hidden) list.reveal(found.row, found.at);
    say(found.around && (back ? t('the search went on from the end') : t('the search went on from the start')), found.hidden && t('the match is in the hidden part of the line'));
  } catch (error) {
    if (mine === turn) status.value = error.message;
  } finally {
    stepping = false;
  }
}

/** Shows and marks a line of the code on screen, counted from 1; past the end it is the last one. */
export async function goToLine(number) {
  if (!list) return;
  const mine = turn;
  const { path, info: { source, filter } } = shown.value;
  try {
    const info = await openInfo(path, number - 1, source, filter);
    if (mine !== turn || !await caughtUp(info.rev)) return;
    match = remark = null;
    list.goTo(info.at, info.landed);
    if (filter && info.landed !== Math.min(number, info.lines) - 1) say(t('line {line} is hidden by the filter', { line: number }));
  } catch (error) {
    if (mine === turn) status.value = error.message;
  }
}

function scrollDown(rows) {
  if (list) list.moveBy(rows);
  else view.scrollTop += rows * (parseFloat(getComputedStyle(content.firstElementChild ?? view).lineHeight) || rowHeight.value);
}

function scrollHalf(times) {
  if (list) list.moveBy(times * Math.max(1, Math.floor(list.geometry.view / 2 / list.rowHeight)));
  else view.scrollTop += times * view.clientHeight / 2;
}

/** Parts of a page get their real height only once they are near, so the end moves away for some frames more. */
function scrollToEnd() {
  if (list) { list.moveBy(Infinity); return; }
  const mine = turn;
  let height;
  let top;
  let left = SETTLE_FRAMES;
  const down = () => {
    // The user has gone somewhere else meanwhile.
    if (mine !== turn || (view.scrollHeight === height && view.scrollTop !== top)) return;
    if (view.scrollHeight !== height) {
      height = view.scrollHeight;
      view.scrollTop = height;
      top = view.scrollTop;
      left = SETTLE_FRAMES;
    }
    if (left--) requestAnimationFrame(down);
  };
  down();
}

/** The line that was on top before a filter left nothing to see. */
let lineBefore = 0;

/** Leaves only the lines of `filter` on screen, or shows all of them again for ''. The line on top stays, or the next one that is left. */
function setFilter(filter) {
  if (list) lineBefore = list.topLine;
  const { filter: before, l, top, ...at } = place.value;
  // A mark from a search result would pull the text back to it.
  const code = l !== undefined && isSheet(shown.value.info) ? { l } : {};
  go({ ...at, ...code, line: lineBefore, ...asFilter(filter) }, Boolean(before && filter));
}

/** Marks a line of the code on screen, or takes its mark away. */
async function markLine(line) {
  const problem = await toggleMark(line);
  if (problem && list) say(problem);
}

/** Marks the line of the selection, or else the one gone to last. */
function markHere() {
  const selection = getSelection();
  const line = selection.isCollapsed ? undefined : list.lineAt(selection.getRangeAt(0).startContainer);
  if (line !== undefined) markLine(line);
  else if (list.target >= 0) markLine(list.target);
  else say(t('Select text in a line or click its number'));
}

/** Goes to the next marked line, or to the one before, and from the last to the first. */
export function stepMark(back) {
  if (!list) return;
  const lines = marksInSight.value;
  const from = lines.includes(list.target) ? list.target : list.topLine + (back ? 0 : -1);
  const line = nextMark(lines, from, back);
  if (line === undefined) say(marks.value.length ? t('The filter hides all marks') : t('The file has no marks'));
  else goToLine(line + 1);
}

/** Opens the place where `name`, seen on line `line`, is declared. Going back returns to that line. */
async function openDefinition(name, line) {
  const mine = turn;
  const { path, info: { source } } = shown.value;
  try {
    await define(name, line, {
      say,
      current: () => mine === turn && list !== null,
      land: (to) => {
        // The history may stand at this very line while the text was scrolled away.
        if (place.value.l === to && !place.value.filter) goToLine(to + 1);
        else go({ p: path, l: to, ...asSource(source) });
      },
    });
  } catch (error) {
    if (mine === turn) status.value = error.message;
  }
}

/** The same for the selected name. */
function defineSelection() {
  const selection = getSelection();
  const name = (copiedText(selection) ?? selection.toString()).trim();
  const line = isName(name) ? list.lineAt(selection.getRangeAt(0).startContainer) : undefined;
  if (line === undefined) say(t('Select a name first, for example with a double click'));
  else openDefinition(name, line);
}

/** Gives all places of the selected text a color, or takes it away. */
function tintSelection() {
  const text = copiedText(getSelection()) ?? getSelection().toString();
  const problem = toggleTint(text);
  if (problem) say(problem);
}

/** What a motion from motions.mjs does with the text on screen; null when the key is to be left to the browser. */
export function motionAct({ name, count }) {
  const times = count || 1;
  switch (name) {
    case 'wait': return () => {};
    case 'down': return () => scrollDown(times);
    case 'up': return () => scrollDown(-times);
    case 'halfDown': return () => scrollHalf(times);
    case 'halfUp': return () => scrollHalf(-times);
    case 'start':
    case 'end':
      if (count) return () => goToLine(count);
      if (name === 'end') return scrollToEnd;
      return () => { if (list) list.moveBy(-Infinity); else view.scrollTop = 0; };
    case 'find': return list && (() => focusSearch(true));
    case 'next': return list && (() => stepMatch(false));
    case 'previous': return list && (() => stepMatch(true));
    case 'define': return list && defineSelection;
    case 'tint': return list && tintSelection;
    case 'untint': return list && clearTints;
    case 'mark': return list && markHere;
    case 'filter': return shown.value.coded ? toggleFilter : null;
    default: return null;
  }
}

/** Runs `act` when what `read` returns changes, but not the first time. */
function onChange(read, act) {
  const value = computed(read);
  let first = true;
  effect(() => {
    value.value;
    if (first) first = false; else untracked(act);
  });
}

const scroll = () => (list ? { line: list.topLine } : { top: view?.scrollTop ?? 0 });

/** Connects the view to the state, once it is in the page. */
export function start() {
  readScroll(() => (loading ? {} : scroll()));
  onChange(() => place.value, () => navigate(place.value));
  // Only the row height needs a new list; colors are plain CSS.
  onChange(() => rowHeight.value, () => {
    if (!list) return;
    const { topRow, topLine } = list;
    showCode({ ...shown.value.info, line: topLine }, topRow);
  });
  startFilter(setFilter);
  onChange(() => marks.value, () => {
    list?.setMarks(marks.value);
    if (usesMarks(shown.value.info?.filter)) marksSaved().then(reload);
  });
  onChange(() => tints.value, () => list?.refresh());
  onChange(() => prefs.value.wrap, () => { if (list) reload(); });
  onChange(() => rulesSaved.value, () => { if (shown.value.query) navigate({ ...place.value, ...scroll() }); else reload(); });

  // Diagrams and the status line have their words from the time they were made.
  onChange(() => language.value, () => navigate({ ...place.value, ...scroll() }));
  onChange(() => filesOpen.value, saveVisit);

  let timer;
  view.addEventListener('scroll', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (!loading) { remember(); saveVisit(); } }, REMEMBER_MS);
  }, { capture: true, passive: true });
  // Code has its own scroll box; the wheel should work beside it too.
  view.addEventListener('wheel', (event) => {
    if (event.target === view) list?.el.scrollBy(event.deltaX, event.deltaY);
  }, { passive: true });
  pullMargins(view, (pixels) => { if (list) list.panBy(pixels); else view.scrollTop += pixels; });
  view.addEventListener('click', (event) => {
    const a = event.target.closest?.('a[data-path]');
    if (!a) return;
    const { path, anchor } = a.dataset;
    if (path === shown.value.path && anchor) { event.preventDefault(); document.getElementById(anchor)?.scrollIntoView(); } else follow(event, { p: path });
  });
}

export function View() {
  const { note, hits, source } = body.value;
  return html`
    <section class="view" tabindex="-1" ref=${(el) => { if (el) view = el; }}>
      ${note !== undefined && html`<p class="note">${note}</p>`}
      ${hits && html`<${Hits} key=${hits} found=${hits} source=${source} top=${shown.value.query?.top ?? 0} view=${() => view} />`}
      <div class="content" ref=${(el) => { if (el) content = el; }}></div>
    </section>`;
}

/** Switches between the text laid out and as it is in the file. */
export function SourceButton() {
  const { info, coded, path } = shown.value;
  if (!coded || isSheet(info) || !(info.pretty || info.source)) return null;
  // An HTML file would open as a page without `code`.
  const code = info.kind === 'html' && { code: true };
  return html`<button class="btn" type="button" title=${t('Show the text without laying it out')} aria-pressed=${String(info.source)}
    onClick=${() => go({ p: path, ...code, ...(!info.source && { source: true }) })}>${t('as in the file')}</button>`;
}

/** Tells whether the text on screen is laid out, or why it is not. */
export function LayoutNote() {
  const { info, coded } = shown.value;
  if (!coded) return null;
  if (info.pretty) return html`<span title=${t('Line numbers differ from the file')}>${t('laid out')}</span>`;
  return info.pretty_error ? html`<span>${t('not laid out: {why}', { why: info.pretty_error })}</span>` : null;
}

/** Whether the scripts of an HTML file may run, and whether it is shown as a page or as code. */
export function PageBar() {
  const { info, coded, path } = shown.value;
  if (info?.kind !== 'html') return null;
  const { trusted } = prefs.value;
  const by = trustedBy(trusted, info.dir);
  const name = (by[0] ?? info.dir).split('/').pop() || '/';
  return html`
    <span class="page-bar">
      <label title=${t('Scripts and network for all HTML in {dir}', { dir: by[0] ?? info.dir })}>
        <input type="checkbox" checked=${by.length > 0}
          onChange=${() => changePrefs({ trusted: by.length ? trusted.filter((t) => !by.includes(t)) : [...trusted, info.dir] })} />
        <span>${t('trust {name}', { name })}</span>
      </label>
      <button class="btn" type="button" aria-pressed=${String(coded)} onClick=${() => go(coded ? { p: path } : { p: path, code: true })}>${t('code')}</button>
    </span>`;
}

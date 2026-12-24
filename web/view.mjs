/** Shows the current place: a file as a page, a picture or code, or the results of a search. */
import { html, computed, effect, signal, untracked } from './preact.mjs';
import { ask, changePrefs, filesOpen, follow, foldersOpen, go, openFolder, place, prefs, readScroll, remember, root, rowHeight, rulesSaved, saveVisit, shown, status, toc } from './state.mjs';
import { trustedBy } from './theme.mjs';
import { enliven, makePart, pictureBox } from './sheet.mjs';
import { Hits } from './search.mjs';
import { listen } from './events.mjs';
import { VirtualList } from './vlist.mjs';

const REMEMBER_MS = 300;

/** What fills the view: { note }, { hits } or {} for the elements put into `content` below. */
const body = signal({});
let view;
let content;
/** The list that shows code, null while something else is on screen. */
let list = null;
/** Rises with every navigation, so a late answer for an earlier one is dropped. */
let turn = 0;
let loading = false;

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
      put({ note: at.root ? 'Выберите файл слева или начните поиск.' : 'Выберите папку (Ctrl+O).' });
    }
  } catch (error) {
    if (mine === turn) fail(error);
  }
  if (mine !== turn) return;
  loading = false;
  saveVisit();
  listen(reload);
}

async function showSearch(at, mine) {
  const { q, p } = at;
  status.value = 'поиск…';
  const found = await ask('/api/search', { q, ...(at.case && { case: 1 }), ...(at.word && { word: 1 }), ...(p && { p }) });
  if (mine !== turn) return;
  shown.value = { found, query: at };
  toc.value = null;
  document.title = `${q} — ${folderName()}`;
  status.value = `${found.hits} совпадений в ${found.files.length} файлах${found.partial ? ' · показана только часть, уточните запрос' : ''}`;
  put(found.files.length ? { hits: found } : { note: 'Ничего не найдено.' });
}

/** What a file is; `at` in the answer is the row where `line` starts. */
async function openInfo(path, line) {
  const { wrap } = prefs.value;
  return { ...await ask('/api/open', { p: path, line, wrap }), line, wrap };
}

async function showFile({ p: path, l: mark = -1, code, line, top }, mine) {
  const info = await openInfo(path, line ?? Math.max(mark, 0));
  if (mine !== turn) return;
  // Markdown opens as a page; its source is only shown when a search result leads to a line of it.
  const coded = info.kind !== 'image' && (mark >= 0 || (info.kind === 'html' ? Boolean(code) : !isSheet(info)));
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
  put({});
  list = new VirtualList(content, {
    ...info, lang: info.lang || 'text', rowHeight: rowHeight.value,
    load: (from, count) => ask('/api/lines', { p: info.path, from, count, wrap: info.wrap }),
    onStale: () => reload(),
    onMove: (at) => { status.value = `строка ${(at + 1).toLocaleString('ru')} из ${info.lines.toLocaleString('ru')}`; },
  });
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
    const answer = await ask('/api/md', { p: path, part });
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
  status.value = `${info.kind === 'diagram' ? 'схема' : 'markdown'} · ${info.lines.toLocaleString('ru')} строк`;
  // Also without chapters: pages of the same width do not jump when one follows another.
  if (info.kind === 'markdown') toc.value = [...sheet.querySelectorAll('h1, h2, h3')].slice(0, 500).map((el) => ({ el, text: el.textContent, level: Number(el.tagName[1]) }));
}

/** Shows the file again after it, or the way it is shown, has changed; the place is kept. */
export async function reload() {
  const { path, coded } = shown.value;
  if (!path || loading) return;
  const mine = ++turn;
  const { top } = scroll();
  try {
    const info = await openInfo(path, list?.topLine ?? 0);
    if (mine !== turn) return;
    shown.value = { path, info, coded };
    await draw(mine, { top, row: info.at });
  } catch (error) {
    // Still the same file: it may come back.
    if (mine === turn) put({ note: error.message });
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
  onChange(() => prefs.value.wrap, () => { if (list) reload(); });
  onChange(() => rulesSaved.value, () => { if (shown.value.query) navigate({ ...place.value, ...scroll() }); else reload(); });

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
  view.addEventListener('click', (event) => {
    const a = event.target.closest?.('a[data-path]');
    if (!a) return;
    const { path, anchor } = a.dataset;
    if (path === shown.value.path && anchor) { event.preventDefault(); document.getElementById(anchor)?.scrollIntoView(); } else follow(event, { p: path });
  });
}

export function View() {
  const { note, hits } = body.value;
  return html`
    <section class="view" tabindex="-1" ref=${(el) => { if (el) view = el; }}>
      ${note !== undefined && html`<p class="note">${note}</p>`}
      ${hits && html`<${Hits} key=${hits} found=${hits} top=${shown.value.query?.top ?? 0} view=${() => view} />`}
      <div class="content" ref=${(el) => { if (el) content = el; }}></div>
    </section>`;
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
      <label title=${`Скрипты и сеть для всех HTML в ${by[0] ?? info.dir}`}>
        <input type="checkbox" checked=${by.length > 0}
          onChange=${() => changePrefs({ trusted: by.length ? trusted.filter((t) => !by.includes(t)) : [...trusted, info.dir] })} />
        <span>доверять ${name}</span>
      </label>
      <button class="btn" type="button" aria-pressed=${String(coded)} onClick=${() => go(coded ? { p: path } : { p: path, code: true })}>код</button>
    </span>`;
}

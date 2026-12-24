import { VirtualList, rowHtml } from './vlist.mjs';
import { DEFAULTS, applyPrefs, trustedBy } from './theme.mjs';
import { renderSettings } from './settings.mjs';
import { chooseLang } from './langs.mjs';
import { showDiagrams } from './diagram.mjs';
import { addHandles } from './resize.mjs';

const $ = (id) => document.getElementById(id);
const view = $('view');
const RECONNECT_MS = 500;
const RETRY_MS = 200;
const MORE_LINES = 20;

let prefs = { ...DEFAULTS };
let files = [];
/** The full path of the open folder. */
let root = '';
let langs = [];
/** What is on screen: { path, info, list, line } for a file, { found } for search results. */
let current = {};
/** Rises with every navigation, so a late answer for an earlier one is dropped. */
let turn = 0;

async function api(path, params = {}, options) {
  const url = `${path}?${new URLSearchParams(params)}`;
  let response;
  for (let tries = 0; !response; tries++) {
    try {
      response = await fetch(url, options);
    } catch (error) {
      // The server is away for a moment while a new build takes over.
      if (tries >= 5) throw error;
      await new Promise((done) => setTimeout(done, RETRY_MS));
    }
  }
  const body = await response.json();
  if (!response.ok) throw new Error(body.error);
  return body;
}

function note(text) {
  const p = document.createElement('p');
  p.className = 'note';
  p.textContent = text;
  view.replaceChildren(p);
}

const rawUrl = (path) => `/raw?${new URLSearchParams({ p: path })}`;

/* ── address: #p=path&l=line or #q=text&… ── */
const go = (params) => { location.hash = new URLSearchParams(params).toString(); };
const openAt = (path, line) => go(line === undefined ? { p: path } : { p: path, l: line + 1 });

/** Hides what belongs to the file on screen. Done together with showing the next one, or the page would jump twice. */
function clearBars(keepToc = false) {
  for (const id of ['open-raw', 'lang', 'page-bar']) $(id).hidden = true;
  if (!keepToc) $('toc').hidden = true;
}

async function navigate(place) {
  const mine = ++turn;
  const params = new URLSearchParams(location.hash.slice(1));
  current.list?.destroy();
  current = {};
  try {
    if (!params.has('p') || params.has('q')) clearBars();
    if (params.has('q')) await showSearch(params, mine);
    else if (params.has('p')) await showFile(params.get('p'), params.has('l') ? Number(params.get('l')) - 1 : -1, mine, place);
    else note('Выберите файл слева или начните поиск.');
  } catch (error) {
    if (mine === turn) { clearBars(); note(error.message); }
  }
  if (mine === turn) listen();
}

/* ── files ── */
/** What a file is; `at` in the answer is the row where `line` starts. */
async function openInfo(path, line) {
  const { wrap } = prefs;
  return { ...await api('/api/open', { p: path, line, wrap }), line, wrap };
}

/** Files the server renders: Markdown, and a diagram on its own. */
const isSheet = (info) => info.kind === 'markdown' || info.kind === 'diagram';

async function showFile(path, line, mine, place) {
  const info = await openInfo(path, line >= 0 ? line : place?.line ?? 0);
  if (mine !== turn) return;
  current = { path, info, asCode: line >= 0 || new URLSearchParams(location.hash.slice(1)).has('code') };
  clearBars(info.kind === 'markdown' && line < 0);
  $('crumb').textContent = path;
  document.title = `${path.split('/').pop()} — paper`;
  $('open-raw').href = rawUrl(path);
  $('open-raw').hidden = false;
  reveal();
  if (info.kind === 'image') showImage(info);
  else if (info.kind === 'html' && !current.asCode) showPage(info);
  else if (isSheet(info) && line < 0) await showMarkdown(path, mine, place?.top);
  else showCode(info, info.at, line);
}

function showImage({ path, rev }) {
  const box = document.createElement('div');
  box.className = 'picture';
  const img = Object.assign(new Image(), { src: `${rawUrl(path)}&v=${encodeURIComponent(rev)}`, alt: path });
  box.append(img);
  const wrap = wrapImage(img);
  img.addEventListener('load', () => addHandles(wrap, {
    ...sizeStore(path, 'image'),
    size: () => ({ width: wrap.offsetWidth }),
    apply: (width) => setWidth(wrap, width),
  }), { once: true });
  view.replaceChildren(box);
  $('status').textContent = '';
}

/** An HTML file as a page. The server decides what it may do; the frame only repeats that. */
function showPage(info) {
  drawPageBar(info);
  const frame = document.createElement('iframe');
  frame.className = 'page';
  frame.setAttribute('sandbox', `allow-popups allow-popups-to-escape-sandbox${trustedBy(prefs.trusted, info.dir).length ? ' allow-scripts allow-forms allow-modals' : ''}`);
  frame.src = `/page/${info.path.split('/').map(encodeURIComponent).join('/')}`;
  view.replaceChildren(frame);
  $('status').textContent = 'html';
}

function drawPageBar({ path, dir }) {
  const by = trustedBy(prefs.trusted, dir);
  const name = (by[0] ?? dir).split('/').pop() || '/';
  $('page-bar').hidden = false;
  $('trust').checked = by.length > 0;
  $('trust-label').lastElementChild.textContent = `доверять ${name}`;
  $('trust-label').title = `Скрипты и сеть для всех HTML в ${by[0] ?? dir}`;
  $('trust').onchange = () => changePrefs({ trusted: by.length ? prefs.trusted.filter((t) => !by.includes(t)) : [...prefs.trusted, dir] });
  $('as-code').setAttribute('aria-pressed', String(current.asCode));
  $('as-code').onclick = () => go(current.asCode ? { p: path } : { p: path, code: '1' });
}

/** Shows a file from `row`, or around it when the line `mark` is to stand out. */
function showCode(info, row, mark = -1) {
  if (info.kind === 'html') drawPageBar(info);
  const rowHeight = Math.round(prefs.fontSize * prefs.codeScale * 1.55);
  $('lang').textContent = info.lang || 'text';
  // Markdown opens as a page; its source is only shown when a search result leads to a line of it.
  $('lang').hidden = isSheet(info);
  current.list = new VirtualList(view, {
    ...info, lang: info.lang || 'text', rowHeight,
    load: (from, count) => api('/api/lines', { p: info.path, from, count, wrap: info.wrap }),
    onStale: () => reload(),
    onMove: (at) => { $('status').textContent = `строка ${(at + 1).toLocaleString('ru')} из ${info.lines.toLocaleString('ru')}`; },
  });
  if (row > 0 || mark >= 0) current.list.goTo(row, Math.min(mark, info.lines - 1));
  current.list.el.focus({ preventScroll: true });
}

async function showMarkdown(path, mine, top = 0) {
  const sheet = document.createElement('article');
  sheet.className = current.info.kind === 'diagram' ? 'sheet drawing' : 'sheet';
  const ids = new Set();
  let parts = 1;
  for (let part = 0; part < parts; part++) {
    const answer = await api('/api/md', { p: path, part });
    if (mine !== turn) return;
    parts = answer.parts;
    const box = document.createElement('div');
    box.className = 'part';
    box.innerHTML = answer.html;
    localize(box, path);
    nameHeadings(box, ids);
    sheet.append(box);
    if (part === 0) { view.replaceChildren(sheet); view.scrollTop = 0; }
    showDiagrams(box);
    makeSizable(box, sheet, path);
    // Lets the browser paint and take input between parts.
    await new Promise((done) => setTimeout(done));
    if (mine !== turn) return;
  }
  if (top > 0) view.scrollTop = top;
  $('status').textContent = `${current.info.kind === 'diagram' ? 'схема' : 'markdown'} · ${current.info.lines.toLocaleString('ru')} строк`;
  showToc(sheet);
}

/** What `addHandles` needs to remember the size of `name` in a file. */
function sizeStore(path, name) {
  const file = `${root === '/' ? '' : root}/${path}`;
  return {
    stored: prefs.sizes[file]?.[name],
    save: (size) => {
      const { [name]: _, ...others } = prefs.sizes[file] ?? {};
      const { [file]: __, ...files } = prefs.sizes;
      const next = size ? { ...others, [name]: size } : others;
      changePrefs({ sizes: Object.keys(next).length ? { ...files, [file]: next } : files });
    },
  };
}

const setWidth = (node, width) => {
  node.classList.toggle('sized', width > 0);
  node.style.setProperty('--w', `${width}px`);
};

/** Lets the diagrams and pictures of a part be resized. */
function makeSizable(box, sheet, path) {
  const all = [...sheet.querySelectorAll('.diagram')];
  for (const host of box.querySelectorAll('.diagram')) {
    const { board } = host;
    if (!board) continue;
    // A file that is one diagram has the page itself for a frame.
    const frame = sheet.classList.contains('drawing') ? sheet : host;
    addHandles(host, {
      ...sizeStore(path, `diagram:${all.indexOf(host)}`),
      size: () => ({ width: frame.offsetWidth, height: board.el.offsetHeight }),
      apply: (width, height) => {
        setWidth(frame, width);
        board.height = height;
        board.fit();
      },
    });
  }
  for (const img of box.querySelectorAll('img')) {
    const wrap = wrapImage(img);
    const add = () => {
      // Badges and icons stay as they are.
      if (img.naturalWidth < 80) return;
      addHandles(wrap, {
        ...sizeStore(path, `img:${img.getAttribute('src')}`),
        size: () => ({ width: wrap.offsetWidth }),
        column: () => wrap.parentElement.clientWidth,
        apply: (width) => setWidth(wrap, width),
      });
    };
    if (img.complete) add(); else img.addEventListener('load', add, { once: true });
  }
}

function wrapImage(img) {
  const wrap = document.createElement('span');
  wrap.className = 'image-box';
  img.replaceWith(wrap);
  wrap.append(img);
  return wrap;
}

/** Points relative links and images at files of this folder. */
function localize(box, path) {
  const resolve = (href) => {
    const url = new URL(href, `http://x/${path.split('/').map(encodeURIComponent).join('/')}`);
    return { path: decodeURIComponent(url.pathname.slice(1)), anchor: decodeURIComponent(url.hash.slice(1)) };
  };
  for (const img of box.querySelectorAll('img[src]')) {
    const src = img.getAttribute('src');
    if (!/^[a-z]+:/i.test(src)) img.src = rawUrl(resolve(src).path);
  }
  for (const a of box.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href');
    if (/^[a-z]+:/i.test(href)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; continue; }
    const to = resolve(href);
    a.href = `#${new URLSearchParams({ p: to.path })}`;
    if (to.path === path && to.anchor) {
      a.onclick = (event) => { event.preventDefault(); document.getElementById(to.anchor)?.scrollIntoView(); };
    }
  }
}

/** Gives headings the anchors GitHub would, in any alphabet. */
function nameHeadings(box, ids) {
  for (const h of box.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
    const base = h.textContent.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
    let id = base;
    for (let n = 1; ids.has(id); n++) id = `${base}-${n}`;
    ids.add(id);
    h.id = id;
  }
}

function showToc(sheet) {
  const links = [...sheet.querySelectorAll('h1, h2, h3')].slice(0, 500).map((h) => {
    const a = Object.assign(document.createElement('a'), { textContent: h.textContent, href: location.hash });
    a.style.paddingLeft = `${(Number(h.tagName[1]) - 1) * 12 + 4}px`;
    a.onclick = (event) => { event.preventDefault(); h.scrollIntoView(); };
    return a;
  });
  $('toc').replaceChildren(...links);
  // Also without chapters: pages of the same width do not jump when one follows another.
  $('toc').hidden = current.info.kind !== 'markdown';
}

/** Shows the file again after it changed on disk, keeping the place. */
async function reload() {
  const { path, list, asCode } = current;
  if (!path) return;
  const mine = ++turn;
  const line = list?.topLine ?? 0;
  const top = view.scrollTop;
  try {
    const info = await openInfo(path, line);
    if (mine !== turn) return;
    list?.destroy();
    current = { path, info, asCode };
    if (list) showCode(info, info.at);
    else if (isSheet(info)) await showMarkdown(path, mine, top);
    else if (info.kind === 'html') showPage(info);
    else showImage(info);
  } catch (error) {
    if (mine === turn) note(error.message);
  }
}

/* ── events: the server says when the file or paper itself has changed ── */
let events;
let eventsFor;
let listenTimer;
let build;

function listen() {
  const path = document.hidden ? null : current.path ?? '';
  if (events && eventsFor === path) return;
  clearTimeout(listenTimer);
  events?.close();
  events = null;
  // A browser allows six connections to one server, so only visible pages hold one.
  if (path === null) return;
  const source = new EventSource(`/api/events?${new URLSearchParams({ p: path })}`);
  events = source;
  eventsFor = path;
  source.onmessage = (event) => {
    if (source !== events) return;
    const now = JSON.parse(event.data);
    if (build && now.build !== build) { restart(); return; }
    build = now.build;
    if (path && path === current.path && now.rev && now.rev !== current.info.rev) reload();
  };
  source.onerror = () => {
    if (source !== events) return;
    source.close();
    events = null;
    listenTimer = setTimeout(listen, RECONNECT_MS);
  };
}

/** Loads the page of the new build and returns to the same place. */
async function restart() {
  await savePrefs();
  sessionStorage.setItem('place', JSON.stringify({ hash: location.hash, line: current.list?.topLine, top: view.scrollTop }));
  location.reload();
}

/** The place `restart` left, once. */
function takePlace() {
  const place = JSON.parse(sessionStorage.getItem('place') ?? 'null');
  sessionStorage.removeItem('place');
  return place?.hash === location.hash ? place : null;
}

document.addEventListener('visibilitychange', listen);
// Code has its own scroll box; the wheel should work beside it too.
view.addEventListener('wheel', (event) => {
  if (event.target === view) current.list?.el.scrollBy(event.deltaX, event.deltaY);
}, { passive: true });

/* ── search ── */
async function showSearch(params, mine) {
  $('q').value = params.get('q');
  for (const [id, key] of [['opt-case', 'case'], ['opt-word', 'word']]) $(id).setAttribute('aria-pressed', String(params.get(key) === '1'));
  $('opt-here').setAttribute('aria-pressed', String(params.has('p')));
  $('crumb').textContent = params.has('p') ? `поиск в ${params.get('p')}` : 'поиск по проекту';
  $('status').textContent = 'поиск…';
  const found = await api('/api/search', params);
  if (mine !== turn) return;
  current = { found, scope: params.get('p') };
  $('status').textContent = `${found.hits} совпадений в ${found.files.length} файлах${found.partial ? ' · показана только часть, уточните запрос' : ''}`;
  if (!found.files.length) { note('Ничего не найдено.'); return; }
  const box = document.createElement('div');
  box.className = 'hits';
  box.append(...found.files.map(fileCard));
  view.replaceChildren(box);
  view.scrollTop = 0;
}

function fileCard(file) {
  const card = document.createElement('section');
  card.className = 'file';
  const title = Object.assign(document.createElement('h2'), { textContent: file.path });
  title.onclick = () => openAt(file.path, file.hunks[0].hits[0]);
  card.append(title, ...file.hunks.map((hunk) => hunkBox(file, hunk)));
  return card;
}

/** One excerpt. A click on a line opens the file there; the bars above and below show more of it. */
function hunkBox(file, hunk) {
  let from = hunk.from;
  let to = hunk.from + hunk.rows.length;
  const hits = new Set(hunk.hits);
  const box = document.createElement('div');
  box.className = 'hunk';
  const rows = document.createElement('div');
  rows.className = 'rows';
  rows.dataset.lang = file.lang;
  rows.style.setProperty('--row-h', `${Math.round(prefs.fontSize * prefs.codeScale * 1.55)}px`);
  rows.style.setProperty('--gutter-w', `${String(file.lines).length + 3}ch`);
  const make = (html, i) => {
    const row = document.createElement('div');
    row.className = hits.has(i) ? 'row hit' : 'row';
    row.innerHTML = rowHtml(i + 1, html);
    row.onclick = () => { if (getSelection().isCollapsed) openAt(file.path, i); };
    return row;
  };
  rows.append(...hunk.rows.map((html, k) => make(html, from + k)));
  const more = (text, act) => {
    const button = Object.assign(document.createElement('button'), { type: 'button', className: 'more', textContent: text });
    button.onclick = async () => {
      button.disabled = true;
      try { await act(); } catch (error) { $('status').textContent = error.message; }
      button.disabled = false;
      update();
    };
    return button;
  };
  const up = more('↑ ещё', async () => {
    const start = Math.max(0, from - MORE_LINES);
    const page = await api('/api/lines', { p: file.path, from: start, count: from - start });
    rows.prepend(...page.rows.map((html, k) => make(html, start + k)));
    from = start;
  });
  const down = more('↓ ещё', async () => {
    const page = await api('/api/lines', { p: file.path, from: to, count: MORE_LINES });
    rows.append(...page.rows.map((html, k) => make(html, to + k)));
    to += page.rows.length;
  });
  const update = () => { up.hidden = from === 0; down.hidden = to >= file.lines; };
  update();
  box.append(up, rows, down);
  return box;
}

const pressed = (id) => $(id).getAttribute('aria-pressed') === 'true';

function submitSearch() {
  const q = $('q').value;
  if (!q.trim()) return;
  const params = { q };
  if (pressed('opt-case')) params.case = '1';
  if (pressed('opt-word')) params.word = '1';
  const here = current.path ?? current.scope;
  if (pressed('opt-here') && here) params.p = here;
  go(params);
}

$('find').onsubmit = (event) => { event.preventDefault(); submitSearch(); };
for (const id of ['opt-case', 'opt-word', 'opt-here']) {
  $(id).onclick = () => { $(id).setAttribute('aria-pressed', String(!pressed(id))); if (current.found) submitSearch(); };
}

/* ── file tree ── */
function treeOf(paths) {
  const root = { dirs: new Map(), files: [] };
  for (const path of paths) {
    const names = path.split('/');
    const file = names.pop();
    let at = root;
    for (const name of names) {
      if (!at.dirs.has(name)) at.dirs.set(name, { dirs: new Map(), files: [] });
      at = at.dirs.get(name);
    }
    at.files.push([file, path]);
  }
  return root;
}

function fileLink(label, path) {
  const a = Object.assign(document.createElement('a'), { textContent: label, title: path, href: `#${new URLSearchParams({ p: path })}` });
  a.dataset.path = path;
  return a;
}

/** A folder's rows are made when it is first opened. */
function branch(node) {
  const dirs = [...node.dirs].sort(([a], [b]) => a.localeCompare(b)).map(([name, child]) => {
    const box = document.createElement('details');
    box.append(Object.assign(document.createElement('summary'), { textContent: name }));
    box.dataset.name = name;
    let inner;
    box.fill = () => {
      if (inner) return inner;
      inner = document.createElement('div');
      inner.append(...branch(child));
      box.append(inner);
      markActive();
      return inner;
    };
    box.addEventListener('toggle', box.fill, { once: true });
    return box;
  });
  return [...dirs, ...node.files.map(([name, path]) => fileLink(name, path))];
}

function drawTree() {
  const wanted = $('filter').value.trim().toLowerCase();
  const rows = wanted
    ? files.filter((f) => f.toLowerCase().includes(wanted)).slice(0, 200).map((f) => fileLink(f, f))
    : branch(treeOf(files));
  $('tree').replaceChildren(...rows);
  reveal();
}

/** Opens the folders down to the file on screen and brings it into view. */
function reveal() {
  let at = $('tree');
  for (const name of current.path?.split('/').slice(0, -1) ?? []) {
    const box = [...at.children].find((child) => child.dataset.name === name);
    if (!box) break;
    at = box.fill();
    box.open = true;
  }
  markActive();
  $('tree').querySelector('a.on')?.scrollIntoView({ block: 'nearest' });
}

function markActive() {
  for (const a of $('tree').querySelectorAll('a')) a.classList.toggle('on', a.dataset.path === current.path);
}

$('filter').oninput = drawTree;
$('filter').onkeydown = (event) => {
  if (event.key === 'Enter') $('tree').querySelector('a')?.click();
};
$('toggle-files').onclick = () => { $('files').hidden = !$('files').hidden; };

/* ── settings ── */
let saveTimer;
function changePrefs(patch) {
  const before = prefs.fontSize * prefs.codeScale;
  prefs = { ...prefs, ...patch };
  applyPrefs(prefs);
  // Only the row height needs a new list; colors are plain CSS.
  if (current.list && before !== prefs.fontSize * prefs.codeScale) {
    const { topRow, topLine } = current.list;
    current.list.destroy();
    showCode({ ...current.info, line: topLine }, topRow);
  }
  if ('wrap' in patch && current.list) reload();
  clearTimeout(saveTimer);
  // The server colors by the saved settings, so these go first and the text is asked for again.
  if ('languages' in patch || 'words' in patch || 'trusted' in patch) savePrefs().then(() => (current.found ? navigate() : reload()));
  else saveTimer = setTimeout(savePrefs, 300);
}

let saving = Promise.resolve();

/** Saves one at a time: requests sent together could arrive in another order and leave old settings behind. */
function savePrefs() {
  clearTimeout(saveTimer);
  saving = saving.then(async () => {
    try {
      await api('/api/prefs', {}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(prefs) });
    } catch (error) {
      $('status').textContent = `Настройки не сохранены: ${error.message}`;
    }
  });
  return saving;
}

$('lang').onclick = () => {
  const { info } = current;
  chooseLang({
    info, langs, chosen: prefs.languages[info.pattern],
    pick: (id) => {
      const { [info.pattern]: _, ...others } = prefs.languages;
      changePrefs({ languages: id === 'auto' ? others : { ...others, [info.pattern]: id } });
    },
  });
};

function openSettings() {
  $('settings').showModal();
  renderSettings($('settings'), () => prefs, changePrefs, (params) => api('/api/fonts', params), langs);
}
$('open-settings').onclick = openSettings;
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyPrefs(prefs));

/* ── keys ── */
addEventListener('keydown', (event) => {
  if (document.querySelector('dialog[open]')) return;
  const ctrl = event.ctrlKey || event.metaKey;
  const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName);
  const search = (here) => {
    event.preventDefault();
    $('opt-here').setAttribute('aria-pressed', String(here));
    $('q').focus();
    $('q').select();
  };
  if (ctrl && event.shiftKey && event.code === 'KeyF') search(false);
  // Prose is wholly in the page, so the browser's own search works there.
  else if (ctrl && event.code === 'KeyF' && current.list) search(true);
  else if (ctrl && event.code === 'KeyP') { event.preventDefault(); $('files').hidden = false; $('filter').focus(); $('filter').select(); }
  else if (ctrl && event.code === 'KeyB') { event.preventDefault(); $('toggle-files').click(); }
  else if (event.key === ',' && !typing && !ctrl) openSettings();
});

addEventListener('hashchange', () => navigate());

prefs = { ...DEFAULTS, ...(await api('/api/prefs').catch(() => ({}))) };
applyPrefs(prefs);
const [listing, known] = await Promise.all([api('/api/files'), api('/api/langs')]);
files = listing.files;
root = listing.root;
langs = known.langs;
drawTree();
if (!location.hash && listing.start) openAt(listing.start); else navigate(takePlace());

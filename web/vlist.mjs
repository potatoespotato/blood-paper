import { Geometry } from './geometry.mjs';

const PAGE = 200;
const KEEP_PAGES = 40;
const EXTRA_ROWS = 30;

export function rowHtml(number, html) {
  return `<span class="ln">${number}</span><span>${html}</span>`;
}

/** How many characters of `text` its first `bytes` bytes of UTF-8 are. */
export function charsIn(text, bytes) {
  let i = 0;
  while (i < text.length && bytes > 0) {
    const code = text.codePointAt(i);
    bytes -= code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
    i += code < 0x10000 ? 1 : 2;
  }
  return i;
}

/** The box on screen of character `at` in an element. */
function boxAt(el, at) {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node; (node = walk.nextNode()); at -= node.length) {
    if (at >= node.length) continue;
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + 1);
    return range.getBoundingClientRect();
  }
  return null;
}

/** The character of a row's text that a click hit, and that text; null for a click beside it. */
function hitIn(row, { target, clientX, clientY }) {
  // The first is the standard; older browsers have only the second.
  const caret = document.caretPositionFromPoint?.(clientX, clientY);
  const range = caret ? null : document.caretRangeFromPoint?.(clientX, clientY);
  const node = caret?.offsetNode ?? range?.startContainer;
  const text = row.lastElementChild;
  // Beside the text the nearest character would be given.
  if (!node || !text.contains(target) || !text.contains(node)) return null;
  const before = document.createRange();
  before.selectNodeContents(text);
  before.setEnd(node, caret?.offset ?? range.startOffset);
  return { text: text.textContent, at: before.toString().length };
}

/** The selected text; the rows of a wrapped line are joined again. Null leaves the copy to the browser. */
export function copiedText(selection) {
  if (!selection?.rangeCount || selection.isCollapsed) return null;
  const rows = [...selection.getRangeAt(0).cloneContents().querySelectorAll('.row')];
  if (!rows.length) return null;
  return rows.map((row, i) => {
    row.querySelector('.ln')?.remove();
    return (i && !row.classList.contains('cont') ? '\n' : '') + row.textContent;
  }).join('');
}

/** A code file of any length: only the rows near the screen exist, pages of lines load as they come into view. */
export class VirtualList {
  /**
   * With `wrap`, a long line takes several rows, and the pages tell which line each row belongs to.
   * @param load (from, count) => Promise<{rev, rows, nums, cont}>, counted in rows
   * @param onNumber called with the line, from 0, whose number was clicked
   * @param onPick called with a line, from 0, the text of the row and the character in it that was clicked with Ctrl or Cmd
   * @param onStale called when the server answers with another revision of the file
   */
  constructor(host, { lines, rows, kept, filter, line, wrap, width, lang, rev, rowHeight, load, onStale, onMove, onNumber, onPick }) {
    Object.assign(this, { rows, kept, wrap, rev, rowHeight, load, onStale, onMove });
    /** Whether rows are only some of the lines, so that the pages tell their numbers. */
    this.picked = Boolean(filter);
    /** Gaps are drawn between groups of lines; among single lines nearly every row would have one. */
    this.grouped = this.picked && JSON.parse(filter).near > 0;
    /** The lines with a mark, from 0. */
    this.marks = new Set();
    this.pages = new Map();
    this.waiting = new Set();
    this.shown = new Map();
    this.target = -1;
    /** Rises when the pages have to be asked for again. */
    this.version = 0;
    /** What `reveal` still waits for. */
    this.sought = null;
    this.topLine = line;
    this.el = document.createElement('div');
    this.el.className = 'vlist';
    this.el.tabIndex = 0;
    this.el.dataset.lang = lang;
    this.el.style.setProperty('--row-h', `${rowHeight}px`);
    this.el.style.setProperty('--gutter-w', `${String(lines).length + 3}ch`);
    this.size = document.createElement('div');
    this.size.className = 'vlist-size';
    this.size.style.width = `${(wrap || width) + String(lines).length + 6}ch`;
    this.size.style.fontFamily = 'var(--font-mono)';
    this.size.style.fontSize = 'var(--code-font-size)';
    this.el.append(this.size);
    host.replaceChildren(this.el);
    this.geometry = new Geometry(rows, rowHeight, this.el.clientHeight);
    this.size.style.height = `${this.geometry.height}px`;
    // A chosen number of characters fits even when the page is set narrower.
    const missing = this.size.offsetWidth - this.el.clientWidth;
    if (wrap && missing > 0) this.el.style.maxWidth = `${this.el.offsetWidth + missing}px`;
    this.el.addEventListener('scroll', () => this.scrolled(), { passive: true });
    this.el.addEventListener('copy', (event) => {
      const text = copiedText(getSelection());
      if (text === null) return;
      event.clipboardData.setData('text/plain', text);
      event.preventDefault();
    });
    this.el.addEventListener('click', (event) => {
      const { target } = event;
      const line = this.lineAt(target);
      if (line === undefined) return;
      if (target.closest('.ln')) { onNumber?.(line); return; }
      const hit = (event.ctrlKey || event.metaKey) && hitIn(target.closest('.row'), event);
      if (hit) onPick?.(line, hit.text, hit.at);
    });
    this.observer = new ResizeObserver(() => this.resized());
    this.observer.observe(this.el);
    this.draw();
  }

  destroy() {
    this.closed = true;
    clearTimeout(this.timer);
    this.observer.disconnect();
  }

  /** The first row on screen. The browser rounds a scroll to a pixel of the screen, so one that lacks a pixel is there. */
  get topRow() { return Math.floor((this.geometry.top + 1) / this.rowHeight); }

  /** The line of a row, from 0; undefined until its page has loaded. */
  lineOf(row) {
    if (!this.wrap && !this.picked) return row;
    const num = this.pages.get(Math.floor(row / PAGE))?.nums[row % PAGE];
    return num && num - 1;
  }

  /** The line, from 0, that a node on screen belongs to; undefined for a node outside the text. */
  lineAt(node) {
    const row = (node?.nodeType === 1 ? node : node?.parentElement)?.closest('.row');
    for (const [i, box] of this.shown) if (box === row) return this.lineOf(i);
    return undefined;
  }

  setMarks(lines) {
    this.marks = new Set(lines);
    for (const [i, row] of this.shown) this.dress(row, i);
  }

  scrolled() {
    const wanted = this.geometry.scrolled(this.el.scrollTop);
    if (Math.abs(wanted - this.el.scrollTop) >= 1) this.el.scrollTop = wanted;
    this.draw();
  }

  resized() {
    const top = this.geometry.top;
    this.geometry.resize(this.el.clientHeight);
    this.size.style.height = `${this.geometry.height}px`;
    this.el.scrollTop = this.geometry.moveTo(top);
    this.draw();
  }

  /** Shows `row` at the top, or a third of the way down with `lower`. The line `mark`, from 0, stands out. */
  goTo(row, mark = -1, lower = mark >= 0) {
    this.target = mark;
    this.sought = null;
    const lead = lower && mark >= 0 ? this.geometry.view / 3 : 0;
    this.el.scrollTop = this.geometry.moveTo(row * this.rowHeight - lead);
    for (const [i, box] of this.shown) this.fill(box, i);
    this.draw();
  }

  /** Scrolls by any number of rows, to the start of a row; unlike a plain scroll it is exact in a squeezed list too. */
  moveBy(rows) {
    this.el.scrollTop = this.geometry.moveTo((Math.round(this.geometry.top / this.rowHeight) + rows) * this.rowHeight);
    this.draw();
  }

  /** Scrolls by pixels, exact in a squeezed list too. */
  panBy(pixels) {
    this.el.scrollTop = this.geometry.moveTo(this.geometry.top + pixels);
    this.draw();
  }

  /** Scrolls sideways, once the row has loaded, so that byte `at` of its text can be seen. */
  reveal(row, at) {
    this.sought = { row, at };
    this.uncover();
  }

  uncover() {
    if (!this.sought) return;
    const { row, at } = this.sought;
    const box = this.shown.get(row);
    if (!box || !this.pages.has(Math.floor(row / PAGE))) return;
    this.sought = null;
    const text = box.lastElementChild;
    const place = boxAt(text, charsIn(text.textContent, at));
    if (!place) return;
    const { left } = this.el.getBoundingClientRect();
    const from = left + box.firstElementChild.offsetWidth;
    const to = left + this.el.clientWidth;
    if (place.left < from || place.right > to) this.el.scrollLeft += place.left - from - (to - from) / 3;
  }

  /** Asks for the pages again; the rows stay as they are until the new ones come. */
  refresh() {
    this.version++;
    this.fetchVisible();
  }

  draw() {
    const [first, last] = this.geometry.range(EXTRA_ROWS);
    for (const [i, row] of this.shown) {
      if (i < first || i >= last) { row.remove(); this.shown.delete(i); }
    }
    let previous;
    for (let i = first; i < last; i++) {
      let row = this.shown.get(i);
      if (!row) {
        row = document.createElement('div');
        this.fill(row, i);
        this.shown.set(i, row);
        // In the order of the text, so that a selection runs through the rows as they look.
        if (previous) previous.after(row); else this.size.prepend(row);
      }
      row.style.top = `${i * this.rowHeight - this.geometry.offset}px`;
      previous = row;
    }
    this.moved();
    // A short wait skips the pages a fast drag only passes over.
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.fetchVisible(), 30);
  }

  moved() {
    this.topLine = this.lineOf(this.topRow) ?? this.topLine;
    this.onMove?.(this.topLine);
  }

  /** Whether a row goes on with the line of the row before it. */
  goesOn(i) {
    const page = this.pages.get(Math.floor(i / PAGE));
    return this.wrap > 0 && !!page && (i % PAGE ? page.nums[i % PAGE] === page.nums[i % PAGE - 1] : page.cont);
  }

  /** Whether lines are left out right above a row. */
  hasGap(i) {
    if (!this.grouped || !i || this.goesOn(i)) return false;
    return this.lineOf(i) - this.lineOf(i - 1) > 1;
  }

  dress(row, i) {
    const line = this.lineOf(i);
    row.className = `row${line === this.target ? ' target' : ''}${this.goesOn(i) ? ' cont' : ''}${this.marks.has(line) ? ' marked' : ''}${this.hasGap(i) ? ' gap' : ''}`;
  }

  fill(row, i) {
    const page = this.pages.get(Math.floor(i / PAGE));
    const line = this.lineOf(i);
    const cont = this.goesOn(i);
    this.dress(row, i);
    row.innerHTML = rowHtml(cont || line === undefined ? '' : line + 1, page?.rows[i % PAGE] ?? '');
  }

  fetchVisible() {
    const [first, last] = this.geometry.range(PAGE / 2);
    for (let p = Math.floor(first / PAGE); p * PAGE < last; p++) {
      const known = this.pages.get(p);
      if (known) { this.pages.delete(p); this.pages.set(p, known); }
      if (known?.version !== this.version) this.fetchPage(p);
    }
  }

  async fetchPage(p) {
    if (this.waiting.has(p)) return;
    this.waiting.add(p);
    const { version } = this;
    try {
      const page = await this.load(p * PAGE, PAGE);
      if (this.closed) return;
      // Marks put in another tab can change what a filter picks.
      if (page.rev !== this.rev || (this.picked && page.kept !== this.kept)) { this.onStale(); return; }
      this.pages.set(p, { ...page, version });
      while (this.pages.size > KEEP_PAGES) this.pages.delete(this.pages.keys().next().value);
      for (const [i, row] of this.shown) if (Math.floor(i / PAGE) === p) this.fill(row, i);
      const after = (p + 1) * PAGE;
      if (this.shown.has(after)) this.dress(this.shown.get(after), after);
      this.moved();
      this.uncover();
    } catch (error) {
      console.warn('lines', p, error);
    } finally {
      this.waiting.delete(p);
      if (version !== this.version && !this.closed) this.fetchVisible();
    }
  }
}

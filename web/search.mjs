/** Search over the text of the project: the form in the header and the excerpts it finds. */
import { html, effect, signal, untracked, useLayoutEffect, useSignal } from './preact.mjs';
import { t } from './i18n.mjs';
import { ask, go, place, rowHeight, shown, status } from './state.mjs';
import { rowHtml } from './vlist.mjs';

const MORE_LINES = 20;

const form = { q: signal(''), case: signal(false), word: signal(false), here: signal(false) };
let input;

// Going back to a search brings its words back too.
effect(() => {
  const at = place.value;
  if (!at.q) return;
  form.q.value = at.q;
  form.case.value = Boolean(at.case);
  form.word.value = Boolean(at.word);
  form.here.value = Boolean(at.p);
});

/** What the form asks for, null while it is blank. */
export function asked() {
  const q = form.q.value;
  return q.trim() ? { q, ...(form.case.value && { case: true }), ...(form.word.value && { word: true }) } : null;
}

function submit() {
  const query = asked();
  if (!query) return;
  const { path, info, query: last } = shown.value;
  const here = form.here.value && (path ?? last?.p);
  // The file is searched as it is shown.
  const source = path ? info.source : last?.source;
  go({ ...query, ...(here && { p: here, ...(source && { source }) }) });
}

/** Puts the cursor into the search field, for one file or for all. */
export function focusSearch(here) {
  form.here.value = here;
  input.focus();
  input.select();
}

/** `step(back)` goes to the next match in the open file, or to the one before. */
export function SearchForm({ step }) {
  const option = (key, label, title) => html`
    <button class="btn" type="button" title=${title} aria-pressed=${String(form[key].value)}
      onClick=${() => { form[key].value = !form[key].value; if (untracked(() => shown.value.query)) submit(); }}>${label}</button>`;
  return html`
    <form class="find" onSubmit=${(event) => { event.preventDefault(); submit(); }}>
      <input class="input" type="search" placeholder=${t('Search text (Ctrl+Shift+F)')} autocomplete="off" spellcheck=${false}
        ref=${(el) => { if (el) input = el; }} value=${form.q.value} onInput=${(event) => { form.q.value = event.target.value; }} />
      ${option('case', 'Aa', t('Match case'))}
      ${option('word', 'W', t('Whole word'))}
      ${option('here', t('in file'), t('Only this file (Ctrl+F)'))}
      <button class="btn" type="button" title=${t('Previous match in the file (Shift+F3)')} aria-label=${t('Previous match')} disabled=${!shown.value.coded} onClick=${() => step(true)}>↑</button>
      <button class="btn" type="button" title=${t('Next match in the file (F3)')} aria-label=${t('Next match')} disabled=${!shown.value.coded} onClick=${() => step(false)}>↓</button>
    </form>`;
}

/** `source` when the file was searched as it is, not laid out. */
export function Hits({ found, source, top, view }) {
  useLayoutEffect(() => { view().scrollTop = top; }, []);
  return html`<div class="hits">${found.files.map((file) => html`<${FileCard} key=${file.path} file=${file} source=${source} />`)}</div>`;
}

function FileCard({ file, source }) {
  const open = (line) => go({ p: file.path, l: line, ...(source && { source }) });
  return html`
    <section class="file">
      <h2 onClick=${() => open(file.hunks[0].hits[0])}>${file.path}</h2>
      ${file.hunks.map((hunk) => html`<${Hunk} key=${hunk.from} file=${file} hunk=${hunk} source=${source} open=${open} />`)}
    </section>`;
}

/** One excerpt under the declarations it is in. A click on a line opens the file there; the bars above and below show more of it. */
function Hunk({ file, hunk, source, open }) {
  const part = useSignal({ from: hunk.from, rows: hunk.rows });
  const busy = useSignal(false);
  const { from, rows } = part.value;
  const to = from + rows.length;
  const more = async (start, count, join) => {
    busy.value = true;
    try {
      const page = await ask('/api/lines', { p: file.path, from: start, count, ...(source && { source: 1 }) });
      part.value = join(page.rows);
    } catch (error) {
      status.value = error.message;
    }
    busy.value = false;
  };
  const up = () => { const start = Math.max(0, from - MORE_LINES); return more(start, from - start, (next) => ({ from: start, rows: [...next, ...rows] })); };
  // Declarations that came into sight are not shown twice.
  const scope = hunk.scope.filter(({ line }) => line < from);
  const down = () => more(to, MORE_LINES, (next) => ({ from, rows: [...rows, ...next] }));
  const lines = { '--row-h': `${rowHeight.value}px`, '--gutter-w': `${String(file.lines).length + 3}ch` };
  const row = (line, text, kind) => html`
    <div key=${line} class=${kind} dangerouslySetInnerHTML=${{ __html: rowHtml(line + 1, text) }}
      onClick=${() => { if (getSelection().isCollapsed) open(line); }}></div>`;
  return html`
    <div class="hunk">
      ${scope.length > 0 && html`<div class="rows scope" data-lang=${file.lang} style=${lines}>${scope.map(({ line, html: text }) => row(line, text, 'row'))}</div>`}
      ${from > 0 && html`<button type="button" class="more" disabled=${busy.value} onClick=${up}>${t('↑ more')}</button>`}
      <div class="rows" data-lang=${file.lang} style=${lines}>
        ${rows.map((text, k) => row(from + k, text, hunk.hits.includes(from + k) ? 'row hit' : 'row'))}
      </div>
      ${to < file.lines && html`<button type="button" class="more" disabled=${busy.value} onClick=${down}>${t('↓ more')}</button>`}
    </div>`;
}

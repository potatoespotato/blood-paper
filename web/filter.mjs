/** The bar that leaves only some lines of a file on screen. The server picks the lines, see filter.blood. */
import { html, effect, signal, untracked, useLayoutEffect, useRef } from './preact.mjs';
import { t } from './i18n.mjs';
import { place, prefs, shown } from './state.mjs';
import { tints } from './tints.mjs';

const TYPING_MS = 300;
const NEAR = [0, 2, 5, 20];
const BLANK = { q: '', case: false, word: false, rules: [], tints: false, marks: false, near: 0, hide: false };

/** What the bar asks for. It stays when the bar is closed, so that the same key brings the filter back. */
const form = signal(BLANK);
export const filterOpen = signal(false);

/** The filter as the server takes it, '' when nothing is asked for. `colored` are the texts with a color. */
export function composed({ q, case: exact, word, rules, tints: byTint, marks, near, hide }, colored) {
  const texts = byTint ? colored.filter(Boolean) : [];
  if (!q.trim() && !rules.length && !texts.length && !marks) return '';
  return JSON.stringify({
    ...(q.trim() && { q, ...(exact && { case: true }), ...(word && { word: true }) }),
    ...(rules.length && { rules }), ...(texts.length && { tints: texts }), ...(marks && { marks }),
    ...(hide ? { hide } : near && { near }),
  });
}

/** The form that gives such a filter. */
export function parsed(filter) {
  const { tints: texts, ...rest } = JSON.parse(filter);
  return { ...BLANK, ...rest, tints: Boolean(texts) };
}

export const usesMarks = (filter) => Boolean(filter && JSON.parse(filter).marks);

/** Shows the lines of a filter; set by view.mjs. */
let show = () => {};
/** The filter this bar has asked for last: any other one comes from the history. */
let own = '';
let file;
let timer;

function apply() {
  clearTimeout(timer);
  own = filterOpen.value ? composed(form.value, tints.value) : '';
  show(own);
}

/** Connects the bar to the view. */
export function startFilter(act) {
  show = act;
  effect(() => {
    const { filter = '', p, root } = place.value;
    const same = file === `${root} ${p}`;
    file = `${root} ${p}`;
    if (same && filter === own) return;
    own = filter;
    filterOpen.value = Boolean(filter);
    if (filter) form.value = parsed(filter);
  });
  effect(() => {
    tints.value;
    untracked(() => { if (filterOpen.value && form.value.tints) apply(); });
  });
}

export function toggleFilter() {
  filterOpen.value = !filterOpen.value;
  apply();
}

function change(patch, wait = 0) {
  form.value = { ...form.value, ...patch };
  clearTimeout(timer);
  if (wait) timer = setTimeout(apply, wait); else apply();
}

const Toggle = ({ label, title, on, set }) => html`<button type="button" class="btn" title=${title} aria-pressed=${String(on)} onClick=${() => set(!on)}>${label}</button>`;

/** The rules that are on and hold for the language, with their places in the settings. */
export const rulesFor = (rules, lang) => rules.map((rule, at) => ({ rule, at })).filter(({ rule }) => rule.on !== false && rule.blocks.length > 0 && [undefined, '', '*', lang].includes(rule.lang));

function Rules({ lang, chosen }) {
  const rules = rulesFor(prefs.value.highlights, lang);
  if (!rules.length) return null;
  const set = (at, on) => change({ rules: on ? [...chosen, at].sort((a, b) => a - b) : chosen.filter((r) => r !== at) });
  return html`
    <details class="menu">
      <summary class="btn">${t('rules')}${chosen.length > 0 && `: ${chosen.length}`} ▾</summary>
      <div class="menu-list">${rules.map(({ rule, at }) => html`
        <label key=${at}><input type="checkbox" checked=${chosen.includes(at)} onChange=${(event) => set(at, event.target.checked)} /> ${rule.name || t('No name')}</label>`)}</div>
    </details>`;
}

function Bar({ info }) {
  const input = useRef();
  useLayoutEffect(() => { input.current.focus({ preventScroll: true }); }, []);
  const now = form.value;
  const leave = (event) => {
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    event.preventDefault();
    if (event.key === 'Enter') apply();
    // The keys of the text work again.
    input.current.blur();
  };
  const count = info.filter && t('{kept} of {lines}', { kept: info.kept, lines: info.lines }) + (info.partial ? ` · ${t('only a part of the file was looked through')}` : '');
  return html`
    <div class="filter-bar" role="group" aria-label=${t('Line filter')}>
      <input class="input" type="search" placeholder=${t('Lines with the text')} aria-label=${t('Lines with the text')} autocomplete="off" spellcheck=${false} ref=${input}
        value=${now.q} onInput=${(event) => change({ q: event.target.value }, TYPING_MS)} onKeyDown=${leave} />
      <${Toggle} label="Aa" title=${t('Match case')} on=${now.case} set=${(on) => change({ case: on })} />
      <${Toggle} label="W" title=${t('Whole word')} on=${now.word} set=${(word) => change({ word })} />
      <${Rules} lang=${info.lang} chosen=${now.rules} />
      <${Toggle} label=${t('colors')} title=${t('Lines with colored text (c)')} on=${now.tints} set=${(on) => change({ tints: on })} />
      <${Toggle} label=${t('marks')} title=${t('Lines with a mark (m)')} on=${now.marks} set=${(on) => change({ marks: on })} />
      <label class="tone">${t('around')}
        <select disabled=${now.hide} title=${t('How many lines to show around each one that fits')} onChange=${(event) => change({ near: Number(event.target.value) })}>
          ${NEAR.map((n) => html`<option key=${n} value=${n} selected=${n === now.near}>${n}</option>`)}
        </select>
      </label>
      <label class="tone"><input type="checkbox" checked=${now.hide} onChange=${(event) => change({ hide: event.target.checked })} /> ${t('hide the lines that fit')}</label>
      <span class="filter-count" role="status">${count}</span>
      <button type="button" class="btn" title=${t('Show the whole file (f)')} aria-label=${t('Close the filter')} onClick=${toggleFilter}>×</button>
    </div>`;
}

export function FilterBar() {
  const { info, coded } = shown.value;
  return filterOpen.value && coded ? html`<${Bar} info=${info} />` : null;
}

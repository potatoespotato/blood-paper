import { html, effect, render, signal } from './preact.mjs';
import { language, pickLanguage, t } from './i18n.mjs';
import { chooseLang } from './langs.mjs';
import { start as startEvents } from './events.mjs';
import { FilterBar, filterOpen, toggleFilter } from './filter.mjs';
import { Folders } from './folders.mjs';
import { GoToLine } from './goto.mjs';
import { Marks } from './marks.mjs';
import { motionReader } from './motions.mjs';
import { Picker } from './picker.mjs';
import { RuleEditor, ruleFromSelection } from './rules.mjs';
import { SearchForm, focusSearch } from './search.mjs';
import { Settings } from './settings.mjs';
import { filesOpen, firstPlace, folders, foldersOpen, lineOpen, load, picker, place, prefs, rawUrl, ruleOpen, settingsOpen, shown, status, toc } from './state.mjs';
import { applyPrefs } from './theme.mjs';
import { Tints } from './tints.mjs';
import { Files, focusFilter } from './tree.mjs';
import { LayoutNote, PageBar, SourceButton, View, codeOnScreen, goToLine, isSheet, motionAct, start, stepMark, stepMatch } from './view.mjs';

function Top() {
  const { path, query } = shown.value;
  const where = query ? (query.p ? t('search in {path}', { path: query.p }) : t('search in the project')) : path;
  return html`
    <header class="top">
      <button class="btn" title=${t('Files (Ctrl+B)')} onClick=${toggleFiles}>files</button>
      <span class="crumb">${where}</span>
      <${SearchForm} step=${stepMatch} />
      <${PageBar} />
      <${SourceButton} />
      ${path && html`<a class="btn" target="_blank" rel="noopener" href=${rawUrl(path)}>raw</a>`}
      <button class="btn" title=${t('Settings (,)')} onClick=${openSettings}>prefs</button>
    </header>`;
}

const Toc = () => html`
  <nav class="side side--toc" hidden=${!toc.value}>
    ${toc.value?.map(({ el, text, level }, i) => html`
      <a key=${i} href="#" style=${{ paddingLeft: `${(level - 1) * 12 + 4}px` }} onClick=${(event) => { event.preventDefault(); el.scrollIntoView(); }}>${text}</a>`)}
  </nav>`;

function Status() {
  const { info, coded } = shown.value;
  return html`
    <footer class="status">
      ${coded && !isSheet(info) && html`<button class="btn" title=${t('Change the highlighting language')} onClick=${chooseLang}>${info.lang || 'text'}</button>
        <button class="btn" title=${t('Highlighting rule from the selected line')} onMouseDown=${(event) => event.preventDefault()} onClick=${ruleFromSelection}>${t('+ rule')}</button>
        <button class="btn" title=${t('Show only the lines you need (f)')} aria-pressed=${String(filterOpen.value)} onClick=${toggleFilter}>${t('filter')}</button>`}
      <span>${status.value}</span>
      <${LayoutNote} />
      ${coded && html`<${Marks} /><${Tints} />`}
    </footer>`;
}

const App = () => html`
  <${Top} />
  <main class="layout"><${Files} /><div class="stage"><${FilterBar} /><${View} /></div><${Toc} /></main>
  <${Status} />
  ${foldersOpen.value && html`<${Folders} />`}
  ${settingsOpen.value && html`<${Settings} />`}
  ${ruleOpen.value && html`<${RuleEditor} ...${ruleOpen.value} />`}
  ${lineOpen.value && html`<${GoToLine} go=${goToLine} />`}
  ${picker.value && html`<${Picker} ...${picker.value} />`}`;

const toggleFiles = () => { filesOpen.value = !filesOpen.value; };
const openFolders = () => { foldersOpen.value = true; };
const openSettings = () => { settingsOpen.value = true; };

const motions = motionReader();
effect(() => { place.value; motions.reset(); });

addEventListener('keydown', (event) => {
  if (document.querySelector('dialog[open]')) return;
  const ctrl = event.ctrlKey || event.metaKey;
  const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName);
  if (typing) motions.reset();
  const motion = typing ? null : motions.read(event);
  const act = (() => {
    if (motion) return motionAct(motion);
    if (event.key === 'F3' && !ctrl && !event.altKey) return codeOnScreen() ? () => stepMatch(event.shiftKey) : null;
    if (event.key === 'F2' && !ctrl && !event.altKey) return codeOnScreen() ? () => stepMark(event.shiftKey) : null;
    if (ctrl && event.code === 'KeyG' && !event.shiftKey) return codeOnScreen() ? () => { lineOpen.value = true; } : null;
    if (ctrl && event.code === 'KeyF') {
      // Prose is wholly in the page, so the browser's own search works there.
      if (event.shiftKey) return () => focusSearch(false);
      return codeOnScreen() ? () => focusSearch(true) : null;
    }
    if (ctrl && event.code === 'KeyP') return focusFilter;
    if (ctrl && event.code === 'KeyO') return openFolders;
    if (ctrl && event.code === 'KeyB') return toggleFiles;
    return event.key === ',' && !typing && !ctrl ? openSettings : null;
  })();
  if (!act) return;
  event.preventDefault();
  act();
});

const dark = matchMedia('(prefers-color-scheme: dark)');
const systemDark = signal(dark.matches);
dark.addEventListener('change', () => { systemDark.value = dark.matches; });

await load();
effect(() => { systemDark.value; applyPrefs(prefs.value); });
effect(() => { document.documentElement.lang = language.value = pickLanguage(prefs.value.language, navigator.languages); });
render(html`<${App} />`, document.body);
start();
startEvents();
addEventListener('popstate', (event) => { place.value = event.state ?? {}; });
place.value = firstPlace(location.search, history.state, folders.value);
history.replaceState(place.value, '', '/');

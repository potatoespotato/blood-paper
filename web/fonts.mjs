import { html, signal } from './preact.mjs';
import { api } from './api.mjs';
import { openPicker } from './picker.mjs';
import { changePrefs, prefs } from './state.mjs';
import { FONT_VARS, fontStack } from './theme.mjs';

/** Settings where only fixed-width fonts are listed; kept while the page is open. */
const fixedOnly = signal(new Set(['fontMono']));
/** The font family the open dialog shows its sample in. */
const tried = signal('');

const unique = (names) => [...new Set(names.filter(Boolean))];

/** One font setting: the main font, then the fonts used for characters it lacks. Every choice is made in a dialog on top. */
export function FontField({ name, label, sample }) {
  const main = prefs.value[name];
  const extra = prefs.value.fontFallbacks[name] ?? [];
  const setExtra = (list) => changePrefs({ fontFallbacks: { ...prefs.value.fontFallbacks, [name]: list } });
  const open = (title, value, pick) => openFonts({ name, title, value, sample, pick });
  const remove = (font, act) => html`<button type="button" class="btn" title=${`Убрать ${font}`} aria-label=${`Убрать ${font}`} onClick=${act}>×</button>`;
  return html`
    <div>
      <div class="line">
        <span>${label}</span>
        <div class="chips">
          <span class="joined">
            <button type="button" class="btn" onClick=${() => open(label, main, (font) => changePrefs({ [name]: font }))}>${main || 'из темы'}</button>
            ${main && remove(main, () => changePrefs({ [name]: '' }))}
          </span>
          ${extra.map((font, i) => html`
            → <span class="joined">
              <button type="button" class="btn" onClick=${() => open(`${label}: fallback`, font, (next) => setExtra(unique(extra.map((f, k) => (k === i ? next : f)))))}>${font}</button>
              ${remove(font, () => setExtra(extra.filter((_, k) => k !== i)))}
            </span>`)}
          <button type="button" class="btn" onClick=${() => open(`${label}: fallback`, '', (font) => setExtra(unique([...extra, font])))}>+ fallback</button>
        </div>
      </div>
      <div class="font-sample" style=${{ fontFamily: `var(${FONT_VARS[name]})` }}>${sample}</div>
    </div>`;
}

const Sample = ({ text }) => html`<div class="font-sample" style=${{ fontFamily: tried.value }}>${text}</div>`;

function openFonts({ name, title, value, sample, pick }) {
  const choice = (label, fixed, again) => {
    const press = () => {
      const next = new Set(fixedOnly.value);
      if (fixed) next.add(name); else next.delete(name);
      fixedOnly.value = next;
      again();
    };
    return html`<button type="button" class="btn" aria-pressed=${String(fixed === fixedOnly.value.has(name))} onClick=${press}>${label}</button>`;
  };
  openPicker({
    title, value, pick, free: true, placeholder: 'Имя шрифта',
    bar: (again) => [choice('все', false, again), choice('mono', true, again)],
    foot: () => html`<${Sample} text=${sample} />`,
    onMark: (font) => { tried.value = fontStack(name, font); },
    load: async (q) => {
      const { html: rows, found, total } = await api('/api/fonts', { q, ...(fixedOnly.value.has(name) && { fixed: 1 }) });
      return { html: rows, note: total ? `${found} из ${total}` : 'Список шрифтов недоступен (нужен fc-list). Введите имя и нажмите Enter.' };
    },
  });
}

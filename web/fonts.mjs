import { html, signal } from './preact.mjs';
import { t } from './i18n.mjs';
import { api } from './api.mjs';
import { openPicker } from './picker.mjs';
import { changePrefs, prefs } from './state.mjs';
import { FONT_SIZES, FONT_VARS, fontStack } from './theme.mjs';

/** Settings where only fixed-width fonts are listed; kept while the page is open. */
const fixedOnly = signal(new Set(['fontMono']));
/** The font family the open dialog shows its sample in. */
const tried = signal('');

const unique = (names) => [...new Set(names.filter(Boolean))];

/** A font size in pixels: a number to type, with a button on each side to change it by one. */
function Size({ name, label }) {
  const { key, min, max } = FONT_SIZES[name];
  const now = prefs.value[key];
  const set = (size) => changePrefs({ [key]: Math.max(min, Math.min(max, Math.round(size))) });
  const typed = (event) => {
    if (event.target.value) set(Number(event.target.value));
    // The field may hold what was not accepted.
    event.target.value = prefs.value[key];
  };
  return html`
    <span class="joined size">
      <button type="button" class="btn" title=${t('Smaller')} aria-label=${t('{label}: smaller', { label })} disabled=${now <= min} onClick=${() => set(now - 1)}>−</button>
      <input type="number" class="input" min=${min} max=${max} step="1" value=${now} aria-label=${t('{label}: size in pixels', { label })} onChange=${typed}
        onKeyDown=${(event) => {
          // Enter would otherwise submit the form and close the settings.
          if (event.key === 'Enter') { event.preventDefault(); typed(event); }
        }} />
      <button type="button" class="btn" title=${t('Larger')} aria-label=${t('{label}: larger', { label })} disabled=${now >= max} onClick=${() => set(now + 1)}>+</button>
    </span>`;
}

/** One font setting: the main font, its size, then the fonts used for characters it lacks. Every choice is made in a dialog on top. */
export function FontField({ name, label, sample }) {
  const main = prefs.value[name];
  const extra = prefs.value.fontFallbacks[name] ?? [];
  const setExtra = (list) => changePrefs({ fontFallbacks: { ...prefs.value.fontFallbacks, [name]: list } });
  const open = (title, value, pick) => openFonts({ name, title, value, sample, pick });
  const remove = (font, act) => html`<button type="button" class="btn" title=${t('Remove {font}', { font })} aria-label=${t('Remove {font}', { font })} onClick=${act}>×</button>`;
  return html`
    <div class="line">
      <span>${label}</span>
      <div class="chips">
        <span class="joined">
          <button type="button" class="btn" onClick=${() => open(label, main, (font) => changePrefs({ [name]: font }))}>${main || t('from the theme')}</button>
          ${main && remove(main, () => changePrefs({ [name]: '' }))}
        </span>
        ${extra.map((font, i) => html`
          → <span class="joined">
            <button type="button" class="btn" onClick=${() => open(`${label}: fallback`, font, (next) => setExtra(unique(extra.map((f, k) => (k === i ? next : f)))))}>${font}</button>
            ${remove(font, () => setExtra(extra.filter((_, k) => k !== i)))}
          </span>`)}
        <button type="button" class="btn" onClick=${() => open(`${label}: fallback`, '', (font) => setExtra(unique([...extra, font])))}>+ fallback</button>
      </div>
      <${Size} name=${name} label=${label} />
      <div class="font-sample" style=${{ fontFamily: `var(${FONT_VARS[name]})`, fontSize: `var(${FONT_SIZES[name].css})` }}>${sample}</div>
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
    title, value, pick, free: true, placeholder: t('Font name'),
    bar: (again) => [choice(t('all'), false, again), choice('mono', true, again)],
    foot: () => html`<${Sample} text=${sample} />`,
    onMark: (font) => { tried.value = fontStack(name, font); },
    load: async (q) => {
      const { html: rows, found, total } = await api('/api/fonts', { q, ...(fixedOnly.value.has(name) && { fixed: 1 }) });
      return { html: rows, note: total ? t('{found} of {total}', { found, total }) : t('The list of fonts is not available (it needs fc-list). Type a name and press Enter.') };
    },
  });
}

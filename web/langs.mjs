import { html } from './preact.mjs';
import { t } from './i18n.mjs';
import { openPicker } from './picker.mjs';
import { changePrefs, langs, prefs, shown } from './state.mjs';

/** The rows for a query: every word must occur in the id, the title or the file patterns. */
export function findLangs(langs, query, auto) {
  const all = [
    { name: 'auto', title: t('auto'), files: t('by the file name: {lang}', { lang: auto || t('no highlighting') }) },
    { name: 'text', title: t('no highlighting'), files: 'text' },
    ...langs.map(({ id, files }) => ({ name: id, title: id, files })),
  ];
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return all.filter((l) => words.every((w) => `${l.name} ${l.title} ${l.files}`.toLowerCase().includes(w)));
}

export const escaped = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Chooses the language for all files like the one on screen. */
export function chooseLang() {
  const { pattern, auto } = shown.value.info;
  openPicker({
    title: t('Language for {pattern}', { pattern }),
    placeholder: t('Language or extension'),
    value: prefs.value.languages[pattern] ?? 'auto',
    pick: (id) => {
      const { [pattern]: _, ...others } = prefs.value.languages;
      changePrefs({ languages: id === 'auto' ? others : { ...others, [pattern]: id } });
    },
    foot: () => html`<p class="hint pick-foot">${t('Applies to all {pattern} files in all projects.', { pattern })}</p>`,
    load: async (query) => {
      const rows = findLangs(langs.value, query, auto);
      return {
        html: rows.map(({ name, title, files }) => `<div class="pick" role="option" data-name="${escaped(name)}"><span>${escaped(title)}</span><span class="hint">${escaped(files)}</span></div>`).join(''),
        note: rows.length ? '' : t('There is no such language'),
      };
    },
  });
}

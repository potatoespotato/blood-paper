import { html } from './preact.mjs';
import { openPicker } from './picker.mjs';
import { changePrefs, langs, prefs, shown } from './state.mjs';

/** The rows for a query: every word must occur in the id, the title or the file patterns. */
export function findLangs(langs, query, auto) {
  const all = [
    { name: 'auto', title: 'авто', files: `по имени файла: ${auto || 'без подсветки'}` },
    { name: 'text', title: 'без подсветки', files: 'text' },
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
    title: `Язык для ${pattern}`,
    placeholder: 'Язык или расширение',
    value: prefs.value.languages[pattern] ?? 'auto',
    pick: (id) => {
      const { [pattern]: _, ...others } = prefs.value.languages;
      changePrefs({ languages: id === 'auto' ? others : { ...others, [pattern]: id } });
    },
    foot: () => html`<p class="hint pick-foot">${`Действует на все файлы ${pattern} во всех проектах.`}</p>`,
    load: async (query) => {
      const rows = findLangs(langs.value, query, auto);
      return {
        html: rows.map(({ name, title, files }) => `<div class="pick" role="option" data-name="${escaped(name)}"><span>${escaped(title)}</span><span class="hint">${escaped(files)}</span></div>`).join(''),
        note: rows.length ? '' : 'Нет такого языка',
      };
    },
  });
}

import { el, openPicker } from './picker.mjs';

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

/** Chooses the language for all files like `info`. `pick(id)` gets a language id, 'text' or 'auto'. */
export function chooseLang({ info, langs, chosen, pick }) {
  openPicker({
    title: `Язык для ${info.pattern}`,
    placeholder: 'Язык или расширение',
    value: chosen ?? 'auto',
    pick,
    foot: el('p', { className: 'hint pick-foot', textContent: `Действует на все файлы ${info.pattern} во всех проектах.` }),
    load: async (query) => {
      const rows = findLangs(langs, query, info.auto);
      const box = el('div', {}, ...rows.map(({ name, title, files }) => {
        const row = el('div', { className: 'pick' }, el('span', { textContent: title }), el('span', { className: 'hint', textContent: files }));
        row.dataset.name = name;
        row.setAttribute('role', 'option');
        return row;
      }));
      return { html: box.innerHTML, note: rows.length ? '' : 'Нет такого языка' };
    },
  });
}

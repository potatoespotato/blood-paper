import { fontStack } from './theme.mjs';
import { el, openPicker } from './picker.mjs';

/** Fields where only fixed-width fonts are listed; kept while the page is open. */
const fixedOnly = new Set(['fontMono']);

/** One font setting: the main font, then the fonts used for characters it lacks. Every choice is made in a dialog on top. */
export function fontField({ key, label, cssVar, sample, prefs, change, load }) {
  const main = () => prefs()[key];
  const extra = () => prefs().fontFallbacks[key] ?? [];
  const setExtra = (list) => { change({ fontFallbacks: { ...prefs().fontFallbacks, [key]: list } }); draw(); };
  const chain = el('div', { className: 'chips' });
  const preview = el('div', { className: 'font-sample', textContent: sample });
  preview.style.fontFamily = `var(${cssVar})`;

  const remove = (name, act) => {
    const button = el('button', { type: 'button', className: 'btn', textContent: '×', title: `Убрать ${name}`, onclick: act });
    button.setAttribute('aria-label', button.title);
    return button;
  };
  const open = (title, value, pick) => openFonts({ key, title, value, sample, load, pick });

  function draw() {
    const first = el('button', { type: 'button', className: 'btn', textContent: main() || 'из темы' });
    first.onclick = () => open(label, main(), (name) => { change({ [key]: name }); draw(); });
    const parts = [el('span', { className: 'joined' }, first, ...(main() ? [remove(main(), () => { change({ [key]: '' }); draw(); })] : []))];
    extra().forEach((name, i) => {
      const button = el('button', { type: 'button', className: 'btn', textContent: name });
      button.onclick = () => open(`${label}: fallback`, name, (next) => setExtra(unique(extra().map((f, k) => (k === i ? next : f)))));
      parts.push('→', el('span', { className: 'joined' }, button, remove(name, () => setExtra(extra().filter((_, k) => k !== i)))));
    });
    const add = el('button', { type: 'button', className: 'btn', textContent: '+ fallback' });
    add.onclick = () => open(`${label}: fallback`, '', (name) => setExtra(unique([...extra(), name])));
    chain.replaceChildren(...parts, add);
  }
  draw();
  return el('div', {}, el('div', { className: 'line' }, el('span', { textContent: label }), chain), preview);
}

const unique = (names) => [...new Set(names.filter(Boolean))];

function openFonts({ key, title, value, sample, load, pick }) {
  const preview = el('div', { className: 'font-sample', textContent: sample });
  const buttons = [['все', false], ['mono', true]].map(([textContent, fixed]) => el('button', {
    type: 'button', className: 'btn', textContent,
    onclick: () => { if (fixed) fixedOnly.add(key); else fixedOnly.delete(key); press(); again(); },
  }));
  const press = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(Boolean(i) === fixedOnly.has(key))));
  press();
  const again = openPicker({
    title, value, pick, bar: buttons, foot: preview, free: true, placeholder: 'Имя шрифта',
    onMark: (name) => { preview.style.fontFamily = fontStack(key, name); },
    load: async (query) => {
      const { html, found, total } = await load(query, fixedOnly.has(key));
      return { html, note: total ? `${found} из ${total}` : 'Список шрифтов недоступен (нужен fc-list). Введите имя и нажмите Enter.' };
    },
  });
}

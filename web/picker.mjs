import { html, useEffect, useLayoutEffect, useRef, useSignal } from './preact.mjs';
import { t } from './i18n.mjs';
import { picker } from './state.mjs';

const TYPING_MS = 80;

/** A dialog on top of whatever is open. `children` get no say in closing it; `onClose` hears that it is gone. */
export function Dialog({ title, className = '', onClose, outside = false, children }) {
  const box = useRef();
  useLayoutEffect(() => { box.current.showModal(); }, []);
  return html`
    <dialog class=${`settings ${className}`} ref=${box} onClose=${onClose} onClick=${(event) => { if (outside && event.target === box.current) box.current.close(); }}>
      <header class="dialog-head">
        <h2>${title}</h2>
        <button class="btn" type="button" title=${t('Close (Esc)')} aria-label=${t('Close')} onClick=${() => box.current.close()}>×</button>
      </header>
      ${children}
    </dialog>`;
}

let count = 0;

/**
 * Searches a list in a dialog of a fixed size. Nothing changes until `pick(name)`.
 * `load(query)` resolves to { html, note }, one element with `data-name` per choice. `bar(again)` goes above the list,
 * `foot()` below it, and `onMark(name)` hears which row is marked. With `free` a name that is not listed may be typed.
 */
export const openPicker = (options) => { picker.value = { ...options, key: ++count }; };

export function Picker({ title, placeholder, value, load, pick, bar, foot, onMark, free = false }) {
  const input = useRef();
  const list = useRef();
  const note = useSignal('');
  const own = useRef({ asked: 0 }).current;
  const active = () => list.current.querySelector('.on');
  // The rows come as HTML, so the mark is set on them directly.
  const mark = (row) => {
    active()?.classList.remove('on');
    row?.classList.add('on');
    row?.scrollIntoView?.({ block: 'nearest' });
    onMark?.(row?.dataset.name ?? value);
  };
  const choose = (name) => { list.current.closest('dialog').close(); if (name) pick(name); };
  const search = async () => {
    clearTimeout(own.timer);
    const mine = ++own.asked;
    const query = input.current.value.trim();
    try {
      const found = await load(query);
      if (mine !== own.asked) return;
      list.current.innerHTML = found.html;
      list.current.scrollTop = 0;
      note.value = found.note;
      mark(query ? list.current.firstElementChild : [...list.current.children].find((row) => row.dataset.name === value));
    } catch (error) {
      if (mine !== own.asked) return;
      list.current.replaceChildren();
      note.value = t('The search failed: {error}', { error: error.message });
    }
  };
  const again = () => { search(); input.current.focus(); };
  useEffect(() => { again(); return () => { clearTimeout(own.timer); own.asked++; }; }, []);

  const keys = (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = event.key === 'ArrowDown' ? active()?.nextElementSibling : active()?.previousElementSibling;
      mark(next ?? active() ?? list.current.firstElementChild);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const typed = input.current.value.trim();
      // Rows may still belong to the previous query, so an exact name wins over the marked row.
      const row = [...list.current.children].find((r) => r.dataset.name.toLowerCase() === typed.toLowerCase()) ?? active();
      if (row || free) choose(row?.dataset.name ?? typed);
    }
  };
  return html`
    <${Dialog} title=${title} className="pick-dialog" outside onClose=${() => { picker.value = null; }}>
      <input class="input" type="search" placeholder=${placeholder} autocomplete="off" spellcheck=${false} ref=${input}
        onInput=${() => { clearTimeout(own.timer); own.timer = setTimeout(search, TYPING_MS); }} onKeyDown=${keys} />
      <div class="pick-bar">${bar?.(again)}<span class="hint">${note.value}</span></div>
      <div class="pick-list" role="listbox" ref=${list} onClick=${(event) => { const row = event.target.closest('[data-name]'); if (row) choose(row.dataset.name); }}></div>
      ${foot?.() ?? html`<span></span>`}
    <//>`;
}

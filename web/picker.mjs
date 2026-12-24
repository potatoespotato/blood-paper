const TYPING_MS = 80;

export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/**
 * Searches a list in a dialog of a fixed size, on top of whatever is open. Nothing changes until `pick(name)`.
 * `load(query)` resolves to { html, note }, one element with `data-name` per choice. `bar` goes above the list,
 * `foot` below it, and `onMark(name)` hears which row is marked. With `free` a name that is not listed may be typed.
 * Returns a function that searches again.
 */
export function openPicker({ title, placeholder, value, load, pick, bar = [], foot = '', onMark, free = false }) {
  const input = el('input', { className: 'input', type: 'search', placeholder, autocomplete: 'off', spellcheck: false });
  const hint = el('span', { className: 'hint' });
  const list = el('div', { className: 'pick-list' });
  list.setAttribute('role', 'listbox');
  const shut = el('button', { type: 'button', className: 'btn', textContent: '×', title: 'Закрыть (Esc)' });
  shut.setAttribute('aria-label', 'Закрыть');
  const dialog = el('dialog', { className: 'settings pick-dialog' },
    el('header', { className: 'dialog-head' }, el('h2', { textContent: title }), shut),
    input, el('div', { className: 'pick-bar' }, ...bar, hint), list, foot);
  let asked = 0;
  let timer;

  const active = () => list.querySelector('.on');
  const mark = (row) => {
    active()?.classList.remove('on');
    row?.classList.add('on');
    row?.scrollIntoView?.({ block: 'nearest' });
    onMark?.(row?.dataset.name ?? value);
  };
  const choose = (name) => { dialog.close(); if (name) pick(name); };
  const search = async () => {
    clearTimeout(timer);
    const mine = ++asked;
    const query = input.value.trim();
    try {
      const { html, note } = await load(query);
      if (mine !== asked) return;
      list.innerHTML = html;
      list.scrollTop = 0;
      hint.textContent = note;
      mark(query ? list.firstElementChild : [...list.children].find((row) => row.dataset.name === value));
    } catch (error) {
      if (mine !== asked) return;
      list.replaceChildren();
      hint.textContent = `Поиск не ответил: ${error.message}`;
    }
  };

  input.oninput = () => { clearTimeout(timer); timer = setTimeout(search, TYPING_MS); };
  input.onkeydown = (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = event.key === 'ArrowDown' ? active()?.nextElementSibling : active()?.previousElementSibling;
      mark(next ?? active() ?? list.firstElementChild);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const typed = input.value.trim();
      // Rows may still belong to the previous query, so an exact name wins over the marked row.
      const row = [...list.children].find((r) => r.dataset.name.toLowerCase() === typed.toLowerCase()) ?? active();
      if (row || free) choose(row?.dataset.name ?? typed);
    }
  };
  list.onclick = (event) => { const row = event.target.closest('[data-name]'); if (row) choose(row.dataset.name); };
  shut.onclick = () => dialog.close();
  dialog.onclick = (event) => { if (event.target === dialog) dialog.close(); };
  dialog.onclose = () => { clearTimeout(timer); asked++; dialog.remove(); };
  document.body.append(dialog);
  dialog.showModal();
  input.focus();
  search();
  return () => { search(); input.focus(); };
}

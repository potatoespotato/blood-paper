/** Chooses the folder to view: one seen before, or any other by walking through folders or typing a path. */
import { html, useEffect, useRef, useSignal } from './preact.mjs';
import { t } from './i18n.mjs';
import { api } from './api.mjs';
import { Dialog } from './picker.mjs';
import { folders, foldersOpen, go, loadFolders, placeIn, root } from './state.mjs';

const TYPING_MS = 80;

/** What was typed: the folder to look in, as far as the last slash, and the start of a name in it. */
export function split(text) {
  const cut = text.lastIndexOf('/') + 1;
  return { dir: text.slice(0, cut), name: text.slice(cut) };
}

/** Names that hold what was typed, those that begin with it first. Hidden ones only show up once a dot is typed. */
export function wanted(names, name) {
  const key = name.toLowerCase();
  const all = names.filter((n) => (name.startsWith('.') || !n.startsWith('.')) && n.toLowerCase().includes(key));
  const leads = (n) => n.toLowerCase().startsWith(key);
  return [...all.filter(leads), ...all.filter((n) => !leads(n))];
}

const nameOf = (path) => path.split('/').pop() || path;
const under = (path) => (path.endsWith('/') ? path : `${path}/`);

export function Folders() {
  const input = useRef();
  const list = useRef();
  const own = useRef({ asked: 0 }).current;
  const text = useSignal('');
  /** The folder whose folders are listed. */
  const at = useSignal({ path: '', up: '', dirs: [] });
  const wrong = useSignal('');
  /** The marked row, -1 for the folder itself. */
  const marked = useSignal(-1);

  const { dir, name } = split(text.value);
  const recent = dir ? [] : folders.value.filter((f) => f.root.toLowerCase().includes(name.toLowerCase()));
  const rows = [
    ...recent.map((f) => ({ path: f.root, open: true })),
    ...(at.value.up && !name ? [{ path: at.value.up, label: '..' }] : []),
    ...wanted(at.value.dirs, name).map((n) => ({ path: under(at.value.path) + n })),
  ];

  const look = async (path) => {
    const mine = ++own.asked;
    try {
      const found = await api('/api/dirs', { p: path });
      if (mine !== own.asked) return;
      at.value = found;
      wrong.value = '';
    } catch (error) {
      if (mine !== own.asked) return;
      at.value = { path: '', up: '', dirs: [] };
      wrong.value = t('There is no such folder');
    }
  };
  useEffect(() => {
    input.current.focus();
    loadFolders();
    look(root.value);
    return () => { clearTimeout(own.timer); own.asked++; };
  }, []);
  useEffect(() => { list.current.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }, [marked.value]);

  const open = (path) => {
    if (!path) return;
    list.current.closest('dialog').close();
    go(placeIn(path, folders.value));
  };
  const enter = (path) => {
    text.value = under(path);
    marked.value = -1;
    look(path);
    input.current.focus();
  };
  const choose = (row) => (row.open ? open(row.path) : enter(row.path));
  const typed = (event) => {
    const before = split(text.value).dir;
    text.value = event.target.value;
    const next = split(text.value);
    marked.value = next.name ? 0 : -1;
    clearTimeout(own.timer);
    if (next.dir !== before) own.timer = setTimeout(() => { own.timer = null; look(next.dir || root.value); }, TYPING_MS);
    else own.timer = null;
  };
  const keys = async (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      marked.value = Math.max(-1, Math.min(rows.length - 1, marked.value + (event.key === 'ArrowDown' ? 1 : -1)));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const { dir, name } = split(text.value);
      if (!own.timer) {
        if (rows[marked.value]) choose(rows[marked.value]); else if (!name) open(at.value.path);
        return;
      }
      // The list is still of the folder typed before.
      clearTimeout(own.timer);
      own.timer = null;
      await look(dir || root.value);
      const [found] = name ? wanted(at.value.dirs, name) : [];
      if (found) enter(under(at.value.path) + found); else if (!name) open(at.value.path);
    }
  };
  const line = (row, i) => html`
    <div class=${i === marked.value ? 'pick on' : 'pick'} role="option" key=${`${row.open ? 'r' : 'd'}${row.path}`} title=${row.path} onClick=${() => choose(row)}>
      <span>${row.label ?? nameOf(row.path)}</span><span class="hint">${row.open ? row.path : ''}</span>
    </div>`;
  return html`
    <${Dialog} title=${t('Folder')} className="pick-dialog folder-dialog" outside onClose=${() => { foldersOpen.value = false; }}>
      <input class="input" type="search" placeholder=${t('Name or path: ~/code/')} aria-label=${t('Folder')} autocomplete="off" spellcheck=${false} ref=${input}
        value=${text.value} onInput=${typed} onKeyDown=${keys} />
      <div class="pick-bar">
        <span class="hint" title=${at.value.path}>${wrong.value || at.value.path}</span>
        <button type="button" class="btn" disabled=${!at.value.path} onClick=${() => open(at.value.path)}>${t('Open {name}', { name: at.value.path && nameOf(at.value.path) })}</button>
      </div>
      <div class="pick-list" role="listbox" ref=${list}>
        ${recent.length > 0 && html`<div class="pick-title">${t('recent')}</div>`}
        ${rows.slice(0, recent.length).map(line)}
        ${rows.length > recent.length && html`<div class="pick-title">${t('in {path}', { path: at.value.path })}</div>`}
        ${rows.slice(recent.length).map((row, i) => line(row, i + recent.length))}
      </div>
      <p class="hint pick-foot">${t('Enter goes into a folder. Enter with no row chosen opens it.')}</p>
    <//>`;
}

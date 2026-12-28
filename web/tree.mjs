/** The files of the project, as a tree or as a list of names that match. */
import { html, computed, effect, signal, untracked, useEffect, useRef } from './preact.mjs';
import { t } from './i18n.mjs';
import { files, filesOpen, foldersOpen, follow, linkTo, root, shown } from './state.mjs';

const MAX_FOUND = 200;

const filter = signal('');
/** The folders that are open, by path. */
const opened = signal(new Set());
let input;

effect(() => {
  root.value;
  opened.value = new Set();
  filter.value = '';
});

/** Folders by name, then files, from paths in order. */
export function treeOf(paths) {
  const top = { dirs: new Map(), files: [] };
  for (const path of paths) {
    const names = path.split('/');
    const file = names.pop();
    let at = top;
    for (const name of names) {
      if (!at.dirs.has(name)) at.dirs.set(name, { dirs: new Map(), files: [] });
      at = at.dirs.get(name);
    }
    at.files.push([file, path]);
  }
  return top;
}

/** The folders above a file, the outermost first: `a/b/c.md` gives `a` and `a/b`. */
export function foldersOf(path) {
  const names = path.split('/').slice(0, -1);
  return names.map((_, i) => names.slice(0, i + 1).join('/'));
}

const tree = computed(() => treeOf(files.value));
const dirsOf = (node) => (node.sorted ??= [...node.dirs].sort(([a], [b]) => a.localeCompare(b)));

const setOpen = (path, open) => {
  if (opened.value.has(path) === open) return;
  const next = new Set(opened.value);
  if (open) next.add(path); else next.delete(path);
  opened.value = next;
};

const FileLink = ({ label, path }) => html`
  <a class=${path === shown.value.path ? 'on' : ''} title=${path} href=${linkTo({ p: path })} onClick=${(event) => follow(event, { p: path })}>${label}</a>`;

/** The rows of a folder exist only while it is open. */
function Folder({ name, path, node }) {
  const open = opened.value.has(path);
  return html`
    <details open=${open} onToggle=${(event) => setOpen(path, event.currentTarget.open)}>
      <summary>${name}</summary>
      ${open && html`<div><${Branch} node=${node} path=${`${path}/`} /></div>`}
    </details>`;
}

const Branch = ({ node, path }) => html`
  ${dirsOf(node).map(([name, child]) => html`<${Folder} key=${`${name}/`} name=${name} path=${path + name} node=${child} />`)}
  ${node.files.map(([name, file]) => html`<${FileLink} key=${file} label=${name} path=${file} />`)}`;

export function focusFilter() {
  filesOpen.value = true;
  // The panel may only now become visible.
  setTimeout(() => { input.focus(); input.select(); });
}

export function Files() {
  const box = useRef();
  const wanted = filter.value.trim().toLowerCase();
  const { path } = shown.value;
  const reveal = () => box.current.querySelector('a.on')?.scrollIntoView({ block: 'nearest' });
  useEffect(() => {
    if (!path) return;
    const missing = foldersOf(path).filter((dir) => !untracked(() => opened.value).has(dir));
    if (missing.length) opened.value = new Set([...opened.value, ...missing]);
    // The rows of a folder opened just now appear a moment later.
    setTimeout(reveal);
  }, [path, tree.value, wanted]);
  const found = wanted ? files.value.filter((f) => f.toLowerCase().includes(wanted)).slice(0, MAX_FOUND) : [];
  return html`
    <nav class="side" hidden=${!filesOpen.value}>
      <button class="btn folder" title=${`${root.value}\n${t('Another folder (Ctrl+O)')}`} onClick=${() => { foldersOpen.value = true; }}>${root.value.split('/').pop() || root.value || t('folder…')}</button>
      <input class="input" type="search" placeholder=${t('File name (Ctrl+P)')} autocomplete="off" spellcheck=${false}
        ref=${(el) => { if (el) input = el; }} value=${filter.value} onInput=${(event) => { filter.value = event.target.value; }}
        onKeyDown=${(event) => { if (event.key === 'Enter') box.current.querySelector('a')?.click(); }} />
      <div class="tree" ref=${box}>
        ${wanted ? found.map((f) => html`<${FileLink} key=${f} label=${f} path=${f} />`) : html`<${Branch} node=${tree.value} path="" />`}
      </div>
    </nav>`;
}

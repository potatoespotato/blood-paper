/** What a rendered page needs after its HTML is in place: links, anchors and sizes. */
import { showDiagrams } from './diagram.mjs';
import { t } from './i18n.mjs';
import { addHandles } from './resize.mjs';
import { changePrefs, linkTo, prefs, rawUrl, root } from './state.mjs';

const setWidth = (node, width) => {
  node.classList.toggle('sized', width > 0);
  node.style.setProperty('--w', `${width}px`);
};

/** Why the server could not read a diagram, see `push_diagram` in markdown.blood. */
export function whyNot({ why, what }) {
  switch (why) {
    case 'line': return t('line {what} is not understood', { what });
    case 'type': return t('the type “{what}” is not drawn yet', { what });
    case 'empty': return t('the diagram is empty');
    default: return t('the diagram is too tangled');
  }
}

/** What `addHandles` needs to remember the size of `name` in a file. */
function sizeStore(path, name) {
  const file = `${root.value === '/' ? '' : root.value}/${path}`;
  return {
    stored: prefs.value.sizes[file]?.[name],
    save: (size) => {
      const { [name]: _, ...others } = prefs.value.sizes[file] ?? {};
      const { [file]: __, ...files } = prefs.value.sizes;
      const next = size ? { ...others, [name]: size } : others;
      changePrefs({ sizes: Object.keys(next).length ? { ...files, [file]: next } : files });
    },
  };
}

function wrapImage(img) {
  const wrap = document.createElement('span');
  wrap.className = 'image-box';
  img.replaceWith(wrap);
  wrap.append(img);
  return wrap;
}

/** A picture file on its own. */
export function pictureBox({ path, rev }) {
  const box = document.createElement('div');
  box.className = 'picture';
  const img = Object.assign(new Image(), { src: `${rawUrl(path)}&v=${encodeURIComponent(rev)}`, alt: path });
  box.append(img);
  const wrap = wrapImage(img);
  img.addEventListener('load', () => addHandles(wrap, {
    ...sizeStore(path, 'image'),
    size: () => ({ width: wrap.offsetWidth }),
    apply: (width) => setWidth(wrap, width),
  }), { once: true });
  return box;
}

/** Adds one part of the rendered file `path` to `sheet`. `ids` holds the anchors used so far. */
export function makePart(sheet, html, path, ids) {
  const box = document.createElement('div');
  box.className = 'part';
  box.innerHTML = html;
  localize(box, path);
  nameHeadings(box, ids);
  sheet.append(box);
  return box;
}

/** Diagrams measure themselves, so this waits until the part is on screen. */
export function enliven(box, sheet, path) {
  for (const note of box.querySelectorAll('.diagram-note[data-why]')) note.textContent = whyNot(note.dataset);
  showDiagrams(box);
  const all = [...sheet.querySelectorAll('.diagram')];
  for (const host of box.querySelectorAll('.diagram')) {
    const { board } = host;
    if (!board) continue;
    // A file that is one diagram has the page itself for a frame.
    const frame = sheet.classList.contains('drawing') ? sheet : host;
    addHandles(host, {
      ...sizeStore(path, `diagram:${all.indexOf(host)}`),
      size: () => ({ width: frame.offsetWidth, height: board.el.offsetHeight }),
      apply: (width, height) => {
        setWidth(frame, width);
        board.height = height;
        board.fit();
      },
    });
  }
  for (const img of box.querySelectorAll('img')) {
    const wrap = wrapImage(img);
    const add = () => {
      // Badges and icons stay as they are.
      if (img.naturalWidth < 80) return;
      addHandles(wrap, {
        ...sizeStore(path, `img:${img.dataset.name ?? img.getAttribute('src')}`),
        size: () => ({ width: wrap.offsetWidth }),
        column: () => wrap.parentElement.clientWidth,
        apply: (width) => setWidth(wrap, width),
      });
    };
    if (img.complete) add(); else img.addEventListener('load', add, { once: true });
  }
}

/** Where a relative link in the file `path` leads. */
export function resolveLink(path, href) {
  const url = new URL(href, `http://x/${path.split('/').map(encodeURIComponent).join('/')}`);
  return { path: decodeURIComponent(url.pathname.slice(1)), anchor: decodeURIComponent(url.hash.slice(1)) };
}

/** Points relative links and images at files of this folder. The view follows links with `data-path`. */
function localize(box, path) {
  for (const img of box.querySelectorAll('img[src]')) {
    const src = img.getAttribute('src');
    if (/^[a-z]+:/i.test(src)) continue;
    const to = resolveLink(path, src).path;
    img.src = rawUrl(to);
    // Sizes are saved under this name.
    img.dataset.name = `/raw?${new URLSearchParams({ p: to })}`;
  }
  for (const a of box.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href');
    if (/^[a-z]+:/i.test(href)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; continue; }
    const to = resolveLink(path, href);
    a.href = linkTo({ p: to.path });
    a.dataset.path = to.path;
    a.dataset.anchor = to.anchor;
  }
}

/** Gives headings the anchors GitHub would, in any alphabet. */
function nameHeadings(box, ids) {
  for (const h of box.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
    const base = h.textContent.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
    let id = base;
    for (let n = 1; ids.has(id); n++) id = `${base}-${n}`;
    ids.add(id);
    h.id = id;
  }
}

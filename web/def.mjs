/** Goes to where a name is declared: at once when there is one such place, or through a list of them. */
import { t } from './i18n.mjs';
import { escaped } from './langs.mjs';
import { openPicker } from './picker.mjs';
import { ask, go, shown } from './state.mjs';

const NAME = /^[\p{L}_$][\p{L}\p{N}_$]*$/u;
const PART = /[\p{L}\p{N}_$]/u;

export const isName = (text) => NAME.test(text);

/** The name around character `at` of a line, '' when there is none. */
export function nameAt(text, at) {
  let from = at;
  let to = at;
  while (from > 0 && PART.test(text[from - 1])) from--;
  while (to < text.length && PART.test(text[to])) to++;
  const name = text.slice(from, to);
  return isName(name) ? name : '';
}

const keyOf = ({ path, line }) => `${path}:${line + 1}`;

/** The places whose path or number has every word of the query. */
export function findPlaces(places, query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return places.filter((place) => words.every((word) => keyOf(place).toLowerCase().includes(word)));
}

/** A place as a row of the list. `html` comes from the server and is safe already. */
export function placeRow(place) {
  const cut = place.path.lastIndexOf('/') + 1;
  return `<div class="pick place" role="option" title="${escaped(place.path)}" data-name="${escaped(keyOf(place))}"><span>${escaped(place.path.slice(cut))}:${place.line + 1}</span><code>${place.html}</code><span class="hint">${escaped(place.path.slice(0, cut))}</span></div>`;
}

let asked = 0;

/**
 * Looks for `name`, seen on line `line` of the file on screen. `land(line)` goes to a line of this file, from 0;
 * `say(text)` tells what came of it. `current()` is false when the user has gone somewhere else meanwhile.
 */
export async function define(name, line, { land, say, current }) {
  const mine = ++asked;
  const { path, info: { source } } = shown.value;
  const { places, partial } = await ask('/api/def', { name, p: path, ...(source && { source: 1 }) });
  if (mine !== asked || !current()) return;
  const isHere = (place) => place.path === path && place.line === line;
  const open = (place) => {
    if (place.path === path) land(place.line);
    else go({ p: place.path, l: place.line });
  };
  if (!places.length) say(t('No declaration of {name} found', { name }), partial && t('not all files were read'));
  else if (places.length > 1) choose(name, places, partial, places.find((place) => !isHere(place)), open);
  else if (isHere(places[0])) say(t('{name} is declared here', { name }));
  else open(places[0]);
}

function choose(name, places, partial, first, open) {
  openPicker({
    title: t('Declarations of {name}', { name }),
    placeholder: t('Part of the path'),
    value: keyOf(first),
    pick: (key) => open(places.find((place) => keyOf(place) === key)),
    load: async (query) => {
      const rows = findPlaces(places, query);
      return { html: rows.map(placeRow).join(''), note: partial ? t('only a part is shown') : t('places: {count}', { count: rows.length }) };
    },
  });
}

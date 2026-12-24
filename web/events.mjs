/** The server says when the file on screen or paper itself has changed. */
import { remember, root, savePrefs, shown } from './state.mjs';

const RECONNECT_MS = 500;

let events = null;
let eventsFor;
let timer;
let build;
let changed = () => {};

/** Follows the file on screen; `act` runs when it is no longer the one shown. */
export function listen(act = changed) {
  changed = act;
  // A browser allows six connections to one server, so only visible pages hold one.
  const path = document.hidden ? null : shown.value.path ?? '';
  const url = `/api/events?${new URLSearchParams({ root: root.value, p: path })}`;
  if (events && eventsFor === url && path !== null) return;
  clearTimeout(timer);
  events?.close();
  events = null;
  if (path === null) return;
  const source = new EventSource(url);
  events = source;
  eventsFor = url;
  source.onmessage = (event) => {
    if (source !== events) return;
    const now = JSON.parse(event.data);
    if (build && now.build !== build) { restart(); return; }
    build = now.build;
    const { path: open, info } = shown.value;
    if (path && path === open && now.rev && now.rev !== info.rev) changed();
  };
  source.onerror = () => {
    if (source !== events) return;
    source.close();
    events = null;
    timer = setTimeout(() => listen(), RECONNECT_MS);
  };
}

/** Loads the page of the new build and returns to the same place. */
async function restart() {
  await savePrefs();
  remember();
  location.reload();
}

export const start = () => document.addEventListener('visibilitychange', () => listen());

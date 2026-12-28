/** Asks for the number of a line and goes there. */
import { html, useLayoutEffect, useRef } from './preact.mjs';
import { t } from './i18n.mjs';
import { Dialog } from './picker.mjs';
import { lineOpen, shown } from './state.mjs';

/** The line that was typed, from 1; 0 when it is not one. */
export const lineIn = (text) => (/^\s*\d+\s*$/.test(text) ? Number(text) : 0);

export function GoToLine({ go }) {
  const input = useRef();
  // At once: the dialog has put the cursor on its close button, and a digit typed there would be lost.
  useLayoutEffect(() => { input.current.focus(); }, []);
  const submit = (event) => {
    event.preventDefault();
    const line = lineIn(input.current.value);
    if (!line) return;
    input.current.closest('dialog').close();
    go(line);
  };
  return html`
    <${Dialog} title=${t('Line')} className="line-dialog" outside onClose=${() => { lineOpen.value = false; }}>
      <form onSubmit=${submit}>
        <input class="input" inputmode="numeric" autocomplete="off" aria-label=${t('Line number')} placeholder=${`1–${shown.value.info?.lines ?? 1}`} ref=${input} />
      </form>
    <//>`;
}

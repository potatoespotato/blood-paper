/** Highlighting rules: their list in the settings and the editor that makes one out of blocks. */
import { html, useEffect, useSignal } from './preact.mjs';
import { post } from './api.mjs';
import { Dialog } from './picker.mjs';
import { changePrefs, langs, prefs, root, ruleOpen, shown } from './state.mjs';
import { TONES, rulesCss, toneCss } from './theme.mjs';
import { copiedText } from './vlist.mjs';

const TYPING_MS = 200;
/** Where the server numbers the classes of a rule that is being tried: `TRIED` in highlights.blood. */
const TRIED = 100;

/** The kinds of blocks the server knows, see `block_pattern` in highlights.blood. */
export const KINDS = {
  text: 'точный текст', words: 'одно из слов', number: 'число', date: 'дата', time: 'время', ip: 'IP-адрес', uuid: 'UUID',
  path: 'путь или URL', word: 'слово', quoted: 'в кавычках', brackets: 'в скобках [ ]', any: 'любой текст', regex: 'свой regex',
};
/** Kinds whose `text` is part of the rule; for the others it is only what stood in the sample. */
const WRITTEN = ['text', 'words', 'regex'];
const TONE_NAMES = { bad: 'красный', warn: 'жёлтый', ok: 'зелёный', 'accent-1': 'акцент 1', 'accent-2': 'акцент 2', 'accent-3': 'акцент 3', text: 'текст', 'text-mid': 'приглушённый', 'text-dim': 'бледный' };

const hasLook = (look) => Boolean(look && (look.color || look.bg || look.bold));

/** Whether anything would change on screen. */
export const isVisible = (rule) => hasLook(rule.line) || rule.blocks.some(hasLook);

/** The list with the entry `from` moved to the place `to`; as it was when there is no such place. */
export function moved(list, from, to) {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** Whether block `i` and the next one both stand for a known text. */
export const canJoin = (blocks, i) => [blocks[i], blocks[i + 1]].every((b) => b?.text && b.kind !== 'regex' && !(b.kind === 'words' && b.text.includes(' ')));

/** Block `i` and the next one as one exact text with the look of the first. */
export function joined(blocks, i) {
  if (!canJoin(blocks, i)) return blocks;
  return [...blocks.slice(0, i), { ...blocks[i], kind: 'text', text: blocks[i].text + blocks[i + 1].text }, ...blocks.slice(i + 2)];
}

/** What a block says on its button. Blanks are shown, or a block of one space would look empty. */
export function blockLabel({ kind, text = '' }) {
  if (!WRITTEN.includes(kind)) return KINDS[kind] ?? kind;
  if (!text) return KINDS[kind];
  return kind === 'words' ? text.trim().split(/\s+/).join(' | ') : text.replaceAll(' ', '␣').replaceAll('\t', '⇥');
}

/** Copies `object` with `key` set, or without it when the value says nothing. */
function having(object, key, value) {
  const { [key]: _, ...rest } = object;
  return value ? { ...rest, [key]: value } : rest;
}

/** The first line of the selection with something on it. */
export const firstLine = (text) => (text ?? '').split('\n').find((line) => line.trim()) ?? '';

/** Opens the editor for a new rule, with the selected text as its sample. */
export function ruleFromSelection() {
  const selection = getSelection();
  ruleOpen.value = { at: -1, sample: firstLine(copiedText(selection) ?? selection?.toString()) };
}

const save = (rules) => changePrefs({ highlights: rules });

/** The rules in the settings. */
export function RuleList() {
  const rules = prefs.value.highlights;
  return html`
    <div class="rule-list">${rules.map((rule, i) => html`
      <div class="rule-row" key=${i}>
        <input type="checkbox" aria-label="Включено" checked=${rule.on !== false} onChange=${(event) => save(rules.map((r, k) => (k === i ? { ...r, on: event.target.checked } : r)))} />
        <button type="button" class="rule-name" title="Изменить правило" onClick=${() => { ruleOpen.value = { at: i }; }}>${rule.name || 'Без имени'}</button>
        <span class="hint">${!rule.lang || rule.lang === '*' ? 'все языки' : rule.lang}</span>
        <button type="button" class="btn" title="Выше" aria-label="Выше" disabled=${i === 0} onClick=${() => save(moved(rules, i, i - 1))}>↑</button>
        <button type="button" class="btn" title="Ниже" aria-label="Ниже" disabled=${i === rules.length - 1} onClick=${() => save(moved(rules, i, i + 1))}>↓</button>
        <button type="button" class="btn" title="Удалить правило" aria-label="Удалить правило" onClick=${() => save(rules.filter((_, k) => k !== i))}>×</button>
      </div>`)}</div>
    ${rules.length > 1 && html`<p class="hint">Нижнее правило перекрывает верхнее.</p>`}
    <div><button type="button" class="btn" onClick=${() => { ruleOpen.value = { at: -1 }; }}>+ правило</button></div>`;
}

/** A color of the theme, or one of the user's own. */
function Tone({ label, value = '', set }) {
  const own = value.startsWith('#');
  return html`
    <label class="tone">${label}
      <select value=${own ? '#' : value} onChange=${(event) => set(event.target.value === '#' ? '#c05000' : event.target.value)}>
        <option value="" selected=${!value}>нет</option>
        ${TONES.map((tone) => html`<option key=${tone} value=${tone} selected=${tone === value}>${TONE_NAMES[tone]}</option>`)}
        <option value="#" selected=${own}>свой…</option>
      </select>
      ${own && html`<input type="color" aria-label=${`${label}: свой цвет`} value=${value} onInput=${(event) => set(event.target.value)} />`}
    </label>`;
}

const Look = ({ look = {}, set }) => html`
  <${Tone} label="цвет" value=${look.color} set=${(color) => set(having(look, 'color', color))} />
  <${Tone} label="фон" value=${look.bg} set=${(bg) => set(having(look, 'bg', bg))} />
  <label class="tone"><input type="checkbox" checked=${Boolean(look.bold)} onChange=${(event) => set(having(look, 'bold', event.target.checked))} /> жирный</label>`;

const lookStyle = (look) => ({ color: toneCss(look.color), background: toneCss(look.bg, true), fontWeight: look.bold ? 700 : '' });

export function RuleEditor({ at, sample: given = '' }) {
  const { path, info } = shown.value;
  const inFile = path && info && info.kind !== 'image' ? { root: root.value, p: path, ...(info.source && { source: 1 }) } : {};
  const rule = useSignal(prefs.value.highlights[at] ?? { name: '', lang: info?.lang || '*', on: true, case: true, blocks: [] });
  const sample = useSignal(given);
  const chosen = useSignal(0);
  const tried = useSignal(null);
  const problem = useSignal('');

  const change = (patch) => { rule.value = { ...rule.value, ...patch }; };
  const setBlocks = (blocks, focus = chosen.value) => { change({ blocks }); chosen.value = Math.max(0, Math.min(focus, blocks.length - 1)); };
  const setBlock = (block) => setBlocks(rule.value.blocks.map((b, i) => (i === chosen.value ? block : b)));

  const split = async () => {
    try {
      const { blocks } = await post('/api/blocks', sample.value);
      problem.value = '';
      setBlocks(blocks, 0);
    } catch (error) { problem.value = error.message; }
  };
  useEffect(() => { if (given) split(); }, []);

  // The rule is tried a moment after the last change; a late answer for an earlier one is dropped.
  useEffect(() => {
    let current = true;
    const timer = setTimeout(async () => {
      if (!rule.value.blocks.length) { tried.value = null; return; }
      try {
        const answer = await post('/api/try', rule.value, inFile);
        if (current) { tried.value = answer; problem.value = ''; }
      } catch (error) { if (current) { tried.value = null; problem.value = error.message; } }
    }, TYPING_MS);
    return () => { current = false; clearTimeout(timer); };
  }, [rule.value]);

  const { blocks } = rule.value;
  const block = blocks[chosen.value];
  const result = tried.value;
  const ready = blocks.length > 0 && isVisible(rule.value) && result && !result.error;
  const keep = (event) => {
    const rules = prefs.value.highlights;
    save(at in rules ? rules.map((r, i) => (i === at ? rule.value : r)) : [...rules, rule.value]);
    event.target.closest('dialog').close();
  };
  const say = () => {
    if (problem.value) return problem.value;
    if (!blocks.length) return 'Вставьте строку и нажмите «Разобрать» или добавьте блок.';
    if (result?.error) return `Ошибка${result.block < blocks.length ? ` в блоке ${result.block + 1}` : ''}: ${result.error}`;
    if (!isVisible(rule.value)) return 'Задайте цвет, фон или жирный хотя бы одному блоку или всей строке.';
    return '';
  };
  return html`
    <${Dialog} title=${at in prefs.value.highlights ? 'Правило подсветки' : 'Новое правило подсветки'} className="rule-dialog" onClose=${() => { ruleOpen.value = null; }}>
      <div class="rule-line">
        <input class="input rule-title" placeholder="Имя правила" aria-label="Имя правила" value=${rule.value.name} onInput=${(event) => change({ name: event.target.value })} />
        <label class="tone">язык
          <select value=${rule.value.lang} onChange=${(event) => change({ lang: event.target.value })}>
            ${['*', ...langs.value.map((l) => l.id)].map((id) => html`<option key=${id} value=${id} selected=${id === rule.value.lang}>${id === '*' ? 'все языки' : id}</option>`)}
          </select>
        </label>
        <label class="tone"><input type="checkbox" checked=${rule.value.case !== false} onChange=${(event) => change({ case: event.target.checked })} /> учитывать регистр</label>
      </div>
      <h2>Строка-образец</h2>
      <div class="rule-line">
        <input class="input rule-sample" placeholder="Вставьте строку целиком" aria-label="Строка-образец" autocomplete="off" spellcheck=${false} value=${sample.value}
          onInput=${(event) => { sample.value = event.target.value; }} onKeyDown=${(event) => { if (event.key === 'Enter' && sample.value) split(); }} />
        <button type="button" class="btn" disabled=${!sample.value} title="Заменить блоки разобранной строкой" onClick=${split}>Разобрать</button>
      </div>
      <h2>Блоки</h2>
      <div class="blocks">
        ${blocks.map((b, i) => html`
          <button type="button" key=${i} class=${`chip${result?.error && result.block === i ? ' wrong' : ''}${b.optional ? ' optional' : ''}${WRITTEN.includes(b.kind) ? '' : ' typed'}`}
            aria-pressed=${String(i === chosen.value)} title=${`${KINDS[b.kind] ?? b.kind}${b.text ? `: ${b.text}` : ''}`} style=${lookStyle(b)} onClick=${() => { chosen.value = i; }}>${blockLabel(b)}</button>`)}
        <button type="button" class="btn" title="Добавить блок после выбранного" onClick=${() => { const to = blocks.length ? chosen.value + 1 : 0; setBlocks(blocks.toSpliced(to, 0, { kind: 'any' }), to); }}>+ блок</button>
      </div>
      ${block && html`
        <div class="block-edit">
          <div class="rule-line">
            <label class="tone">тип
              <select value=${block.kind} onChange=${(event) => setBlock({ ...block, kind: event.target.value })}>
                ${Object.entries(KINDS).map(([kind, name]) => html`<option key=${kind} value=${kind} selected=${kind === block.kind}>${name}</option>`)}
              </select>
            </label>
            ${WRITTEN.includes(block.kind) && html`<input class="input rule-text" aria-label="Текст блока" placeholder=${block.kind === 'words' ? 'ERROR WARN' : KINDS[block.kind]} autocomplete="off" spellcheck=${false}
              value=${block.text ?? ''} onInput=${(event) => setBlock({ ...block, text: event.target.value })} />`}
            <label class="tone"><input type="checkbox" checked=${Boolean(block.optional)} onChange=${(event) => setBlock(having(block, 'optional', event.target.checked))} /> необязательный</label>
          </div>
          <div class="rule-line"><${Look} look=${block} set=${setBlock} /></div>
          <div class="rule-line">
            <button type="button" class="btn" disabled=${chosen.value === 0} onClick=${() => setBlocks(moved(blocks, chosen.value, chosen.value - 1), chosen.value - 1)}>← влево</button>
            <button type="button" class="btn" disabled=${chosen.value === blocks.length - 1} onClick=${() => setBlocks(moved(blocks, chosen.value, chosen.value + 1), chosen.value + 1)}>вправо →</button>
            <button type="button" class="btn" disabled=${!canJoin(blocks, chosen.value)} title="Соединить со следующим блоком в точный текст" onClick=${() => setBlocks(joined(blocks, chosen.value))}>объединить</button>
            <button type="button" class="btn" onClick=${() => setBlocks(blocks.toSpliced(chosen.value, 1))}>удалить</button>
          </div>
        </div>`}
      <div class="rule-line"><span>Вся строка:</span><${Look} look=${rule.value.line} set=${(line) => change({ line })} /></div>
      <h2>Результат</h2>
      <p class="rule-problem" role="status">${say()}</p>
      ${result && !result.error && html`
        <pre class="rule-regex">${result.regex}</pre>
        ${inFile.p && html`<p class="hint">${`В файле ${path}: строк ${result.partial ? 'не меньше ' : ''}${result.lines.toLocaleString('ru')}`}</p>`}
        <style>${rulesCss([rule.value], TRIED)}</style>
        <div class="rule-rows">${result.rows.map((row, i) => html`<div class="row" key=${i}><span class="ln">${result.nums[i]}</span><span dangerouslySetInnerHTML=${{ __html: row }}></span></div>`)}</div>`}
      <div class="rule-line rule-end"><button type="button" class="btn" disabled=${!ready} onClick=${keep}>Сохранить</button></div>
    <//>`;
}

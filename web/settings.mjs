import { html, signal, useRef, useSignal } from './preact.mjs';
import { FontField } from './fonts.mjs';
import { Dialog } from './picker.mjs';
import { RuleList } from './rules.mjs';
import { changePrefs, langs, prefs, settingsOpen } from './state.mjs';
import { FONT_PRESETS, GROUPS, THEMES, TOKENS, currentTheme, validGroup } from './theme.mjs';

const SAMPLE = `<span class="t-comment"># пример</span>
<span class="t-keyword t-keyword-import">import</span> asyncio
<span class="t-keyword t-keyword-async">async</span> <span class="t-keyword t-keyword-declaration">def</span> <span class="t-function">load</span><span class="t-punctuation">(</span>n<span class="t-punctuation">:</span> <span class="t-type">Item</span><span class="t-punctuation">):</span>
    <span class="t-keyword t-keyword-control">if</span> n <span class="t-operator">==</span> <span class="t-number">42</span><span class="t-punctuation">:</span>
        <span class="t-keyword t-keyword-control">return</span> <span class="t-keyword t-keyword-async">await</span> <span class="t-function">get</span><span class="t-punctuation">(</span><span class="t-string">"x"</span><span class="t-punctuation">)</span>`;

const FONTS = [
  ['fontUi', 'Шрифт интерфейса', 'files · поиск · настройки 0123'],
  ['fontProse', 'Шрифт текста', 'Аа Бб 123 — текст для долгого чтения. The quick brown fox.'],
  ['fontHeading', 'Шрифт заголовков', 'Заголовок раздела — Section Title'],
  ['fontMono', 'Шрифт кода', 'const x = 42; // il1 O0 => !='],
];

const SLEEP = [['5', 'через 5 минут'], ['15', 'через 15 минут'], ['60', 'через час'], ['0', 'не засыпать']];

/** The language whose colors are shown, and whether they are for the current theme only. */
const lang = signal('python');
const onlyTheme = signal(false);

let canvas;
/** A computed color as #rrggbb, whatever notation the browser reports. */
function hex(color) {
  canvas ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  canvas.fillStyle = color;
  canvas.fillRect(0, 0, 1, 1);
  return `#${[...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

let probe;
/** The color a group has now in a language. */
function groupColor(id, group) {
  if (!probe) {
    probe = document.createElement('pre');
    probe.hidden = true;
    probe.append(document.createElement('span'));
    document.body.append(probe);
  }
  const [parent] = group.split('.');
  probe.dataset.lang = id;
  probe.firstChild.className = group === parent ? `t-${parent}` : `t-${parent} t-${group.replace('.', '-')}`;
  return hex(getComputedStyle(probe.firstChild).color);
}

/** Copies `map[a][b] = value`; without a value the entry goes away. */
function put(map, a, b, value) {
  const inner = { ...map[a] };
  if (value === undefined) delete inner[b]; else inner[b] = value;
  return { ...map, [a]: inner };
}

/** A setting with one control. */
const Line = ({ label, children }) => html`<label class="line"><span>${label}</span>${children}</label>`;

/** A setting with buttons. A label would hover and press the first of them wherever the pointer is on the line. */
const Group = ({ label, children }) => html`<div class="line" role="group" aria-label=${label}><span>${label}</span>${children}</div>`;

const Chips = ({ values, current, pick }) => html`
  <div class="chips">${values.map((value) => html`<button type="button" class="btn" key=${value} aria-pressed=${String(value === current)} onClick=${() => pick(value)}>${value}</button>`)}</div>`;

const Range = ({ label, name, min, max, step }) => html`
  <${Line} label=${label}>
    <input type="range" min=${min} max=${max} step=${step} value=${prefs.value[name]} onInput=${(event) => changePrefs({ [name]: Number(event.target.value) })} />
    <output>${prefs.value[name]}</output>
  <//>`;

const Select = ({ label, value, options, pick }) => html`
  <${Line} label=${label}>
    <select value=${value} onChange=${(event) => pick(event.target.value)}>${options.map(([id, text]) => html`<option key=${id} value=${id} selected=${id === value}>${text}</option>`)}</select>
  <//>`;

const Check = ({ label, checked, pick }) => html`<${Line} label=${label}><input type="checkbox" checked=${checked} onChange=${(event) => pick(event.target.checked)} /><//>`;

const Color = ({ label, value, own, set, child }) => html`
  <div class=${child ? 'color child' : 'color'}>
    <span>${label}</span>
    <input type="color" aria-label=${label} value=${value} onInput=${(event) => set(event.target.value)} />
    <button type="button" class="undo" hidden=${!own} onClick=${() => set(undefined)}>сброс</button>
  </div>`;

function ThemeColors() {
  const { themeVars } = prefs.value;
  const theme = currentTheme(prefs.value);
  const style = getComputedStyle(document.documentElement);
  return html`<div class="colors">${TOKENS.map((token) => html`
    <${Color} key=${token} label=${token.slice(2)} value=${hex(style.getPropertyValue(token).trim())} own=${themeVars[theme]?.[token]}
      set=${(value) => changePrefs({ themeVars: put(prefs.value.themeVars, theme, token, value) })} />`)}</div>`;
}

/** The known groups, each family followed by the user's own groups in it. */
export function groupsWith(own) {
  const extra = [...new Set(own.filter((g) => validGroup(g) && !GROUPS.includes(g)))];
  return GROUPS.flatMap((group, i) => {
    const [parent] = group.split('.');
    const last = GROUPS[i + 1]?.split('.')[0] !== parent;
    return last ? [group, ...extra.filter((e) => e.split('.')[0] === parent)] : [group];
  });
}

function SyntaxColors() {
  const { words, syntax, syntaxByTheme } = prefs.value;
  const id = lang.value;
  const theme = currentTheme(prefs.value);
  const map = onlyTheme.value ? syntaxByTheme[theme] ?? {} : syntax;
  const set = (group, value) => {
    const next = put(map, id, group, value);
    changePrefs(onlyTheme.value ? { syntaxByTheme: { ...syntaxByTheme, [theme]: next } } : { syntax: next });
  };
  const own = ['*', id].flatMap((l) => Object.values(words[l] ?? {}));
  return html`
    <${Select} label="Язык" value=${id} options=${['*', ...langs.value.map((l) => l.id)].map((v) => [v, v === '*' ? 'все языки' : v])} pick=${(value) => { lang.value = value; }} />
    <${Check} label=${`Только для темы ${theme}`} checked=${onlyTheme.value} pick=${(on) => { onlyTheme.value = on; }} />
    <pre data-lang=${id} dangerouslySetInnerHTML=${{ __html: SAMPLE }}></pre>
    <div class="colors">${groupsWith(own).map((group) => html`
      <${Color} key=${group} label=${group} child=${group.includes('.')} value=${groupColor(id, group)} own=${map[id]?.[group]} set=${(value) => set(group, value)} />`)}</div>
    <${OwnWords} key=${id} id=${id} />`;
}

/** The user's words for a language. A row is saved once it has both words and a usable group. */
function OwnWords({ id }) {
  const rows = useSignal(Object.entries(prefs.value.words[id] ?? {}).map(([words, group]) => ({ words, group, key: words })));
  const box = useRef();
  const update = (next) => {
    rows.value = next;
    const full = next.filter((r) => r.words && validGroup(r.group)).map((r) => [r.words, r.group]);
    const { [id]: _, ...others } = prefs.value.words;
    changePrefs({ words: full.length ? { ...others, [id]: Object.fromEntries(full) } : others });
  };
  const edit = (row, patch) => update(rows.value.map((r) => (r === row ? { ...r, ...patch } : r)));
  const field = (row, name, label, clean, more = {}) => html`
    <input class="input" value=${row[name]} placeholder=${label} aria-label=${label} autocomplete="off" spellcheck=${false} ...${more}
      onKeyDown=${(event) => {
        // Enter would otherwise submit the form and close the settings.
        if (event.key === 'Enter') { event.preventDefault(); event.target.blur(); }
      }}
      onChange=${(event) => { event.target.value = clean(event.target.value.trim()); edit(row, { [name]: event.target.value }); }} />`;
  const add = () => {
    rows.value = [...rows.value, { words: '', group: '', key: `new ${Date.now()}` }];
    setTimeout(() => box.current.lastElementChild.querySelector('input').focus());
  };
  return html`
    <p class="hint">${`Свои слова (${id === '*' ? 'все языки' : id}): имя получает цвет группы, кроме строк и комментариев.`}</p>
    <datalist id="groups">${GROUPS.map((group) => html`<option key=${group} value=${group} />`)}</datalist>
    <div class="own-words" ref=${box}>${rows.value.map((row) => html`
      <div class="own-row" key=${row.key}>
        ${field(row, 'words', 'self cls', (text) => text.split(/[\s,]+/).join(' '))}
        →
        ${field(row, 'group', 'variable.self', (text) => text.toLowerCase(), { list: 'groups' })}
        <button type="button" class="btn" title="Убрать слова" aria-label="Убрать слова" onClick=${() => update(rows.value.filter((r) => r !== row))}>×</button>
        <span class="hint" hidden=${!row.group || validGroup(row.group)}>Группа начинается с известной: variable.self</span>
      </div>`)}</div>
    <div><button type="button" class="btn" onClick=${add}>+ слова</button></div>`;
}

function Wrap() {
  const { wrap } = prefs.value;
  const other = (event) => {
    const { value } = event.target;
    changePrefs({ wrap: value ? Math.max(20, Math.min(400, Math.round(Number(value)))) : 0 });
    event.target.value = prefs.value.wrap || '';
  };
  return html`
    <${Group} label="Перенос кода">
      <${Chips} values=${['выкл', '80', '100', '120']} current=${wrap ? String(wrap) : 'выкл'} pick=${(value) => changePrefs({ wrap: Number(value) || 0 })} />
      <input type="number" class="input" min="20" max="400" placeholder="своё" aria-label="Символов в строке" value=${wrap || ''} onChange=${other} />
    <//>`;
}

function Trusted() {
  const { trusted } = prefs.value;
  if (!trusted.length) return null;
  return html`
    <h2>Доверенные каталоги HTML</h2>
    ${trusted.map((dir) => html`
      <${Group} key=${dir} label=${dir}><button type="button" class="undo" onClick=${() => changePrefs({ trusted: trusted.filter((t) => t !== dir) })}>убрать</button><//>`)}`;
}

export function Settings() {
  const now = prefs.value;
  const themes = THEMES.map((theme) => [theme, theme]);
  const preset = Object.keys(FONT_PRESETS).find((name) => Object.entries(FONT_PRESETS[name]).every(([key, font]) => now[key] === font));
  return html`
    <${Dialog} title="Настройки" onClose=${() => { settingsOpen.value = false; }}>
      <form method="dialog">
        <h2>Тема</h2>
        <${Chips} values=${THEMES} current=${currentTheme(now)} pick=${(theme) => changePrefs({ theme, followSystem: false })} />
        <${Check} label="Как в системе" checked=${now.followSystem} pick=${(followSystem) => changePrefs({ followSystem })} />
        <${Select} label="Светлая" value=${now.themeLight} options=${themes} pick=${(themeLight) => changePrefs({ themeLight })} />
        <${Select} label="Тёмная" value=${now.themeDark} options=${themes} pick=${(themeDark) => changePrefs({ themeDark })} />
        <h2>Подсветка</h2>
        <${SyntaxColors} />
        <h2>Правила подсветки</h2>
        <${RuleList} />
        <h2>Цвета темы</h2>
        <${ThemeColors} />
        <${Trusted} />
        <h2>Текст</h2>
        <${Chips} values=${Object.keys(FONT_PRESETS)} current=${preset} pick=${(name) => changePrefs(FONT_PRESETS[name])} />
        ${FONTS.map(([name, label, sample]) => html`<${FontField} key=${name} name=${name} label=${label} sample=${sample} />`)}
        <${Range} label="Высота строки" name="lineHeight" min="1.3" max="2" step="0.05" />
        <${Group} label="Ширина страницы"><${Chips} values=${['narrow', 'default', 'wide', 'full']} current=${now.contentWidth} pick=${(contentWidth) => changePrefs({ contentWidth })} /><//>
        <${Wrap} />
        <h2>Сон</h2>
        <${Select} label="Без открытых страниц" value=${String(now.sleepMinutes)} options=${SLEEP} pick=${(minutes) => changePrefs({ sleepMinutes: Number(minutes) })} />
        <p class="hint">Сервер останавливается и сам запускается снова, когда вы вернётесь. Работает после scripts/install.sh.</p>
        <button class="btn">Закрыть</button>
      </form>
    <//>`;
}

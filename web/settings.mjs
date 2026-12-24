import { THEMES, GROUPS, validGroup, TOKENS, FONT_PRESETS, FONT_VARS, currentTheme } from './theme.mjs';
import { fontField } from './fonts.mjs';

const SAMPLE = `<span class="t-comment"># пример</span>
<span class="t-keyword t-keyword-import">import</span> asyncio
<span class="t-keyword t-keyword-async">async</span> <span class="t-keyword t-keyword-declaration">def</span> <span class="t-function">load</span><span class="t-punctuation">(</span>n<span class="t-punctuation">:</span> <span class="t-type">Item</span><span class="t-punctuation">):</span>
    <span class="t-keyword t-keyword-control">if</span> n <span class="t-operator">==</span> <span class="t-number">42</span><span class="t-punctuation">:</span>
        <span class="t-keyword t-keyword-control">return</span> <span class="t-keyword t-keyword-async">await</span> <span class="t-function">get</span><span class="t-punctuation">(</span><span class="t-string">"x"</span><span class="t-punctuation">)</span>`;

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/** The computed color as #rrggbb, whatever notation the browser reports. */
function hex(color) {
  const ctx = el('canvas', { width: 1, height: 1 }).getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  return `#${[...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

const FONT_SAMPLES = {
  fontUi: 'files · поиск · настройки 0123',
  fontProse: 'Аа Бб 123 — текст для долгого чтения. The quick brown fox.',
  fontHeading: 'Заголовок раздела — Section Title',
  fontMono: 'const x = 42; // il1 O0 => !=',
};

/** Fills the dialog. `change(patch)` saves and applies settings at once; `searchFonts(params)` asks the server. */
export function renderSettings(dialog, prefs, change, searchFonts, langs) {
  let lang = 'python';
  let onlyTheme = false;

  const line = (label, control, extra = '') => el('label', { className: 'line' }, el('span', { textContent: label }), control, extra);
  const chips = (values, current, pick) => {
    const box = el('div', { className: 'chips' });
    for (const value of values) {
      const button = el('button', { type: 'button', className: 'btn', textContent: value });
      button.setAttribute('aria-pressed', String(value === current()));
      button.onclick = () => { pick(value); draw(); };
      box.append(button);
    }
    return box;
  };
  const range = (label, key, min, max, step) => {
    const value = el('output', { textContent: prefs()[key] });
    const input = el('input', { type: 'range', min, max, step, value: prefs()[key] });
    input.oninput = () => { value.textContent = input.value; change({ [key]: Number(input.value) }); };
    return line(label, input, value);
  };
  const select = (label, key, values) => {
    const box = el('select', {}, ...values.map((v) => el('option', { value: v, textContent: v })));
    box.value = prefs()[key];
    box.onchange = () => { change({ [key]: box.value }); draw(); };
    return line(label, box);
  };
  const font = (label, key) => fontField({
    key, label, prefs, change, cssVar: FONT_VARS[key], sample: FONT_SAMPLES[key],
    load: (q, fixed) => searchFonts(fixed ? { q, fixed: '1' } : { q }),
  });
  const colorRow = (label, value, own, set, child) => {
    const input = el('input', { type: 'color', value });
    input.setAttribute('aria-label', label);
    const undo = el('button', { type: 'button', className: 'undo', textContent: 'сброс', hidden: !own });
    input.oninput = () => { set(input.value); undo.hidden = false; };
    undo.onclick = () => { set(undefined); draw(); };
    return el('div', { className: child ? 'color child' : 'color' }, el('span', { textContent: label }), input, undo);
  };

  /** Copies `map[a][b] = value`; without a value the entry goes away. */
  const put = (map, a, b, value) => {
    const inner = { ...map[a] };
    if (value === undefined) delete inner[b]; else inner[b] = value;
    return { ...map, [a]: inner };
  };

  function tokenColors() {
    const theme = currentTheme(prefs());
    const style = getComputedStyle(document.documentElement);
    return el('div', { className: 'colors' }, ...TOKENS.map((token) => colorRow(
      token.slice(2), hex(style.getPropertyValue(token).trim()), prefs().themeVars[theme]?.[token],
      (value) => change({ themeVars: put(prefs().themeVars, theme, token, value) }),
    )));
  }

  /** The user's words for the chosen language. A row is saved once it has both words and a usable group. */
  function ownWords(onChange) {
    const rows = Object.entries(prefs().words[lang] ?? {}).map(([words, group]) => ({ words, group }));
    const box = el('div', { className: 'own-words' });
    const known = el('datalist', { id: 'groups' }, ...GROUPS.map((value) => el('option', { value })));
    const save = () => {
      const full = rows.filter((r) => r.words && validGroup(r.group)).map((r) => [r.words, r.group]);
      const { [lang]: _, ...others } = prefs().words;
      change({ words: full.length ? { ...others, [lang]: Object.fromEntries(full) } : others });
      onChange();
    };
    const field = (row, key, placeholder) => {
      const input = el('input', { className: 'input', value: row[key], placeholder, autocomplete: 'off', spellcheck: false });
      input.setAttribute('aria-label', placeholder);
      // Enter would otherwise submit the form and close the settings.
      input.onkeydown = (event) => { if (event.key === 'Enter') { event.preventDefault(); input.blur(); } };
      return input;
    };
    const show = () => box.replaceChildren(...rows.map((row, i) => {
      const words = field(row, 'words', 'self cls');
      const group = field(row, 'group', 'variable.self');
      group.setAttribute('list', 'groups');
      const wrong = el('span', { className: 'hint', textContent: 'Группа начинается с известной: variable.self', hidden: !row.group || validGroup(row.group) });
      words.onchange = () => { row.words = words.value = words.value.trim().split(/[\s,]+/).join(' '); save(); };
      group.onchange = () => {
        row.group = group.value = group.value.trim().toLowerCase();
        wrong.hidden = !row.group || validGroup(row.group);
        save();
      };
      const drop = el('button', { type: 'button', className: 'btn', textContent: '×', title: 'Убрать слова' });
      drop.setAttribute('aria-label', drop.title);
      drop.onclick = () => { rows.splice(i, 1); show(); save(); };
      return el('div', { className: 'own-row' }, words, '→', group, drop, wrong);
    }));
    show();
    const add = el('button', { type: 'button', className: 'btn', textContent: '+ слова' });
    add.onclick = () => { rows.push({ words: '', group: '' }); show(); box.lastElementChild.querySelector('input').focus(); };
    return [el('p', { className: 'hint', textContent: `Свои слова (${lang === '*' ? 'все языки' : lang}): имя получает цвет группы, кроме строк и комментариев.` }), known, box, el('div', {}, add)];
  }

  function syntaxColors() {
    const theme = currentTheme(prefs());
    const sample = el('pre', { innerHTML: SAMPLE });
    sample.dataset.lang = lang;
    const probe = el('span', { hidden: true });
    sample.append(probe);
    const list = el('div', { className: 'colors' });
    const pick = el('select', {}, ...['*', ...langs.map((l) => l.id)].map((v) => el('option', { value: v, textContent: v === '*' ? 'все языки' : v })));
    pick.value = lang;
    pick.onchange = () => { lang = pick.value; draw(); };
    const scope = el('input', { type: 'checkbox', checked: onlyTheme });
    scope.onchange = () => { onlyTheme = scope.checked; draw(); };
    /** The known groups, each followed by the user's own groups under it. */
    const groups = () => {
      const own = ['*', lang].flatMap((id) => Object.values(prefs().words[id] ?? {})).filter((g) => validGroup(g) && !GROUPS.includes(g));
      const extra = [...new Set(own)];
      const last = GROUPS.findLast.bind(GROUPS);
      return GROUPS.flatMap((g) => {
        const [parent] = g.split('.');
        return g === last((x) => x.split('.')[0] === parent) ? [g, ...extra.filter((e) => e.split('.')[0] === parent)] : [g];
      });
    };
    const fill = () => {
      const map = () => (onlyTheme ? prefs().syntaxByTheme[theme] ?? {} : prefs().syntax);
      list.replaceChildren(...groups().map((group) => {
        const [parent] = group.split('.');
        probe.className = group === parent ? `t-${parent}` : `t-${parent} t-${group.replace('.', '-')}`;
        return colorRow(group, hex(getComputedStyle(probe).color), map()[lang]?.[group], (value) => {
          const next = put(map(), lang, group, value);
          change(onlyTheme ? { syntaxByTheme: { ...prefs().syntaxByTheme, [theme]: next } } : { syntax: next });
        }, group !== parent);
      }));
    };
    // Computed colors exist only once the sample is in the page.
    queueMicrotask(fill);
    return [line('Язык', pick), line(`Только для темы ${theme}`, scope), sample, list, ...ownWords(fill)];
  }

  function wrapLine() {
    const set = (wrap) => change({ wrap });
    const other = el('input', { type: 'number', className: 'input', min: 20, max: 400, value: prefs().wrap || '', placeholder: 'своё' });
    other.setAttribute('aria-label', 'Символов в строке');
    other.onchange = () => { set(other.value ? Math.max(20, Math.min(400, Math.round(Number(other.value)))) : 0); draw(); };
    return line('Перенос кода', chips(['выкл', '80', '100', '120'], () => (prefs().wrap ? String(prefs().wrap) : 'выкл'), (v) => set(Number(v) || 0)), other);
  }

  function trustedDirs() {
    const { trusted } = prefs();
    if (!trusted.length) return [];
    return [el('h2', { textContent: 'Доверенные каталоги HTML' }), ...trusted.map((dir) => line(dir, el('button', {
      type: 'button', className: 'undo', textContent: 'убрать',
      onclick: () => { change({ trusted: prefs().trusted.filter((t) => t !== dir) }); draw(); },
    })))];
  }

  function draw() {
    const scroll = dialog.scrollTop;
    const follow = el('input', { type: 'checkbox', checked: prefs().followSystem });
    follow.onchange = () => { change({ followSystem: follow.checked }); draw(); };
    const presets = chips(Object.keys(FONT_PRESETS), () => Object.keys(FONT_PRESETS).find((k) => Object.entries(FONT_PRESETS[k]).every(([key, v]) => prefs()[key] === v)), (k) => change(FONT_PRESETS[k]));
    const shut = el('button', { type: 'button', className: 'btn', textContent: '×', title: 'Закрыть (Esc)', onclick: () => dialog.close() });
    shut.setAttribute('aria-label', 'Закрыть');
    dialog.replaceChildren(el('header', { className: 'dialog-head' }, el('h2', { textContent: 'Настройки' }), shut), el('form', { method: 'dialog' },
      el('h2', { textContent: 'Тема' }),
      chips(THEMES, () => currentTheme(prefs()), (theme) => change({ theme, followSystem: false })),
      line('Как в системе', follow),
      select('Светлая', 'themeLight', THEMES), select('Тёмная', 'themeDark', THEMES),
      el('h2', { textContent: 'Подсветка' }), ...syntaxColors(),
      el('h2', { textContent: 'Цвета темы' }), tokenColors(),
      ...trustedDirs(),
      el('h2', { textContent: 'Текст' }), presets,
      font('Шрифт интерфейса', 'fontUi'), font('Шрифт текста', 'fontProse'), font('Шрифт заголовков', 'fontHeading'), font('Шрифт кода', 'fontMono'),
      range('Размер текста', 'fontSize', 10, 22, 1), range('Размер интерфейса', 'uiFontSize', 8, 18, 1),
      range('Высота строки', 'lineHeight', 1.3, 2, 0.05), range('Масштаб кода', 'codeScale', 0.7, 1.3, 0.02),
      line('Ширина страницы', chips(['narrow', 'default', 'wide', 'full'], () => prefs().contentWidth, (contentWidth) => change({ contentWidth }))),
      wrapLine(),
      el('button', { className: 'btn', textContent: 'Закрыть' }),
    ));
    dialog.scrollTop = scroll;
  }
  draw();
}

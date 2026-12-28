export const THEMES = ['light', 'dark', 'sepia', 'contrast', 'gruvbox', 'gruvbox-dark', 'kanagawa', 'solarized', 'solarized-dark'];

export const GROUPS = [
  'keyword', 'keyword.async', 'keyword.control', 'keyword.import', 'keyword.declaration',
  'string', 'number', 'comment', 'type', 'function', 'property', 'parameter', 'variable', 'variable.reference', 'constant',
  'operator', 'punctuation', 'added', 'deleted',
];

export const TOKENS = ['--bg-deep', '--bg-elevated', '--bg-card', '--text', '--text-mid', '--text-dim', '--border', '--accent-1', '--accent-2', '--accent-3', '--ok', '--warn', '--bad'];

export const FONT_PRESETS = {
  reader: { fontUi: 'IBM Plex Mono', fontProse: 'Literata', fontHeading: 'Charter', fontMono: 'IBM Plex Mono' },
  ledger: { fontUi: 'IBM Plex Mono', fontProse: 'IBM Plex Mono', fontHeading: 'IBM Plex Mono', fontMono: 'IBM Plex Mono' },
  editor: { fontUi: 'IBM Plex Mono', fontProse: 'IBM Plex Sans', fontHeading: 'IBM Plex Sans', fontMono: 'JetBrains Mono' },
  classic: { fontUi: 'IBM Plex Mono', fontProse: 'Georgia', fontHeading: 'Palatino Linotype', fontMono: 'Courier New' },
};

export const DEFAULTS = {
  /** Of the interface: 'auto' follows the browser, or an id from i18n.mjs. */
  language: 'auto',
  theme: 'light', followSystem: false, themeLight: 'light', themeDark: 'dark',
  fontUi: '', fontProse: '', fontHeading: '', fontMono: '', fontFallbacks: {},
  /** In pixels, each on its own; the heading one is for `h1`, the other levels keep their proportion to it. */
  uiFontSize: 11, fontSize: 13, headingFontSize: 21, monoFontSize: 12,
  lineHeight: 1.6, contentWidth: 'default',
  /** Characters in a row of code before it wraps; 0 leaves lines whole. */
  wrap: 0,
  themeVars: {}, syntax: {}, syntaxByTheme: {},
  /** Languages chosen by hand: a pattern such as `*.conf` or a whole name, to a language id or 'text'. */
  languages: {},
  /** Words with a group of their own: language id or '*', then words separated by spaces, to a group. */
  words: {},
  /** Highlighting rules made of blocks, in order: a later one wins. See docs/specs/highlighting.md. */
  highlights: [],
  /** Sizes set by hand: full path, then `diagram:N`, `image` or `img:address`, to [width, height]; 0 is the usual one. */
  sizes: {},
  /** Folders whose HTML pages may run scripts and use the network, with everything below them. */
  trusted: [],
  /** Minutes without a visible page before the server stops; 0 keeps it running. */
  sleepMinutes: 15,
};

/** Rules the editor can open: a file edited by hand may hold anything. A broken one keeps its place, by which the server names classes. */
const usable = (rules) => (Array.isArray(rules) ? rules : [])
  .map((rule) => (Array.isArray(rule?.blocks) && rule.blocks.every((b) => b && typeof b === 'object') ? rule : { on: false, blocks: [] }));

/** Saved settings on top of the defaults. Code and headings used to be sized relative to the text. */
export function readPrefs({ codeScale = 0.92, ...saved }) {
  const text = saved.fontSize ?? DEFAULTS.fontSize;
  return { ...DEFAULTS, headingFontSize: Math.round(text * 1.6), monoFontSize: Math.round(text * codeScale), ...saved, highlights: usable(saved.highlights) };
}

/** The entries of `trusted` that cover the folder `dir`. */
export function trustedBy(trusted, dir) {
  return trusted.filter((t) => dir === t || dir.startsWith(t.endsWith('/') ? t : `${t}/`));
}

/** Whether a group can be colored: a known one, or an own one under a known one, such as `variable.self`. */
export function validGroup(group) {
  return GROUPS.includes(group) || (/^[a-z]+\.[a-z0-9-]+$/.test(group) && group.length <= 40 && GROUPS.includes(group.split('.')[0]));
}

const LANG_ID = /^[a-z0-9-]+$/;
const COLOR = /^#[0-9a-f]{6}$/i;

/**
 * Turns the color settings into CSS. Every rule has the same weight, so order decides:
 * a group beats its parent, and at one level a language beats `*` and the theme beats the common value.
 */
export function syntaxCss(syntax = {}, forTheme = {}) {
  const rules = [];
  const add = (source, lang, group) => {
    const color = source[lang]?.[group];
    if (!COLOR.test(color ?? '')) return;
    const scope = lang === '*' ? '' : `:where([data-lang="${lang}"]) `;
    rules.push(`${scope}.t-${group.replace('.', '-')}{color:${color}}`);
  };
  const parents = GROUPS.filter((g) => !g.includes('.'));
  const own = [syntax, forTheme].flatMap((map) => Object.values(map).flatMap((colors) => Object.keys(colors)));
  const children = [...new Set([...GROUPS, ...own])].filter((g) => g.includes('.') && validGroup(g));
  const named = [...new Set([...Object.keys(syntax), ...Object.keys(forTheme)])].filter((id) => LANG_ID.test(id));
  for (const level of [parents, children]) {
    for (const langs of [['*'], named]) {
      for (const lang of langs) {
        for (const group of level) { add(syntax, lang, group); add(forTheme, lang, group); }
      }
    }
  }
  return rules.join('\n');
}

/** Colors of the theme a rule may name; they change with the theme, unlike `#rrggbb`. */
export const TONES = ['bad', 'warn', 'ok', 'accent-1', 'accent-2', 'accent-3', 'text', 'text-mid', 'text-dim'];

/** A color of a rule as CSS, or '' when it is neither a tone nor `#rrggbb`. A tone behind text is made pale. */
export function toneCss(color, behind = false) {
  if (COLOR.test(color ?? '')) return color;
  if (!TONES.includes(color)) return '';
  return behind ? `color-mix(in srgb, var(--${color}) 24%, transparent)` : `var(--${color})`;
}

/** The looks of highlighting rules. The server names classes by the place of a rule, counted here from `first`. */
export function rulesCss(rules, first = 0) {
  const css = [];
  const add = (name, look) => {
    const color = toneCss(look?.color);
    const bg = toneCss(look?.bg, true);
    const text = `${color && `color:${color};`}${look?.bold === true ? 'font-weight:700;' : ''}`;
    if (text) css.push(`.${name}{${text}}`);
    // The whole row, not only its text; a row gone to keeps its own background.
    if (bg) css.push(`${name.endsWith('-line') ? `:where(.row):has(.${name})` : `.${name}`}{background:${bg}}`);
  };
  (Array.isArray(rules) ? rules : []).forEach((rule, i) => {
    if (!Array.isArray(rule?.blocks)) return;
    add(`r-${first + i}-line`, rule.line);
    rule.blocks.forEach((block, k) => add(`r-${first + i}-${k}`, block));
  });
  return css.join('\n');
}

export function currentTheme(prefs) {
  if (!prefs.followSystem) return THEMES.includes(prefs.theme) ? prefs.theme : 'light';
  return matchMedia('(prefers-color-scheme: dark)').matches ? prefs.themeDark : prefs.themeLight;
}

const FALLBACK = { fontUi: 'ui-monospace, monospace', fontProse: 'Georgia, serif', fontHeading: 'Georgia, serif', fontMono: 'ui-monospace, monospace' };
export const FONT_VARS = { fontUi: '--font-ui', fontProse: '--font-prose', fontHeading: '--font-heading', fontMono: '--font-mono' };
/** The size of each font: its setting, CSS variable and limits in pixels. */
export const FONT_SIZES = {
  fontUi: { key: 'uiFontSize', css: '--ui-font-size', min: 8, max: 24 },
  fontProse: { key: 'fontSize', css: '--font-size', min: 8, max: 40 },
  fontHeading: { key: 'headingFontSize', css: '--heading-font-size', min: 10, max: 72 },
  fontMono: { key: 'monoFontSize', css: '--code-font-size', min: 8, max: 40 },
};
const sheet = typeof CSSStyleSheet === 'undefined' ? null : new CSSStyleSheet();

const quoted = (name) => `"${name.replace(/["\\]/g, '')}"`;

/**
 * The CSS font-family for one font setting, or '' to keep the theme's own. Fallbacks go right after the main font;
 * without a chosen one that is the first font of `themeStack`.
 */
export function fontStack(key, name, fallbacks = [], themeStack = '') {
  if (name) return [quoted(name), ...fallbacks.map(quoted), FALLBACK[key]].join(', ');
  if (!fallbacks.length) return '';
  const [first, ...rest] = themeStack.split(',').map((s) => s.trim()).filter(Boolean);
  return [first, ...fallbacks.map(quoted), ...(rest.length ? rest : [FALLBACK[key]])].filter(Boolean).join(', ');
}

export function applyPrefs(prefs) {
  const root = document.documentElement;
  const theme = currentTheme(prefs);
  root.dataset.theme = theme;
  root.dataset.width = prefs.contentWidth;
  const set = (name, value) => (value ? root.style.setProperty(name, value) : root.style.removeProperty(name));
  for (const [key, name] of Object.entries(FONT_VARS)) {
    root.style.removeProperty(name);
    set(name, fontStack(key, prefs[key], prefs.fontFallbacks[key], getComputedStyle(root).getPropertyValue(name)));
  }
  for (const { key, css } of Object.values(FONT_SIZES)) set(css, `${prefs[key]}px`);
  set('--line-height', String(prefs.lineHeight));
  for (const token of TOKENS) set(token, prefs.themeVars[theme]?.[token]);
  sheet.replaceSync(`${syntaxCss(prefs.syntax, prefs.syntaxByTheme[theme])}\n${rulesCss(prefs.highlights)}`);
  if (!document.adoptedStyleSheets.includes(sheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}

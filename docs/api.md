# API и настройки

Источник истины: `Viewer.routes` в `main.blood`, `Live.routes` в `live.blood`, `DEFAULTS` в `web/theme.mjs`.

## Общие правила

- `Host` должен быть `127.0.0.1` или `localhost`, иначе 403.
- Пути — относительно корня. Путь вне корня, в том числе по ссылке, даёт 404.
- Ошибка обработчика: `{"error": "…"}`. Неизвестный адрес: 404 с простым текстом.
- Неверное или пустое число в запросе считается 0.
- Обычные ответы идут с `Cache-Control: no-store` и `X-Content-Type-Options: nosniff`.

⚠️ Номера строк в запросах и ответах считаются с 0. Исключение — `nums` в `/api/lines`: там с 1.

## Запросы

| Запрос | Ответ |
|---|---|
| `GET /` | страница программы |
| `GET /web/{name}` | файл фронта |
| `GET /api/files` | `{root, files, start}`; `start` — файл из командной строки или `""` |
| `GET /api/open?p=&line=&wrap=` | сведения о файле, см. ниже |
| `GET /api/lines?p=&from=&count=&wrap=` | `{rev, from, rows, nums, cont}` |
| `GET /api/md?p=&part=` | `{rev, part, parts, html}` |
| `GET /api/search?q=&p=&case=&word=` | `{files, hits, partial}` |
| `GET /api/prefs` | содержимое `prefs.json` или `{}` |
| `POST /api/prefs` | `{"ok":true}` |
| `GET /api/langs` | `{langs: [{id, files}]}` |
| `GET /api/fonts?q=&fixed=1` | `{total, found, html}`; каждое имя показано своим шрифтом |
| `GET /api/events?p=` | поток SSE |
| `GET /raw?p=` | исходный файл; всё, кроме картинок, как текст |
| `GET /page/<путь>` | файл для HTML-страницы, см. `specs/html.md` |

### `/api/files`

Файлы с учётом `.gitignore`, без `node_modules/`, не больше 50 000.

### `/api/open`

| Поле | Значение |
|---|---|
| `kind` | `code`, `markdown`, `diagram`, `html` или `image` |
| `lang` | `id` языка; `""` — без подсветки |
| `auto` | язык по имени файла, без учёта настроек |
| `pattern` | ключ для `prefs.languages`, например `*.py` |
| `rev` | ревизия |
| `lines`, `width`, `bytes` | число строк, наибольшая длина строки, размер |
| `rows` | число рядов при этом `wrap` |
| `at` | ряд, где начинается `line` |
| `dir` | полный путь каталога файла |

У картинок заполнены только `path`, `kind` и `rev`.

### `/api/lines`

`from` и `count` считаются в рядах, `count` не больше 1000. `rows` — HTML рядов с классами подсветки.
С `wrap` есть `nums` — номер строки каждого ряда. `cont` означает, что первый ряд продолжает строку. Без `wrap` список `nums` пуст.

### `/api/md`

`part` считается с 0. Номер за концом даёт пустой `html`. Для `.mmd` и `.mermaid` порция одна: вся схема.

### `/api/search`

- `p` ограничивает поиск одним файлом. `case=1` учитывает регистр, `word=1` ищет слово целиком.
- `files`: `[{path, lang, lines, hunks: [{from, rows, hits}]}]`. `hits` — номера строк с совпадениями.
- Вокруг совпадения идут 2 строки контекста.
- `partial: true` — достигнут предел в 2 с или 500 совпадений.
- Без учёта регистра сравниваются латиница и русские буквы.

### `/api/events`

Событие `{build, rev}` приходит сразу и при каждом изменении. `rev` пуст, если файл не указан или исчез.

### `POST /api/prefs`

Нужен `Content-Type: application/json`: чужая страница не может отправить его сюда без разрешения.
Тело заменяет весь файл, а не дополняет его.

### Коды ошибок

| Код | Причина |
|---|---|
| 403 | чужой `Host` |
| 404 | файла нет или он вне корня |
| 413 | файл больше 256 MB (`/api/open`, `/api/lines`, `/api/md`) |
| 415 | двоичный файл; в `POST /api/prefs` — не JSON по заголовку |
| 422 | неверный JSON в `POST /api/prefs` |
| 500 | настройки не записаны |

## Командная строка

`paper [PATH] [--port N] [--no-open]`. Код 2 — неверные аргументы, 1 — нет пути или порт занят.
`--check` — служебный запуск: программа сразу завершается с кодом 0.

| Переменная | Действие |
|---|---|
| `XDG_CONFIG_HOME` | где лежит `paper-md-blood/prefs.json`; иначе `~/.config` |
| `PAPER_WEB` | каталог фронта вместо встроенного |
| `BLOOD` | путь к `blood` для `scripts/build.sh` |

## `prefs`

Файл `~/.config/paper-md-blood/prefs.json`. Недостающие ключи браузер берёт из `DEFAULTS`.
Сервер читает только `languages`, `words` и `trusted`.

| Ключ | Значение |
|---|---|
| `theme` | тема; список — `THEMES` в `web/theme.mjs` |
| `followSystem`, `themeLight`, `themeDark` | тема по системе и пара тем для неё |
| `fontUi`, `fontProse`, `fontHeading`, `fontMono` | шрифты; `""` — шрифт темы |
| `fontFallbacks` | запасные шрифты: `{"fontMono": ["Noto Sans Mono"]}` |
| `fontSize`, `uiFontSize`, `lineHeight`, `codeScale` | размеры текста |
| `contentWidth` | `narrow`, `default`, `wide` или `full` |
| `wrap` | символов в ряду; 0 — без переноса |
| `themeVars` | тема → переменная CSS → цвет |
| `syntax` | язык или `*` → группа → цвет `#rrggbb` |
| `syntaxByTheme` | тема → то же, что `syntax` |
| `languages` | шаблон имени → `id` языка или `text` |
| `words` | язык или `*` → слова через пробел → группа |
| `sizes` | полный путь файла → `diagram:N`, `image` или `img:адрес` → `[ширина, высота]`; 0 — обычная |
| `trusted` | полные пути каталогов, где HTML разрешены скрипты и сеть |

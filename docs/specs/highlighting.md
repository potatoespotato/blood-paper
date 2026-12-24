# Подсветка, языки и перенос строк

## Как красится строка

- Лексер построчный. `Lx` (`hl.blood`) — его состояние в начале строки. Оно копируется, поэтому служит и контрольной точкой.
- `Doc` хранит точку каждые 256 строк (`STEP`, `docs.blood`). Поэтому страница из середины файла раскрашена верно.
- Чтобы дойти до первой строки, запрос разбирает не больше 32 MB (`MAX_CATCH_UP`). Дальше цвет начинается с начала страницы.
- Сервер отдаёт классы: `keyword.async` → `t-keyword t-keyword-async`. Цвета задаёт браузер.

Значения `Engine` (`langs.blood`):

| Engine | Чем красится |
|---|---|
| `.Plain` | без цвета |
| `.Rich` | пакет `syntax`; он должен знать `id` |
| `.Table` | общий лексер по полям `Lang` |
| `.Markup` | разметка, внутри `typescript` и `css` |
| `.Docker` | Dockerfile, внутри `shell` |
| `.Make` | Makefile, внутри `shell` |
| `.Just` | justfile, внутри `shell`, `python`, `typescript` |

## Цвета

Группы наследуются: `keyword.async` → `keyword`. Порядок поиска цвета: группа в языке → группа в `*` →
то же для родителя → тема. Настройка хранится в `prefs.syntax`, тема-зависимая — в `prefs.syntaxByTheme`.

Размеры в px, у каждого шрифта свой: `prefs.uiFontSize`, `fontSize`, `headingFontSize` (для `h1`, остальные уровни
пропорционально), `monoFontSize`.

Шрифты: основной — `prefs.fontMono` (и `fontUi`, `fontProse`, `fontHeading`), запасные по порядку —
`prefs.fontFallbacks`, например `{"fontMono": ["Noto Sans Mono"]}`.

## Языки

Язык определяется по имени файла. Пользователь может заменить его для шаблона: `prefs.languages`,
например `{"*.conf": "shell", "jenkinsfile": "java", "*.log": "text"}`. Шаблон — расширение, а для файлов
без расширения и для известных имён (`Dockerfile.dev`) — имя целиком в нижнем регистре.

Все языки описаны в `langs.blood`. Новый язык — одна запись в `languages()`: определение по имени, блоки
кода в Markdown, меню и настройки цветов берут её оттуда.

Свои слова: `prefs.words`, например `{"python": {"self cls": "variable.self"}, "*": {"logger": "constant"}}`.
Язык важнее `*`. Имя получает группу и её цвет, кроме строк и комментариев. Группа — известная или своя
внутри известной (`variable.self`); без своего цвета она берёт цвет родителя. Слова ищет хеш-таблица
(`words.blood`): ключевые слова языка, поверх них слова пользователя.

## Как добавить язык

1. Добавьте запись в `languages()` в `langs.blood`:

   ```blood
   Lang { id: "solidity", exts: "sol", block_open: "/*", block_close: "*/", words: "pragma contract interface library function returns mapping address public private external view pure event emit modifier require import" },
   ```

2. Если язык знает пакет `syntax`, хватит `engine: .Rich` и расширений. Поля описаны у `struct Lang`.
3. Запустите `just verify`. Тест `every language is reachable and no name is claimed twice` проверит имена и расширения.
4. Соберите программу: `just build`.

## Перенос строк

`prefs.wrap` — число символов в ряду, 0 — выключен. Длинную строку режет сервер (`wrap.blood`): после пробела,
а слово длиннее ряда — внутри. Все ряды одной высоты, поэтому список в браузере остаётся прежним. Отступ
повторяется. При копировании ряды одной строки склеиваются.

Цвет в строке с переносом — первые 64 KB (`COLORED`). Границы рядов более длинных строк хранит `Doc.long`.

Значение из запроса приводится к пределам от 20 до 1000 (`cols_of`, `wrap.blood`).

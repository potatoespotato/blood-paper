# paper: инструкция для агентов

Локальный просмотрщик Markdown и кода в браузере. Сервер на Blood, фронт — ES-модули в `web/`.
Главное свойство: объём работы зависит от размера экрана, а не от размера файла.

This is a Blood package (`package.blood` + `.blood` files).
Run `blood guide` for syntax/laws, `blood guide std` for typed stdlib signatures, and `blood guide list` for all topics.

## Команды

`blood` лежит в `~/.blood/bin` и может отсутствовать в `PATH`. `justfile` добавляет этот путь сам.
Для прямых вызовов: `export PATH="$HOME/.blood/bin:$PATH"`.

| Команда | Действие |
|---|---|
| `just verify` | все проверки; запускайте перед сдачей |
| `just check` | типы и владение (`blood check`) |
| `just test` | тесты Blood и Node |
| `just build` | обновить `assets.blood` и собрать `./paper` |
| `just dev PATH [флаги]` | запустить `./paper` с фронтом с диска; сначала нужен `just build` |
| `blood test -k TEXT` | тесты Blood по части имени |
| `node --test web/route.test.mjs` | один файл тестов фронта |

⚠️ `just build` заменяет `./paper`. Запущенный из этого файла сервер сам перейдёт на новую сборку.

## Где что менять

| Задача | Файлы | Документ |
|---|---|---|
| Эндпоинт, CLI, заголовки | `main.blood` | `docs/api.md` |
| Чтение файлов, страницы строк, проверка пути | `docs.blood` | `docs/architecture.md` |
| Живое обновление, смена сборки | `live.blood` | `docs/architecture.md` |
| Новый язык | `langs.blood` | `docs/specs/highlighting.md` |
| Раскраска, свои слова | `hl.blood`, `words.blood`, `text.blood` | `docs/specs/highlighting.md` |
| Цвет с середины файла, индекс блоков | `blocks.blood`, `anchors.blood`, `resume.blood` | `docs/specs/highlighting.md`, `docs/decisions/0010-block-index.md` |
| Логи | `log.blood` | `docs/specs/highlighting.md` |
| Правила подсветки, редактор блоков | `highlights.blood`, `web/rules.mjs` | `docs/specs/highlighting.md` |
| Фильтр строк, метки, цвет по выделению | `filter.blood`, `marks.blood`, `highlights.blood`, `web/filter.mjs`, `web/marks.mjs`, `web/tints.mjs` | `docs/specs/filter.md` |
| Перенос строк | `wrap.blood`, `web/vlist.mjs` | `docs/specs/highlighting.md` |
| Поиск, шаг по совпадениям | `search.blood`, `near.blood` | `docs/api.md` |
| Переход к определению | `defs.blood`, `scope.blood`, `web/def.mjs` | `docs/decisions/0013-definitions-by-name.md` |
| Объявления над фрагментом поиска | `scope.blood` | `docs/decisions/0011-scope-by-blocks.md` |
| Разворот minified-файлов | `pretty.blood`, `pretty_js.blood` | `docs/specs/minified.md` |
| Запуск, сон, последние папки | `wake.blood`, `memory.blood`, `scripts/install.sh` | `docs/specs/launch.md` |
| Место вкладки, показ файла | `web/state.mjs`, `web/view.mjs` | `docs/architecture.md` |
| Клавиши | `web/app.mjs`, `web/motions.mjs` | `README.md`, `README.ru.md` |
| Markdown | `markdown.blood` | `docs/architecture.md` |
| HTML-страницы и доверие | `html.blood` | `docs/specs/html.md` |
| Схемы: разбор и расстановка | `diagram.blood`, `scene.blood`, `layout.blood` и модули типов | `docs/specs/diagrams.md` |
| Схемы: рисование и линии | `web/diagram.mjs`, `web/route.mjs`, `web/straighten.mjs` | `docs/specs/diagrams.md` |
| Тексты интерфейса, перевод | `web/i18n.mjs` | `docs/decisions/0012-interface-language.md` |
| Темы, шрифты, настройки | `web/theme.mjs`, `web/settings.mjs`, `fonts.blood` | `docs/api.md`, раздел `prefs` |

## Правила

Всегда:
- открывайте файл по пути из запроса только через `inside()` (`docs.blood`); поиску хватает `stays_in()`, она не обращается к диску;
- экранируйте текст в HTML через `push_escaped` или `push_line` (`text.blood`);
- слушайте только `127.0.0.1`, проверяйте `Host` через `local_host` и не отвечайте другим сайтам;
- после правки в `web/` запускайте `just build`, иначе `assets.blood` устареет;
- меняйте документ в том же изменении, что и описанное в нём поведение.

Сначала спросите:
- новая зависимость;
- запись в файлы открытого проекта.

Никогда:
- не правьте `assets.blood` руками: его создаёт `scripts/assets.py`;
- не правьте `web/preact.mjs` руками: его создаёт `scripts/vendor.sh`;
- не выполняйте скрипты из HTML вне доверенных каталогов;
- не давайте HTML-странице origin самого `paper`;
- не меняйте каталог и процессы старого `paper-md`.

## Стиль

- Код и комментарии — на английском. Документация — на русском.
- `README.md` — на английском, `README.ru.md` — на русском. Меняйте оба.
- Текст интерфейса пишите по-английски через `t('…')`, русский перевод добавьте в `RU` (`web/i18n.mjs`).
- Комментарий объясняет причину или контракт, а не пересказывает код.
- Все модули Blood лежат в корне, в одном `namespace paper`. Тесты — рядом, в `*_tests.blood`.

## Готово, когда

1. `just verify` завершился с кодом 0.
2. На новое поведение есть тест (`docs/testing.md`).
3. Документ из таблицы выше соответствует коду.
4. Важное решение записано в `docs/decisions/`.

## Документы

- `docs/spec.md` — цель, границы, лимиты, критерии приёмки.
- `docs/architecture.md` — модули, поток запроса, инварианты.
- `docs/api.md` — HTTP, SSE, `prefs`.
- `docs/specs/` — поведение по областям.
- `docs/decisions/` — решения и их причины.
- `docs/testing.md` — тесты и фикстуры.

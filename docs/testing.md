# Тесты

```bash
just verify                      # всё перед сдачей
blood test -k "own words"        # тесты Blood по части имени
node --test web/route.test.mjs   # один файл фронта
```

`just verify` не собирает `./paper` и не проверяет страницу в браузере. Видимую правку посмотрите через `just dev`.

## Что чем покрыто

| Область | Тесты |
|---|---|
| Подсветка | `hl_tests.blood` |
| Индекс блоков, цвет с середины файла | `blocks_tests.blood`, `search_tests.blood` |
| Языки и имена файлов | `langs_tests.blood` |
| Свои слова | `words_tests.blood` |
| Части строки лога | `log_tests.blood` |
| Правила подсветки, блоки из образца | `highlights_tests.blood`, `web/rules.test.mjs` |
| Цвет по выделению | `highlights_tests.blood`, `web/tints.test.mjs` |
| Метки строк | `marks_tests.blood`, `web/marks.test.mjs` |
| Фильтр строк | `filter_tests.blood`, `web/filter.test.mjs` |
| Перенос | `wrap_tests.blood` |
| Поиск, путь вне папки, `Host` | `search_tests.blood` |
| Объявления вокруг совпадения | `scope_tests.blood` |
| Переход к определению | `defs_tests.blood`, `web/def.test.mjs` |
| Шаг по совпадениям и отметки в рядах | `near_tests.blood` |
| Разворот JSON и JavaScript, два вида файла | `pretty_tests.blood`, `pretty_js_tests.blood` |
| Последние папки, адрес страницы | `memory_tests.blood` |
| Сон и запуск через systemd | `wake_tests.blood` |
| Доверие к HTML | `html_tests.blood` |
| Шрифты | `fonts_tests.blood` |
| Графы, классы, состояния, ER, последовательности | `diagram_tests.blood` |
| Остальные типы схем | `scene_tests.blood` |
| Виртуальный скролл | `web/geometry.test.mjs` |
| CSS подсветки и правил, шрифты, размеры, доверие в браузере | `web/theme.test.mjs` |
| Место вкладки, история, дерево файлов, выбор папки | `web/state.test.mjs` |
| Клавиши движения, номер строки | `web/motions.test.mjs` |
| Язык интерфейса, полнота перевода | `web/i18n.test.mjs` |
| Прокрутка за поля | `web/drag.test.mjs` |
| Прокладка линий | `web/route.test.mjs` |
| Рисование и перетаскивание схем | `web/graph.test.mjs`, `web/diagram.test.mjs` |
| Блоки расступаются, вид блока, размер | `web/push.test.mjs`, `web/slime.test.mjs`, `web/resize.test.mjs` |

Тестов нет у HTTP-ответов целиком, `live.blood`, `web/app.mjs`, `web/view.mjs` и `web/search.mjs`.
У `web/vlist.mjs`, `web/settings.mjs` и `web/folders.mjs` проверены только отдельные функции.
При правке в них проверьте поведение на запущенной программе.

## Проверка сервера вручную

Свои `XDG_CONFIG_HOME` и `XDG_STATE_HOME` нужны, чтобы не изменить настройки и последние папки пользователя.

```bash
XDG_CONFIG_HOME="$(mktemp -d)" XDG_STATE_HOME="$(mktemp -d)" ./paper . --no-open --port 7990
curl -sG http://127.0.0.1:7990/api/open --data-urlencode "root=$PWD" -d p=README.md
```

## Соглашения

- Тест, который сверяет тексты интерфейса, сам задаёт `language.value`.
- Имя теста — утверждение о поведении: `own words win in the generic lexer`.
- Для разборщиков есть тесты на испорченный текст. Новый разборщик добавьте в них: сервер не должен падать от файла.
- `web/graph.test.mjs` заменяет браузер маленьким классом `Element`. Если коду нужен новый метод DOM, добавьте его туда.

## Фикстуры

`fixtures/*.json` — расставленные сервером схемы: JSON структуры `Diagram` из атрибута `data-diagram`.
Их читают `web/graph.test.mjs` и `web/route.test.mjs`. Исходный текст Mermaid для них не сохранён.

После изменения `Diagram`, `Node`, `Edge` или `Group` обновите фикстуры. Чтобы получить JSON, откройте файл `.mmd`
через `/api/md?root=…&p=…&part=0` и раскодируйте атрибут `data-diagram`.

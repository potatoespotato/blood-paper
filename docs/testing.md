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
| Языки и имена файлов | `langs_tests.blood` |
| Свои слова | `words_tests.blood` |
| Перенос | `wrap_tests.blood` |
| Поиск, путь вне корня, `Host` | `search_tests.blood` |
| Доверие к HTML | `html_tests.blood` |
| Шрифты | `fonts_tests.blood` |
| Графы, классы, состояния, ER, последовательности | `diagram_tests.blood` |
| Остальные типы схем | `scene_tests.blood` |
| Виртуальный скролл | `web/geometry.test.mjs` |
| CSS подсветки, шрифты, доверие в браузере | `web/theme.test.mjs` |
| Прокладка линий | `web/route.test.mjs` |
| Рисование и перетаскивание схем | `web/graph.test.mjs`, `web/diagram.test.mjs` |
| Блоки расступаются, вид блока, размер | `web/push.test.mjs`, `web/slime.test.mjs`, `web/resize.test.mjs` |

Тестов нет у HTTP-ответов целиком, `live.blood`, `web/app.mjs`, `web/vlist.mjs` и `web/settings.mjs`.
При правке в них проверьте поведение на запущенной программе.

## Проверка сервера вручную

Свой `XDG_CONFIG_HOME` нужен, чтобы не изменить настройки пользователя.

```bash
XDG_CONFIG_HOME="$(mktemp -d)" ./paper . --no-open --port 7990
curl -s 'http://127.0.0.1:7990/api/open?p=README.md'
```

## Соглашения

- Имя теста — утверждение о поведении: `own words win in the generic lexer`.
- Для разборщиков есть тесты на испорченный текст. Новый разборщик добавьте в них: сервер не должен падать от файла.
- `web/graph.test.mjs` заменяет браузер маленьким классом `Element`. Если коду нужен новый метод DOM, добавьте его туда.

## Фикстуры

`fixtures/*.json` — расставленные сервером схемы: JSON структуры `Diagram` из атрибута `data-diagram`.
Их читают `web/graph.test.mjs` и `web/route.test.mjs`. Исходный текст Mermaid для них не сохранён.

После изменения `Diagram`, `Node`, `Edge` или `Group` обновите фикстуры. Чтобы получить JSON, откройте файл `.mmd`
через `/api/md?p=…&part=0` и раскодируйте атрибут `data-diagram`.

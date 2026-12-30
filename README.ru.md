# paper (Blood)

[English](README.md)

Просмотрщик Markdown и кода в браузере. Большие файлы открываются сразу: в странице есть только видимые строки.
Логи раскрашены, а свои правила подсветки собираются из блоков по строке-образцу: кнопка «+ правило» внизу окна.
Показывает также схемы Mermaid, HTML-страницы и картинки. Работает локально и слушает только `127.0.0.1`.

## Как это выглядит

Markdown с оглавлением, схемой и кодом:

![Markdown](docs/screenshots/ru/markdown.png)

Лог в тёмной теме: фильтр оставил строки с `payments` и по две соседние:

![Лог с фильтром](docs/screenshots/ru/log.png)

Поиск по проекту:

![Поиск по проекту](docs/screenshots/ru/search.png)

### Схемы Mermaid

Это часть типов. Полный список — в [docs/specs/diagrams.md](docs/specs/diagrams.md).

| `flowchart` | `erDiagram` |
|:---:|:---:|
| ![flowchart](docs/screenshots/ru/flowchart.png) | ![erDiagram](docs/screenshots/ru/er.png) |

| `sequenceDiagram` | `sankey` |
|:---:|:---:|
| ![sequenceDiagram](docs/screenshots/ru/sequence.png) | ![sankey](docs/screenshots/ru/sankey.png) |

| `gitGraph` | `architecture` |
|:---:|:---:|
| ![gitGraph](docs/screenshots/ru/git.png) | ![architecture](docs/screenshots/ru/architecture.png) |

| `gantt` | `mindmap` |
|:---:|:---:|
| ![gantt](docs/screenshots/ru/gantt.png) | ![mindmap](docs/screenshots/ru/mindmap.png) |

## Сборка

Нужны Blood 0.0.27 в `~/.blood/bin`, Python 3 и `just`. Для тестов фронта нужен Node.js.

```bash
just build                # собрать ./paper
```

## Запуск

```bash
./paper PATH              # открыть папку или файл
./paper                   # открыть последнюю папку
scripts/install.sh        # ярлык «Paper» в меню и запуск по требованию; --remove убирает
./paper PATH --no-open --port 7410
```

Без `--port` программа берёт порт 7410 или следующий свободный. Если `paper` уже работает, страница откроется в нём.
Браузер открывает `xdg-open`, список шрифтов даёт `fc-list`.

| Клавиши | Действие |
|---|---|
| `Ctrl+Shift+F` | поиск по проекту |
| `Ctrl+F` | поиск в открытом файле кода |
| `F3`, `Shift+F3` | следующее и предыдущее совпадение в открытом файле кода |
| `Ctrl+G` | перейти к строке кода по номеру |
| `Ctrl+P` | файл по имени |
| `Ctrl+O` | другая папка |
| `Ctrl+B` | показать или скрыть файлы |
| `,` | настройки |

Мышью: потяните вверх или вниз поле слева или справа от текста. При ширине «full» у кода полей нет, у Markdown остаются узкие полосы.

Клавиши движения, как в Vim. Число перед клавишей повторяет её: `10j`. В полях ввода они не действуют.

| Клавиши | Действие |
|---|---|
| `j`, `k` | на строку вниз, вверх |
| `Ctrl+D`, `Ctrl+U` | на пол-экрана вниз, вверх |
| `gg`, `G` | в начало, в конец |
| `1500G`, `1500gg` | к строке 1500, только в коде |
| `/` | поиск в открытом файле кода |
| `n`, `N` | то же, что `F3` и `Shift+F3` |

В коде и логах:

| Клавиши | Действие |
|---|---|
| `f` | показать только нужные строки; ещё раз — весь файл |
| `c`, `C` | выделить цветом все места выбранного текста; убрать все цвета |
| `Ctrl` + щелчок по имени | перейти туда, где оно объявлено; если мест несколько — список |
| `gd` | то же для выделенного имени |
| `m` или щелчок по номеру строки | поставить или убрать метку |
| `F2`, `Shift+F2` | следующая и предыдущая метка |

Интерфейс на русском или английском — как в браузере. Другой язык выберите в настройках.

Настройки: `~/.config/paper-md-blood/prefs.json`. Ключи описаны в [docs/api.md](docs/api.md).
Последние папки: `~/.local/state/paper-md-blood/state.json`, метки строк — `marks.json` рядом.

После установки сервер спит, пока нет открытых страниц, и просыпается сам. Время — в настройках.

## Разработка

```bash
just dev .                # фронт с диска: правки видны сразу
just verify               # все проверки
```

Перезапускать `paper` после сборки не нужно: он сам переходит на новый бинарь, а страница обновляется.

| Документ | Содержание |
|---|---|
| [AGENTS.md](AGENTS.md) | правила работы и карта кода |
| [docs/spec.md](docs/spec.md) | цель, границы, лимиты |
| [docs/architecture.md](docs/architecture.md) | модули и поток запроса |
| [docs/api.md](docs/api.md) | HTTP, SSE, настройки |
| [docs/specs/launch.md](docs/specs/launch.md) | запуск, установка, сон, последние папки |
| [docs/specs/highlighting.md](docs/specs/highlighting.md) | подсветка, перенос, как добавить язык |
| [docs/specs/filter.md](docs/specs/filter.md) | цвет по выделению, метки, фильтр строк |
| [docs/specs/minified.md](docs/specs/minified.md) | разворот minified JSON и JavaScript |
| [docs/specs/diagrams.md](docs/specs/diagrams.md) | схемы |
| [docs/specs/html.md](docs/specs/html.md) | HTML-страницы и доверие |
| [docs/testing.md](docs/testing.md) | тесты |
| [docs/decisions/](docs/decisions/README.md) | решения и причины |

# paper (Blood)

Просмотрщик Markdown и кода в браузере. Большие файлы открываются сразу: в странице есть только видимые строки.
Показывает также схемы Mermaid, HTML-страницы и картинки. Работает локально и слушает только `127.0.0.1`.

## Сборка

Нужны Blood 0.0.22 в `~/.blood/bin`, Python 3 и `just`. Для тестов фронта нужен Node.js.

```bash
just build                # собрать ./paper
```

## Запуск

```bash
./paper PATH              # открыть папку или файл
./paper PATH --no-open --port 7410
```

Без `--port` программа берёт первый свободный порт, начиная с 7410.
Браузер открывает `xdg-open`, список шрифтов даёт `fc-list`.

| Клавиши | Действие |
|---|---|
| `Ctrl+Shift+F` | поиск по проекту |
| `Ctrl+F` | поиск в открытом файле кода |
| `Ctrl+P` | файл по имени |
| `Ctrl+B` | показать или скрыть файлы |
| `,` | настройки |

Настройки: `~/.config/paper-md-blood/prefs.json`. Ключи описаны в [docs/api.md](docs/api.md).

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
| [docs/specs/highlighting.md](docs/specs/highlighting.md) | подсветка, перенос, как добавить язык |
| [docs/specs/diagrams.md](docs/specs/diagrams.md) | схемы |
| [docs/specs/html.md](docs/specs/html.md) | HTML-страницы и доверие |
| [docs/testing.md](docs/testing.md) | тесты |
| [docs/decisions/](docs/decisions/README.md) | решения и причины |

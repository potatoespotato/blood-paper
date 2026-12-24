# paper (Blood)

Просмотрщик Markdown и кода в браузере. Большие файлы открываются сразу: в странице есть только видимые строки.

```bash
scripts/build.sh          # собрать ./paper
./paper PATH              # открыть папку или файл
./paper PATH --no-open --port 7410
PAPER_WEB=web ./paper .   # брать фронт с диска: правки видны сразу
blood test && node --test web/*.test.mjs
```

| Клавиши | Действие |
|---|---|
| `Ctrl+Shift+F` | поиск по проекту |
| `Ctrl+F` | поиск в открытом файле кода |
| `Ctrl+P` | файл по имени |
| `Ctrl+B` | показать или скрыть файлы |
| `,` | настройки |

Настройки: `~/.config/paper-md-blood/prefs.json`. Спецификация: `docs/spec.md`.

Перезапускать `paper` после сборки не нужно: он сам переходит на новый бинарь, а страница обновляется.

## Как добавить язык

Добавьте запись в `languages()` в `langs.blood` и пересоберите:

```blood
Lang { id: "solidity", exts: "sol", block_open: "/*", block_close: "*/", words: "pragma contract interface library function returns mapping address public private external view pure event emit modifier require import" },
```

Поля описаны там же. Если язык знает пакет `syntax`, хватит `engine: .Rich` и расширений. Тест
`every language is reachable` проверит, что имена и расширения не пересекаются.

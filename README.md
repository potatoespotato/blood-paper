# paper (Blood)

[Русский](README.ru.md)

A viewer for Markdown and code in the browser. Large files open at once: the page holds only the lines you can see.
Logs are colored, and you can build your own highlighting rules out of blocks from a sample line: the “+ rule” button at the bottom of the window.
It also shows Mermaid diagrams, HTML pages and pictures. It works locally and listens only on `127.0.0.1`.

## What it looks like

Markdown with a table of contents, a diagram and code:

![Markdown](docs/screenshots/en/markdown.png)

A log in the dark theme: the filter has left the lines with `payments` and two lines around each:

![A log with a filter](docs/screenshots/en/log.png)

Search in the project:

![Search in the project](docs/screenshots/en/search.png)

### Mermaid diagrams

These are some of the types. The full list is in [docs/specs/diagrams.md](docs/specs/diagrams.md).

| `flowchart` | `erDiagram` |
|:---:|:---:|
| ![flowchart](docs/screenshots/en/flowchart.png) | ![erDiagram](docs/screenshots/en/er.png) |

| `sequenceDiagram` | `sankey` |
|:---:|:---:|
| ![sequenceDiagram](docs/screenshots/en/sequence.png) | ![sankey](docs/screenshots/en/sankey.png) |

| `gitGraph` | `architecture` |
|:---:|:---:|
| ![gitGraph](docs/screenshots/en/git.png) | ![architecture](docs/screenshots/en/architecture.png) |

| `gantt` | `mindmap` |
|:---:|:---:|
| ![gantt](docs/screenshots/en/gantt.png) | ![mindmap](docs/screenshots/en/mindmap.png) |

## Building

You need Blood 0.0.22 in `~/.blood/bin`, Python 3 and `just`. The frontend tests need Node.js.

```bash
just build                # build ./paper
```

## Running

```bash
./paper PATH              # open a folder or a file
./paper                   # open the last folder
scripts/install.sh        # a “Paper” menu entry and start on demand; --remove takes it away
./paper PATH --no-open --port 7410
```

Without `--port` the program takes port 7410 or the next free one. If `paper` is already running, the page opens in it.
`xdg-open` opens the browser, `fc-list` gives the list of fonts.

| Keys | Action |
|---|---|
| `Ctrl+Shift+F` | search in the project |
| `Ctrl+F` | search in the open code file |
| `F3`, `Shift+F3` | next and previous match in the open code file |
| `Ctrl+G` | go to a line of code by its number |
| `Ctrl+P` | a file by name |
| `Ctrl+O` | another folder |
| `Ctrl+B` | show or hide the files |
| `,` | settings |

With the mouse: pull the margin to the left or right of the text up or down. At the “full” width code has no margins, and Markdown keeps narrow strips.

Motion keys work as in Vim. A number before a key repeats it: `10j`. They do nothing in input fields.

| Keys | Action |
|---|---|
| `j`, `k` | a line down, up |
| `Ctrl+D`, `Ctrl+U` | half a screen down, up |
| `gg`, `G` | to the start, to the end |
| `1500G`, `1500gg` | to line 1500, only in code |
| `/` | search in the open code file |
| `n`, `N` | the same as `F3` and `Shift+F3` |

In code and logs:

| Keys | Action |
|---|---|
| `f` | show only the lines you need; once more for the whole file |
| `c`, `C` | color all places of the selected text; remove all colors |
| `Ctrl` + click on a name | go to where it is declared; a list when there are several places |
| `gd` | the same for the selected name |
| `m` or a click on a line number | set or remove a mark |
| `F2`, `Shift+F2` | next and previous mark |

The interface is in English or Russian, as in the browser. Choose the other language in the settings.

Settings: `~/.config/paper-md-blood/prefs.json`. The keys are described in [docs/api.md](docs/api.md).
Last folders: `~/.local/state/paper-md-blood/state.json`; the line marks are in `marks.json` next to it.

Once installed, the server sleeps while no page is open and wakes up by itself. The time is in the settings.

## Development

```bash
just dev .                # the frontend from disk: edits show at once
just verify               # all checks
```

You do not have to restart `paper` after a build: it moves to the new binary by itself, and the page reloads.

The documents are in Russian.

| Document | Contents |
|---|---|
| [AGENTS.md](AGENTS.md) | working rules and a map of the code |
| [docs/spec.md](docs/spec.md) | goal, bounds, limits |
| [docs/architecture.md](docs/architecture.md) | modules and the path of a request |
| [docs/api.md](docs/api.md) | HTTP, SSE, settings |
| [docs/specs/launch.md](docs/specs/launch.md) | starting, installing, sleep, last folders |
| [docs/specs/highlighting.md](docs/specs/highlighting.md) | highlighting, wrapping, how to add a language |
| [docs/specs/filter.md](docs/specs/filter.md) | colors by selection, marks, the line filter |
| [docs/specs/minified.md](docs/specs/minified.md) | laying out minified JSON and JavaScript |
| [docs/specs/diagrams.md](docs/specs/diagrams.md) | diagrams |
| [docs/specs/html.md](docs/specs/html.md) | HTML pages and trust |
| [docs/testing.md](docs/testing.md) | tests |
| [docs/decisions/](docs/decisions/README.md) | decisions and their reasons |

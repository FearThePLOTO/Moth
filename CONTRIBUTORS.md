# Contributors

Moth is the MIPS assembler, debugger, and desktop IDE in this repo. This page is
the setup and workflow for people changing the code.

## One-time setup

You need git and [mise](https://mise.jdx.dev). mise installs the pinned Python,
Node, pnpm, and uv, so you do not install those yourself.

Linux and macOS:

```sh
curl -fsSL https://mise.run | sh
```

Windows PowerShell:

```powershell
irm https://mise.run/powershell | iex
```

Then:

```sh
git clone https://github.com/FearThePLOTO/Moth.git
cd Moth
mise trust
mise run setup
```

`mise run setup` installs the tools, the Python packages, and the web packages.

The desktop window needs the Qt system libraries. On Debian and Ubuntu:

```sh
mise run setup:system
```

It runs apt-get and asks for your sudo password. On other distros install the Qt
WebEngine runtime with your package manager. Windows and macOS need nothing
extra; Windows 10 and 11 already ship WebView2.

## Commands

| Command | What it does |
| --- | --- |
| `mise run run` | Build the UI and open the app |
| `mise run check` | Everything CI checks before a merge |
| `mise run test` | Python tests |
| `mise run lint` | Ruff check and format check |
| `mise run web` | Build and lint the UI |
| `mise run smoke` | Open the real window and verify it rendered |
| `mise run package` | Standalone folder in `dist/MothIDE` |
| `mise tasks ls` | List every task |

Run `mise run check` before you push.

If mise is not an option, the manual route still works: create a venv,
`pip install -e ".[dev,ui]"`, and `pnpm --dir web install`. CI uses mise, so the
mise route is the one that is tested.

## Layout

- `src/moth/` is the engine and the desktop shell. Keep it free of UI code.
- `web/` is the React and Monaco front end.
- `tests/` holds the pytest suite and the lab fixtures.

The UI talks to the engine only inside the desktop shell. Opening
`web/dist/index.html` in a browser shows the layout but no machine.

Build output (`web/dist`, `dist`, `.venv`) is generated and not committed.

## Tests

Add a test for every behavior you change. Assembler fixtures live in
`tests/fixtures/`. The desktop API is tested in `tests/test_desktop_api.py`
without opening a window.

## Style

- Python: Ruff, 100 columns, formatted with `ruff format`.
- TypeScript: oxlint, and the build runs `tsc -b`.
- Keep the core front-end independent. The CLI must keep working.

## Branches

Keep one writer per area. Open a small pull request against `main`, request a
review from [@FearThePLOTO](https://github.com/FearThePLOTO), and make sure CI is
green. He merges.

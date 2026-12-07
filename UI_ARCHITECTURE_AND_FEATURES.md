# Moth IDE — UI work summary

The interface started as a web page with fake data (PR 1), just to fix the
layout. It is now a desktop app connected directly to the Python engine —
there is no server and no port involved.

## How it fits together

The UI and the engine live in the same desktop process — there is **no
server and no port**. The user interface (React/Monaco) sends commands
down to the Python engine (`MothApi` via pywebview), and the engine
answers with JSON snapshots (registers, PC, memory, trace, output) that
flow back up into the Zustand store and redraw only the panels that
changed.

```text
USER ACTIONS
   (clicks, keys, typing)
        │
        ▼
┌─────────────────────────────┐
│ React UI                    │
│ editor · panels · terminal  │
│ menus · settings · tabs     │
└───────────────┬─────────────┘
                │ method calls
                │ run, step, lint,
                │ assemble, etc.
                ▼
┌─────────────────────────────┐
│ mothBridge.ts (typed client)│
│ window.pywebview.api → JSON │
└───────────────┬─────────────┘
                │
                ▼
┌─────────────────────────────┐
│ MothApi (Python)            │
│ bridge methods              │
└───────────────┬─────────────┘
                │
                ▼
┌─────────────────────────────┐
│ Engine                      │
│ Assembler · Debugger ·      │
│ Interpreter                 │
└───────────────┬─────────────┘
                │
                │ snapshots:
                │ registers · pc ·
                │ memory · trace ·
                │ output
                │ (polled every 80ms)
                │   during runs)
                ▼
        Zustand store
        (updates editor,
         registers panel,
         memory panel,
         terminal lines)
```

**Side paths (dashed conceptually):**

```
typing  ────────► live lint ──► MothApi
                (no session state change)

open/save ───► Tk dialog subprocess ──► chosen path (UTF-8)
```

The UI never runs anything by itself. Every button either changes local
screen state or sends a call down to Python, and Python answers with a
snapshot that the store applies to the screen.

The UI never runs anything by itself. Every button either changes local
screen state or sends a call down to Python, and Python answers with a
snapshot that the store applies to the screen.

## How the connection works

Python opens the window with pywebview and passes a `MothApi` instance
into it, which the page receives as `window.pywebview.api`. That class
exposes what the UI needs — assemble, lint, step / step into / step out /
step over, run, run to line, stop, reset, submit input, toggle
breakpoint, and the file dialogs — and every call returns JSON.

On the web side, `mothBridge.ts` wraps those calls so the rest of the app
never deals with raw JSON. All screen state lives in one Zustand store
(`useMothStore`): current file and tabs, registers, memory, PC,
breakpoints, terminal lines, and settings. Panels subscribe to the slices
they need, so a snapshot from Python only redraws what changed.

Three behaviors are worth knowing:

- **Long runs happen on a thread.** Run starts the program in a
  background Python thread; the web side polls the state every 80ms
  until it stops. That is also what makes Stop responsive.
- **Interactive input is a pause, not an error.** When a program reads a
  value and none is queued, execution stops at that syscall, the terminal
  shows an input box, and the typed value is queued and the syscall
  retried. Non-numeric input for a read-integer is rejected in the
  terminal and the program keeps waiting.
- **File dialogs run in a separate process.** pywebview's own dialogs
  hang on the thread that serves the bridge, so open/save goes through a
  tiny Tk helper that prints the chosen path (UTF-8, so Arabic folder
  names survive).

Two smaller points: the store caches the last assembled source and
inputs, so Run/Step only re-assemble when something actually changed;
and linting goes through the same assembler on a separate path (debounced
while typing), so it never disturbs a running session.

## The editor

Monaco with our own MIPS language. The instruction/register/directive
lists the editor uses are generated from the engine itself
(`moth.language` → `isa.generated.json`), and the test suite fails if the
two drift apart — so completion, hover, and highlighting can never offer
syntax the assembler would reject. On top of plain editing we get live
linting, Go to Definition / Find References for labels, signature help,
an outline, and Format Document.

## What you can do in the app

- **Run and debug:** assemble, run, run without debugging, run to cursor,
  step over/into/out, stop, restart, breakpoints from the gutter, F9, or
  the toolbar.
- **Inspect:** grouped registers (changed values highlighted, click to
  copy), memory in `.data`/`.text`/`.stack` segments with jump-to
  `$sp`/`$pc`/`$gp` and go-to-address, and a machine-code view tying each
  line to its word.
- **Terminal:** three tabs with separate jobs — program output and input
  (your input echoed as `<` lines), Problems (clickable diagnostics), and
  the debug console (execution trace). Any tab can be copied.
- **Files and projects:** explorer with create/rename/delete, multiple
  tabs, open/save/save-as/save-all, project folders, and the whole
  session (files, layout, settings) restored on the next launch.
- **Look and feel:** one command registry (34 commands) drives menus,
  toolbar buttons, and shortcuts; Dark and Light themes included.

## Packaging and status

Vite builds the web app with relative paths; PyInstaller packs it with
the engine into `dist/MothIDE-windows.zip`. Fonts are self-hosted, so the
app works fully offline. The automated suite (698 tests), lint/format
checks, and a clean executable build all pass — details in
`TEST_SUMMARY.md`.

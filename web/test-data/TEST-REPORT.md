# Web UI Test Report — Fake Data Verification (PR 1)

Scope: Web UI with fake/demo data only (per team plan: UI layouts + buttons +
fake data first, real Moth backend wiring in a follow-up PR).

## Test data

- `fake-data.json` — generated from the app's own demo sources
  (`web/src/lib/demoSimulator.ts`, `web/src/data/sampleProgram.ts`), so the
  expected values below always match what the UI demo uses.
- `demo.asm` — the sample MIPS program the fake data belongs to
  (`main.asm` content used by the demo).

## Automated checks

| Check | Command | Result |
|---|---|---|
| Web build | `pnpm run build` (in `web/`) | PASS (`✓ built`) |
| Web lint | `pnpm lint` (oxlint) | PASS with 3 style warnings, no errors |
| Python core tests | `py -m pytest -q --ignore=tests/test_ui.py` | PASS (100%, no failures) |
| Fake-data consistency | `node web/test-data/verify-fake-data.mjs` | PASS (18 checks: steps cumulative registers, memory decode, search counts, outline lines) |
| Dev server | `http://localhost:5173/` | HTTP 200 |

## In-browser verification (fake data)

Verified live in the running app (dev server), expected = `fake-data.json`:

| # | Check | Expected | Observed | Result |
|---|---|---|---|---|
| 1 | Startup state | Code area only; no Explorer/Run&Debug/Registers visible | ✓ matches | PASS |
| 2 | Banner image | GitHub banner (`/moth-banner.gif`) loaded | Loaded, natural width 960px | PASS |
| 3 | Run & Debug toggle (Bug icon) | Run & Debug only, no Registers content | Run & Debug shown, Registers hidden | PASS |
| 4 | Registers toggle (Cpu icon) | Both sections stacked | Both visible, `$t9` present | PASS |
| 5 | Toggle Run & Debug off | Registers remains, Run & Debug gone | ✓ matches | PASS |
| 6 | Code Outline | `.data :1`, `msg :2`, `.text :4`, `main :5`, `main :6` | Exactly those 5 items | PASS |
| 7 | Search `li` (case-insensitive) | 3 results in 2 files (from `fake-data.json`) | "3 results in 2 files" | PASS |
| 8 | Help (`F1`) | Shortcuts window with File/Edit/View/Run/Debug/Help groups, `F5`, `Ctrl+=` | ✓ matches | PASS |
| 9 | Zoom `Ctrl+=` then `Ctrl+0` | fontSize 15 → 16 → 15 (persisted) | 16 saved, then 15 restored | PASS |
| 10 | Step Over ×1 (demo) | `$v0 = 0x00000004`, `PC = 0x00400004`, STEP 1, `li $v0, 4` | ✓ matches exactly | PASS |
| 11 | View → Toggle Word Wrap | `wordWrap: true` persisted | ✓ matches | PASS |

Notes:
- Demo registers/memory are **fake data by design** (PR 1 scope): they are the
  hand-written expected values for `demo.asm` only, and do not read edited code.
  Memory stays at `initialMemory` through the whole demo run.
- Panel divider dragging (min sizes, cover/collapse, edge strips) was verified
  interactively during development; it needs a physical mouse drag to re-check
  and is not covered by the scripted checks above.

## How to reproduce

```powershell
# Web UI (Windows or Linux)
cd web
pnpm install
pnpm dev            # http://localhost:5173/
pnpm run build      # production build check

# Python core (existing CI suite)
$env:PYTHONPATH="$PWD\src"   # PowerShell
python -m pytest -q --ignore=tests/test_ui.py
```

CI addition for PR 1 (prepared in `.github/workflows/ci.yml`, pending leader
merge): a `web` job on `ubuntu-latest` + `windows-latest` running
`pnpm install --frozen-lockfile`, `pnpm run build`, and `pnpm run lint`
in the `web/` directory, so the UI is verified on both operating systems
before merge. The YAML was validated locally (jobs: test, ui, lint, web).

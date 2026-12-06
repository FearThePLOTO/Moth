"""Desktop shell for the Moth web UI using pywebview.

Uses the operating system's own web view (WebView2/Edge on Windows,
WebKitGTK on Linux, WKWebView on macOS) instead of bundling Chromium.
The React UI in ``web/dist`` talks to the Moth assembler/debugger directly
through pywebview's JavaScript API (``window.pywebview.api``) - no HTTP
server and no ports. Run with::

    python -m moth.desktop

Build the frontend first (`pnpm --dir web run build`) so `web/dist` exists.
"""

from __future__ import annotations

import json
import sys
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from moth.asm import assemble
from moth.debugger import Debugger
from moth.interpreter import Interpreter
from moth.registers import REGISTER_NAME_TO_NUMBER
from moth.state import State

REPO_ROOT = Path(__file__).resolve().parents[2]
DIST_DIR = REPO_ROOT / "web" / "dist"
MAX_TRACE_LINES = 1000

REGISTER_ORDER = [
    "$zero",
    "$at",
    "$v0",
    "$v1",
    "$a0",
    "$a1",
    "$a2",
    "$a3",
    *[f"$t{i}" for i in range(10)],
    *[f"$s{i}" for i in range(8)],
    "$gp",
    "$sp",
    "$fp",
    "$ra",
    "$k0",
    "$k1",
]


class MothApi:
    """Exposed to JavaScript as ``window.pywebview.api``."""

    def __init__(self) -> None:
        self._debugger: Debugger | None = None
        self._lock = threading.Lock()
        self._trace: list[str] = []

    # -- state snapshot -------------------------------------------------
    def _snapshot(self, status: str = "ready", error: str | None = None, steps: int = 0) -> dict:
        dbg = self._debugger
        if dbg is None:
            return {
                "status": "no-program",
                "registers": {},
                "pc": 0,
                "hi": 0,
                "lo": 0,
                "line": None,
                "output": "",
                "halted": False,
                "error": error,
                "steps": 0,
                "breakpoints": [],
                "memory": [],
                "trace": [],
            }
        registers = {
            name: dbg.state.read_reg(REGISTER_NAME_TO_NUMBER[name])
            for name in REGISTER_ORDER
            if name in REGISTER_NAME_TO_NUMBER
        }
        return {
            "status": status,
            "registers": registers,
            "pc": dbg.pc,
            "hi": dbg.state.hi,
            "lo": dbg.state.lo,
            "line": dbg.current_line,
            "output": dbg.output,
            "halted": dbg.halted,
            "error": error,
            "steps": steps,
            "breakpoints": sorted(dbg.breakpoints),
            "memory": self._memory_rows(dbg),
            "trace": list(self._trace),
        }

    @staticmethod
    def _memory_rows(dbg: Debugger) -> list[dict]:
        rows: list[dict] = []
        seen: set[int] = set()
        for addr in sorted(dbg.program.data.keys()):
            row_addr = addr - (addr % 4)
            if row_addr in seen:
                continue
            seen.add(row_addr)
            values = []
            for offset in range(4):
                try:
                    values.append(dbg.state.memory.read_byte(row_addr + offset))
                except Exception:
                    values.append(0)
            rows.append({"address": row_addr, "bytes": values})
        return rows

    @contextmanager
    def _tracing(self, dbg: Debugger) -> Iterator[None]:
        """Record one terminal line per executed instruction while running.

        The trace is capped so a program that runs to the step limit cannot
        flood the UI with a million lines; a truncation marker is appended.
        """
        self._trace = []
        interpreter = dbg.interpreter
        original_step = interpreter.step
        by_address = {i.address: i for i in dbg.program.instructions}
        truncated = False

        def recording_step(*args, **kwargs):
            nonlocal truncated
            instruction = by_address.get(dbg.pc)
            if instruction is not None:
                if len(self._trace) < MAX_TRACE_LINES:
                    self._trace.append(f"[0x{dbg.pc:08x}] {instruction.text}")
                elif not truncated:
                    self._trace.append("... (trace truncated)")
                    truncated = True
            return original_step(*args, **kwargs)

        interpreter.step = recording_step  # type: ignore[method-assign]
        try:
            yield
        finally:
            interpreter.step = original_step  # type: ignore[method-assign]

    # -- API called from JavaScript (returns JSON strings) ---------------
    def assemble(self, source: str) -> str:
        with self._lock:
            self._trace = []
            try:
                program = assemble(source)
            except Exception as exc:
                return json.dumps(
                    {
                        "errors": [{"line": 0, "column": 0, "message": str(exc)}],
                        "instructions": [],
                        "state": self._snapshot("error"),
                    }
                )
            errors = [
                {"line": e.line, "column": e.column, "message": e.message} for e in program.errors
            ]
            if errors:
                self._debugger = None
                return json.dumps({"errors": errors, "instructions": [], "state": self._snapshot()})
            self._debugger = Debugger(Interpreter(program, State()))
            instructions = [
                {"address": i.address, "line": i.line, "text": i.text, "word": i.word}
                for i in program.instructions
            ]
            return json.dumps(
                {
                    "errors": [],
                    "instructions": instructions,
                    "state": self._snapshot(),
                }
            )

    def reset(self) -> str:
        with self._lock:
            self._trace = []
            if self._debugger is not None:
                self._debugger.reset()
            return json.dumps(self._snapshot())

    def step(self) -> str:
        with self._lock:
            dbg = self._debugger
            if dbg is None:
                return json.dumps(self._snapshot())
            with self._tracing(dbg):
                event = dbg.step()
            error = str(event.error) if event.error is not None else None
            return json.dumps(self._snapshot(event.reason, error, event.steps))

    def stepOver(self) -> str:
        with self._lock:
            dbg = self._debugger
            if dbg is None:
                return json.dumps(self._snapshot())
            with self._tracing(dbg):
                event = dbg.step_over()
            error = str(event.error) if event.error is not None else None
            return json.dumps(self._snapshot(event.reason, error, event.steps))

    def run(self) -> str:
        with self._lock:
            dbg = self._debugger
            if dbg is None:
                return json.dumps(self._snapshot())
            with self._tracing(dbg):
                event = dbg.run()
            error = str(event.error) if event.error is not None else None
            return json.dumps(self._snapshot(event.reason, error, event.steps))

    def toggleBreakpoint(self, line: int) -> str:
        with self._lock:
            self._trace = []
            dbg = self._debugger
            if dbg is not None:
                try:
                    address = dbg.address_for_line(line)
                except ValueError:
                    address = None
                if address is not None:
                    if address in dbg.breakpoints:
                        dbg.clear_breakpoint(address)
                    else:
                        dbg.set_breakpoint(address)
            return json.dumps(self._snapshot())


def main() -> int:
    try:
        import webview
    except ImportError:
        print(
            'pywebview is not installed. Run: python -m pip install -e ".[ui]"',
            file=sys.stderr,
        )
        return 1

    index = DIST_DIR / "index.html"
    api = MothApi()
    if index.is_file():
        window = webview.create_window(
            "Moth IDE",
            url=str(index),
            js_api=api,
            width=1440,
            height=900,
            min_size=(900, 600),
            background_color="#0a0a0a",
        )
        _ = window
    else:
        webview.create_window(
            "Moth IDE",
            html=(
                "<html><body style='background:#0a0a0a;color:#cfd6d1;"
                "font-family:sans-serif;padding:40px'>"
                "<h2>Moth web UI is not built yet</h2>"
                "<p>Run <code>pnpm --dir web run build</code> first, then relaunch.</p>"
                "</body></html>"
            ),
            js_api=api,
            width=800,
            height=400,
        )
    webview.start(debug=False)
    return 0


if __name__ == "__main__":
    sys.exit(main())

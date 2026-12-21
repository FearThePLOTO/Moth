"""Desktop shell for the Moth web UI using pywebview.

Uses the operating system's own web view: WebView2/Edge on Windows,
Qt WebEngine on Linux, and WKWebView on macOS. The React UI in ``web/dist``
is served by pywebview on a loopback port and talks to the assembler and
debugger through pywebview's JavaScript API (``window.pywebview.api``).
Run with::

    python -m moth.desktop

Build the frontend first (`pnpm --dir web run build`) so `web/dist` exists.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from moth.asm import assemble
from moth.debugger import DEFAULT_MAX_STEPS, Debugger
from moth.interpreter import Interpreter
from moth.interpreter_control import find_label
from moth.language import lint_source
from moth.model import Error
from moth.registers import REGISTER_NAME_TO_NUMBER
from moth.state import DATA_START, STACK_START, TEXT_START, State
from moth.workspace import WORKSPACE_EXTENSION, RecentWorkspaces

REPO_ROOT = Path(__file__).resolve().parents[2]
if getattr(sys, "frozen", False):
    # PyInstaller bundle: web/dist is packed next to the executable resources.
    DIST_DIR = Path(getattr(sys, "_MEIPASS", REPO_ROOT)) / "web" / "dist"
else:
    DIST_DIR = REPO_ROOT / "web" / "dist"
MAX_TRACE_LINES = 1000
SP_REGISTER = REGISTER_NAME_TO_NUMBER["$sp"]
_APP_MUTEX_NAME = r"Local\MothIDE_{cedd7068-8e54-4a3f-8e90-0c6579fbc226}"
_app_mutex_handle = None


def _icon_path() -> str | None:
    if sys.platform == "win32":
        # The executable already embeds moth.ico. pywebview's WinForms backend
        # loads this path with System.Drawing.Icon, which rejects our multi-size
        # ICO on some .NET runtimes and crashes before the window is shown.
        return None
    candidates = [DIST_DIR / "moth-icon.png", REPO_ROOT / "web" / "public" / "moth-icon.png"]
    for candidate in candidates:
        if candidate.is_file():
            return str(candidate)
    return None


PROJECT_PRELOAD_EXTENSIONS = {
    ".asm",
    ".s",
    ".mips",
    ".txt",
    ".json",
    ".md",
    ".csv",
    ".log",
    ".c",
    ".h",
    ".cpp",
    ".hpp",
    ".py",
    ".js",
    ".jsx",
    ".ts",
    ".tsx",
    ".css",
    ".html",
    ".xml",
    ".yml",
    ".yaml",
    ".toml",
    ".ini",
    ".cfg",
    ".sh",
    ".bat",
    ".ps1",
    ".moth-workspace",
}
PROJECT_SKIP_DIRS = {
    ".git",
    ".idea",
    ".venv",
    "venv",
    "__pycache__",
    "node_modules",
    "dist",
    "build",
}
MAX_PROJECT_FILES = 2000
MAX_PROJECT_FOLDERS = 1000
MAX_PROJECT_FILE_BYTES = 512 * 1024
MAX_PROJECT_DEPTH = 12


def _data_dir() -> Path:
    """Per-user directory for the webview profile (localStorage, cookies)."""
    if sys.platform == "win32":
        base = os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local"
    elif sys.platform == "darwin":
        base = Path.home() / "Library" / "Application Support"
    else:
        base = os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share"
    return Path(base) / "Moth"


def _system_theme() -> str:
    """Return the OS light/dark preference. Best effort, dark on failure."""
    if sys.platform == "win32":
        try:
            import winreg

            with winreg.OpenKey(
                winreg.HKEY_CURRENT_USER,
                r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize",
            ) as key:
                return "light" if winreg.QueryValueEx(key, "AppsUseLightTheme")[0] else "dark"
        except OSError:
            return "dark"
    if sys.platform == "darwin":
        try:
            out = subprocess.run(
                ["defaults", "read", "-g", "AppleInterfaceStyle"],
                capture_output=True,
                text=True,
                timeout=2,
            )
            return "dark" if "dark" in out.stdout.lower() else "light"
        except (OSError, subprocess.SubprocessError):
            return "light"
    # Linux: prefer the XDG desktop portal, then GNOME settings, then the
    # GTK theme name. Qt WebEngine reports light on some compositors, so the
    # web layer alone cannot be trusted.
    queries = [
        (
            [
                "gdbus",
                "call",
                "--session",
                "--dest",
                "org.freedesktop.portal.Desktop",
                "--object-path",
                "/org/freedesktop/portal/desktop",
                "--method",
                "org.freedesktop.portal.Settings.Read",
                "org.freedesktop.appearance",
                "color-scheme",
            ],
            (("uint32 1", "dark"), ("uint32 2", "light")),
        ),
        (
            ["gsettings", "get", "org.gnome.desktop.interface", "color-scheme"],
            (("dark", "dark"), ("light", "light")),
        ),
    ]
    for command, matches in queries:
        try:
            out = subprocess.run(command, capture_output=True, text=True, timeout=2)
        except (OSError, subprocess.SubprocessError):
            continue
        for needle, theme in matches:
            if needle in out.stdout:
                return theme
    try:
        out = subprocess.run(
            ["gsettings", "get", "org.gnome.desktop.interface", "gtk-theme"],
            capture_output=True,
            text=True,
            timeout=2,
        )
        if "dark" in out.stdout.lower():
            return "dark"
    except (OSError, subprocess.SubprocessError):
        pass
    return "dark"


def _is_binary(path: Path) -> bool:
    """Cheap text/binary guess: a NUL byte in the first 4 KB."""
    try:
        with path.open("rb") as handle:
            return b"\x00" in handle.read(4096)
    except OSError:
        return True


def _scan_project_tree(root: Path) -> dict:
    """List every file and folder under root, preloading common text files."""
    files: list[dict] = []
    folders: list[str] = []
    for dirpath, dirnames, filenames in os.walk(root):
        current = Path(dirpath)
        try:
            relative_dir = current.relative_to(root)
        except ValueError:
            continue
        depth = 0 if str(relative_dir) == "." else len(relative_dir.parts)
        dirnames[:] = sorted(name for name in dirnames if name not in PROJECT_SKIP_DIRS)
        if depth and len(folders) < MAX_PROJECT_FOLDERS:
            folders.append(relative_dir.as_posix())
        if depth >= MAX_PROJECT_DEPTH:
            dirnames[:] = []
        for filename in sorted(filenames):
            if len(files) >= MAX_PROJECT_FILES:
                return {"files": files, "folders": folders}
            path = current / filename
            binary = _is_binary(path)
            entry = {
                "path": str(path),
                "relative": path.relative_to(root).as_posix(),
                "name": filename,
                "binary": binary,
            }
            if not binary and Path(filename).suffix.lower() in PROJECT_PRELOAD_EXTENSIONS:
                try:
                    if path.stat().st_size <= MAX_PROJECT_FILE_BYTES:
                        entry["content"] = path.read_text(encoding="utf-8", errors="replace")
                except OSError:
                    pass
            files.append(entry)
    return {"files": files, "folders": folders}


def _scan_project_files(root: Path) -> list[dict]:
    """List supported project files under root with their text content."""
    return _scan_project_tree(root)["files"]


def _resolve_workspace(path: str | Path) -> tuple[Path, Path | None, str]:
    """Open either a folder or a .moth-workspace file that points at a folder.

    Returns the folder, the workspace file when there is one, and the name to
    show in the UI (the workspace file stem for saved workspaces).
    """
    target = Path(path).expanduser()
    if target.is_file() and target.suffix.lower() == WORKSPACE_EXTENSION:
        try:
            data = json.loads(target.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise ValueError(str(exc)) from exc
        folder = data.get("folder") if isinstance(data, dict) else None
        if not isinstance(folder, str) or not folder:
            raise ValueError("Workspace file has no folder")
        root = Path(folder).expanduser()
        if not root.is_dir():
            raise ValueError(f"Workspace folder is missing: {root}")
        return root.resolve(), target, str(data.get("name") or target.stem)
    if target.is_dir():
        return target, None, target.name or str(target)
    raise ValueError(f"Not a folder or workspace file: {path}")


def _workspace_tabs(workspace_file: Path) -> tuple[list[str], str | None]:
    """Open tabs and active file recorded in a saved workspace, if any."""
    try:
        data = json.loads(workspace_file.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return [], None
    if not isinstance(data, dict):
        return [], None
    tabs = data.get("tabs")
    active = data.get("active")
    clean_tabs = [tab for tab in tabs if isinstance(tab, str)] if isinstance(tabs, list) else []
    return clean_tabs, active if isinstance(active, str) else None


def _write_workspace_file(
    path: Path, folder: Path, tabs: list[str] | None, active: str | None
) -> None:
    payload = {"version": 1, "folder": str(folder.resolve())}
    if tabs:
        payload["tabs"] = [str(Path(tab)) for tab in tabs if isinstance(tab, str)]
    if active:
        payload["active"] = str(Path(active))
    path.write_text(json.dumps(payload, indent=2), encoding="utf-8")


def _preload_tab_contents(files: list[dict], tabs: list[str]) -> None:
    """Load saved tabs even when their extension is not preloaded."""
    by_path = {os.path.normcase(entry["path"]): entry for entry in files}
    for tab in tabs:
        entry = by_path.get(os.path.normcase(os.path.abspath(os.path.expanduser(tab))))
        if entry is None or "content" in entry:
            continue
        path = Path(entry["path"])
        try:
            if path.stat().st_size <= MAX_PROJECT_FILE_BYTES:
                entry["content"] = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue


def _workspace_result(path: str | Path) -> str:
    target, workspace_file, name = _resolve_workspace(path)
    tree = _scan_project_tree(target)
    result = {
        "path": str(target),
        "name": name,
        "files": tree["files"],
        "folders": tree["folders"],
    }
    if workspace_file is not None:
        tabs, active = _workspace_tabs(workspace_file)
        result["workspacePath"] = str(workspace_file)
        result["tabs"] = tabs
        if active:
            result["active"] = active
        _preload_tab_contents(tree["files"], [*tabs, *([active] if active else [])])
    return json.dumps(result)


class _RunStopped(Exception):
    """Raised inside a threaded run when the user presses Stop."""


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

    def __init__(self, recent_path: Path | None = None) -> None:
        self._debugger: Debugger | None = None
        self._entry = TEXT_START
        self._lock = threading.Lock()
        self._trace: list[str] = []
        self._executed_steps = 0
        self._window = None
        self._stop_requested = threading.Event()
        self._run_thread: threading.Thread | None = None
        self._last_run: dict | None = None
        self._waiting_for_input = False
        self._window_maximized = False
        self._close_confirmed = False
        self._recent = RecentWorkspaces(recent_path)

    # -- frameless window controls (the UI draws its own titlebar) -------

    def _host_is_maximized(self) -> bool:
        window = self._window
        if window is None:
            return self._window_maximized
        native = getattr(window, "native", None)
        if native is not None:
            is_maximized = getattr(native, "isMaximized", None)  # Qt
            if callable(is_maximized):
                try:
                    return bool(is_maximized())
                except Exception:
                    pass
            state = getattr(native, "WindowState", None)  # WinForms enum
            if state is not None:
                return "Maximized" in str(state)
        return self._window_maximized

    def windowMinimize(self) -> bool:
        if self._window is None:
            return False
        try:
            self._window.minimize()
            return True
        except Exception:
            return False

    def windowToggleMaximize(self) -> bool:
        if self._window is None:
            return False
        try:
            # The tracked flag wins: a tiling WM may ignore the maximize
            # request and keep reporting "not maximized" natively.
            if self._window_maximized or self._host_is_maximized():
                self._window.restore()
                self._window_maximized = False
            else:
                self._window.maximize()
                self._window_maximized = True
            return self._window_maximized
        except Exception:
            return False

    def windowIsMaximized(self) -> bool:
        if self._host_is_maximized():
            self._window_maximized = True
        return self._window_maximized

    def windowMove(self, x: int, y: int) -> bool:
        if self._window is None or isinstance(x, bool) or isinstance(y, bool):
            return False
        try:
            self._window.move(int(x), int(y))
            return True
        except Exception:
            return False

    def windowSetBounds(self, x: int, y: int, width: int, height: int) -> bool:
        """Resize (keeping the top-left) then move: used by the custom edge
        resize handles, where the JS side computes the final bounds."""
        if self._window is None or any(isinstance(v, bool) for v in (x, y, width, height)):
            return False
        try:
            self._window.resize(int(width), int(height))
            self._window.move(int(x), int(y))
            return True
        except Exception:
            return False

    def windowClose(self) -> bool:
        """Confirmed close from the UI's own button, after it saved."""
        self._close_confirmed = True
        if self._window is None:
            return False
        try:
            self._window.destroy()
            return True
        except Exception:
            return False

    def _run_active(self) -> bool:
        return self._run_thread is not None and self._run_thread.is_alive()

    # -- state snapshot -------------------------------------------------
    def _runtime_error(self, error: str | None) -> dict | None:
        """Locate a runtime error at the PC the engine stopped on.

        The interpreter leaves the PC on the faulting instruction, so the
        snapshot can map it back to its source line and mnemonic span.
        Syscall has no operands, so its token carries the span. With no
        instruction at the PC the line stays null.
        """
        if error is None:
            return None
        dbg = self._debugger
        if dbg is None:
            return {
                "line": None,
                "column": None,
                "length": None,
                "message": error,
                "address": 0,
            }
        instruction = next((i for i in dbg.program.instructions if i.address == dbg.pc), None)
        if instruction is None:
            return {
                "line": None,
                "column": None,
                "length": None,
                "message": error,
                "address": dbg.pc,
            }
        return {
            "line": instruction.line,
            "column": instruction.mnemonic_column or 1,
            "length": max(1, instruction.mnemonic_length),
            "message": error,
            "address": dbg.pc,
        }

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
                "currentLabel": None,
                "callStack": [],
                "output": "",
                "halted": False,
                "error": error,
                "runtimeError": self._runtime_error(error),
                "steps": 0,
                "breakpoints": [],
                "memory": [],
                "memoryTruncated": False,
                "trace": [],
                "waitingForInput": False,
                "inputService": None,
            }
        registers = {
            name: dbg.state.read_reg(REGISTER_NAME_TO_NUMBER[name])
            for name in REGISTER_ORDER
            if name in REGISTER_NAME_TO_NUMBER
        }
        memory_rows, memory_truncated = self._memory_rows(dbg)
        return {
            "status": status,
            "registers": registers,
            "pc": dbg.pc,
            "hi": dbg.state.hi,
            "lo": dbg.state.lo,
            "line": dbg.current_line,
            "currentLabel": find_label(dbg.program.symbols, dbg.pc),
            "callStack": [
                {
                    # The engine stores the callee, but the panel reads
                    # top-down (current function, then its callers), so each
                    # frame is named for the nearest label at or before the
                    # call itself (return address minus one instruction).
                    "label": find_label(dbg.program.symbols, frame.return_address - 4),
                    "returnAddress": frame.return_address,
                    "savedSp": frame.saved_sp,
                }
                for frame in dbg.call_stack
            ],
            "output": dbg.output,
            "halted": dbg.halted,
            "error": error,
            "runtimeError": self._runtime_error(error),
            "steps": steps,
            "breakpoints": sorted(dbg.breakpoints),
            "memory": memory_rows,
            "memoryTruncated": memory_truncated,
            "trace": list(self._trace),
            "waitingForInput": self._waiting_for_input,
            "inputService": (
                dbg.state.read_reg(REGISTER_NAME_TO_NUMBER["$v0"])
                if self._waiting_for_input
                else None
            ),
        }

    @staticmethod
    def _normalize(event) -> tuple[str, str | None]:
        """Map events to UI status.

        A top-level `jr $ra` from main lands on address 0 and the engine
        reports "No instruction"; MARS treats that as normal termination.
        """
        error_text = str(event.error) if event.error is not None else None
        if (
            event.reason == "error"
            and event.address == 0
            and error_text
            and "No instruction" in error_text
        ):
            return "finished", None
        return event.reason, error_text

    @staticmethod
    def _input_needed(dbg: Debugger, error_text: str | None) -> bool:
        """True when execution stopped only because a read syscall needs input."""
        if not error_text or "No more input available" not in error_text:
            return False
        service = dbg.state.read_reg(REGISTER_NAME_TO_NUMBER["$v0"])
        return service in (5, 8, 12)

    @staticmethod
    def _memory_rows(dbg: Debugger) -> tuple[list[dict], bool]:
        """Rows for the .data, .text and current .stack window.

        .data comes from live memory, .text from the assembled instruction
        words (little-endian, like the engine memory), and .stack is a
        window around $sp plus any written stack addresses near the top.
        """
        by_row: dict[int, list[int]] = {}

        def read_row(row_addr: int) -> list[int]:
            values = []
            for offset in range(4):
                try:
                    values.append(dbg.state.memory.read_byte(row_addr + offset))
                except Exception:
                    values.append(0)
            return values

        for addr in dbg.program.data:
            row_addr = addr - (addr % 4)
            if row_addr not in by_row:
                by_row[row_addr] = read_row(row_addr)

        # Addresses actually written at runtime (e.g. buffers reserved with
        # .space, which the assembler no longer materializes as zero bytes).
        for addr in dbg.state.memory.data:
            if DATA_START <= addr < STACK_START:
                row_addr = addr - (addr % 4)
                if row_addr not in by_row:
                    by_row[row_addr] = read_row(row_addr)

        # Zero-filled .space reservations are sparse in program.data, so
        # materialize visible rows for them up to a fixed budget. Typical
        # buffers appear in full; huge ones are capped so the snapshot
        # cannot bloat (the panel marks Go-to misses beyond the cap).
        reserved_budget = 512
        truncated = False
        for start, size in getattr(dbg.program, "reservations", []):
            if size <= 0:
                continue
            row_addr = start - (start % 4)
            last = start + size - 1
            end_row = last - (last % 4)
            while row_addr <= end_row:
                if row_addr not in by_row:
                    if reserved_budget <= 0:
                        truncated = True
                        break
                    by_row[row_addr] = read_row(row_addr)
                    reserved_budget -= 1
                row_addr += 4
            if truncated:
                break

        for instruction in dbg.program.instructions:
            row_addr = instruction.address - (instruction.address % 4)
            if row_addr not in by_row:
                word = instruction.word or 0
                by_row[row_addr] = list(word.to_bytes(4, "little"))

        aligned_sp = dbg.state.read_reg(SP_REGISTER)
        aligned_sp -= aligned_sp % 4
        stack_rows = {aligned_sp - 60 + i * 4 for i in range(31)}
        stack_rows.update(
            addr - (addr % 4)
            for addr in dbg.state.memory.data
            if STACK_START - 0x1000 <= addr <= STACK_START + 0x100
        )
        for row_addr in stack_rows:
            if row_addr not in by_row:
                by_row[row_addr] = read_row(row_addr)

        rows = [{"address": addr, "bytes": by_row[addr]} for addr in sorted(by_row)]
        return rows, truncated

    @contextmanager
    def _tracing(self, dbg: Debugger, cancellable: bool = False) -> Iterator[None]:
        """Record one terminal line per executed instruction while running.

        The trace is capped so a program that runs to the step limit cannot
        flood the UI with a million lines; a truncation marker is appended.
        When cancellable, a requested stop aborts the run between steps.
        """
        self._trace = []
        self._executed_steps = 0
        interpreter = dbg.interpreter
        original_step = interpreter.step
        by_address = {i.address: i for i in dbg.program.instructions}
        truncated = False

        def recording_step(*args, **kwargs):
            nonlocal truncated
            self._executed_steps += 1
            if cancellable and self._stop_requested.is_set():
                raise _RunStopped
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
    def assemble(self, source: str, inputs: list | None = None) -> str:
        with self._lock:
            if self._run_active():
                return json.dumps(
                    {"errors": [], "instructions": [], "state": self._snapshot("running")}
                )
            self._trace = []
            self._last_run = None
            self._waiting_for_input = False
            clean_inputs = [
                item if isinstance(item, (int, str)) else str(item) for item in (inputs or [])
            ]
            try:
                program = assemble(source)
            except Exception as exc:
                return json.dumps(
                    {
                        "errors": [Error(line=1, column=1, message=str(exc)).to_dict()],
                        "instructions": [],
                        "state": self._snapshot("error"),
                    }
                )
            errors = [e.to_dict() for e in program.errors]
            if errors:
                self._debugger = None
                return json.dumps({"errors": errors, "instructions": [], "state": self._snapshot()})
            state = State()
            # Like MARS/QtSPIM: start at `main` when the program declares it,
            # otherwise at the first instruction.
            self._entry = program.symbols.get("main", TEXT_START)
            state.pc = self._entry
            self._debugger = Debugger(Interpreter(program, state, inputs=clean_inputs))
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

    def lint(self, source: str) -> str:
        """Assemble without touching the debugger and return diagnostics.

        Used by live linting in the editor: it is the same assembler the Run
        command uses, so the squiggles always match what would happen on Run.
        """
        return json.dumps({"errors": lint_source(source)})

    def reset(self) -> str:
        with self._lock:
            if self._run_active():
                return json.dumps(self._snapshot("running", steps=self._executed_steps))
            self._trace = []
            self._last_run = None
            self._waiting_for_input = False
            if self._debugger is not None:
                self._debugger.reset()
                self._debugger.interpreter.state.pc = self._entry
            return json.dumps(self._snapshot())

    def step(self) -> str:
        with self._lock:
            dbg = self._debugger
            if dbg is None:
                return json.dumps(self._snapshot())
            if self._run_active():
                return json.dumps(self._snapshot("running", steps=self._executed_steps))
            with self._tracing(dbg):
                event = dbg.step()
            error = str(event.error) if event.error is not None else None
            if self._input_needed(dbg, error):
                self._waiting_for_input = True
                return json.dumps(self._snapshot("input", None, event.steps))
            reason, error = self._normalize(event)
            return json.dumps(self._snapshot(reason, error, event.steps))

    # JavaScript-friendly alias: step into a jal instead of over it.
    def stepInto(self) -> str:
        return self.step()

    def stepOut(self) -> str:
        with self._lock:
            dbg = self._debugger
            if dbg is None:
                return json.dumps(self._snapshot())
            if self._run_active():
                return json.dumps(self._snapshot("running", steps=self._executed_steps))
            if not dbg.call_stack:
                # No caller to return to: fall back to a single step.
                with self._tracing(dbg):
                    event = dbg.step()
                error = str(event.error) if event.error is not None else None
                if self._input_needed(dbg, error):
                    self._waiting_for_input = True
                    return json.dumps(self._snapshot("input", None, event.steps))
                reason, error = self._normalize(event)
                return json.dumps(self._snapshot(reason, error, event.steps))
            # Run in a thread like a normal run: a callee that never returns
            # (e.g. clobbered $ra looping) must not freeze the UI, and Stop
            # can interrupt it between steps.
            self._stop_requested.clear()
            self._last_run = None
            thread = threading.Thread(
                target=self._execute_step_out,
                daemon=True,
                name="moth-step-out",
            )
            self._run_thread = thread
            thread.start()
        return json.dumps(self._snapshot("running"))

    def _execute_step_out(self) -> None:
        dbg = self._debugger
        if dbg is None:
            return
        return_address = dbg.call_stack[-1].return_address
        target_depth = len(dbg.call_stack) - 1
        reason = "step_out"
        steps = 0
        error_text: str | None = None
        stopped = False
        # Exact-cycle detection: a legitimate loop always changes some
        # register (its counter), so a repeated (pc, depth, registers,
        # hi/lo) state proves the callee can never return. Windowed so a
        # long legitimate Step Out cannot grow the set without bound.
        seen: set[tuple] = set()
        try:
            with self._tracing(dbg, cancellable=True):
                while steps < DEFAULT_MAX_STEPS:
                    state_key = (
                        dbg.pc,
                        len(dbg.call_stack),
                        dbg.state.hi,
                        dbg.state.lo,
                        tuple(dbg.state.read_reg(n) for n in range(32)),
                    )
                    if state_key in seen:
                        reason = "error"
                        error_text = (
                            f"Step Out detected a repeating cycle at "
                            f"0x{dbg.pc:08X} after {steps} steps; execution stopped safely"
                        )
                        break
                    seen.add(state_key)
                    if len(seen) > 200_000:
                        seen.clear()
                    event = dbg.step()
                    steps += event.steps
                    if event.reason != "step":
                        reason = event.reason
                        error_text = str(event.error) if event.error is not None else None
                        break
                    if dbg.halted:
                        reason = "finished"
                        break
                    if dbg.pc in dbg.breakpoints:
                        reason = "breakpoint"
                        break
                    if dbg.pc == return_address and len(dbg.call_stack) <= target_depth:
                        break
                    if len(dbg.call_stack) < target_depth:
                        # The frame was popped without landing on the return
                        # address ($ra was clobbered). Stop here with the
                        # real state instead of executing unrelated code.
                        reason = "error"
                        error_text = (
                            f"Step Out lost the return address: jumped to "
                            f"0x{dbg.pc:08X} instead of 0x{return_address:08X} "
                            f"after {steps} steps; execution stopped safely"
                        )
                        break
                else:
                    reason = "error"
                    error_text = (
                        f"Step Out exceeded {DEFAULT_MAX_STEPS} steps without "
                        f"returning to the caller; execution stopped safely"
                    )
        except _RunStopped:
            stopped = True
        except Exception as exc:  # keep last_run consistent for getState
            reason = "error"
            error_text = str(exc)
        if stopped:
            self._last_run = {"status": "stopped", "steps": steps, "error": None}
            return
        if self._input_needed(dbg, error_text):
            self._waiting_for_input = True
            self._last_run = {"status": "input", "steps": steps, "error": None}
            return
        if reason == "error" and error_text and "No instruction" in error_text and dbg.pc == 0:
            reason, error_text = "finished", None
        self._last_run = {"status": reason, "steps": steps, "error": error_text}

    def stepOver(self) -> str:
        with self._lock:
            dbg = self._debugger
            if dbg is None:
                return json.dumps(self._snapshot())
            if self._run_active():
                return json.dumps(self._snapshot("running", steps=self._executed_steps))
            with self._tracing(dbg):
                event = dbg.step_over()
            error = str(event.error) if event.error is not None else None
            if self._input_needed(dbg, error):
                self._waiting_for_input = True
                return json.dumps(self._snapshot("input", None, event.steps))
            reason, error = self._normalize(event)
            return json.dumps(self._snapshot(reason, error, event.steps))

    def _execute_run(self, ignore_breakpoints: bool) -> None:
        dbg = self._debugger
        if dbg is None:
            return
        saved_breakpoints = None
        event = None
        stopped = False
        error_text: str | None = None
        try:
            with self._tracing(dbg, cancellable=True):
                if ignore_breakpoints:
                    saved_breakpoints = dbg.breakpoints
                    dbg.breakpoints = set()
                event = dbg.run()
        except _RunStopped:
            stopped = True
        except Exception as exc:
            error_text = str(exc)
        finally:
            if saved_breakpoints is not None:
                dbg.breakpoints = saved_breakpoints
        if stopped:
            self._last_run = {
                "status": "stopped",
                "steps": self._executed_steps,
                "error": None,
            }
        elif event is not None:
            event_error = str(event.error) if event.error is not None else None
            if self._input_needed(dbg, event_error):
                self._waiting_for_input = True
                self._last_run = {"status": "input", "steps": event.steps, "error": None}
            else:
                reason, error = self._normalize(event)
                self._last_run = {"status": reason, "steps": event.steps, "error": error}
        else:
            self._last_run = {"status": "error", "steps": self._executed_steps, "error": error_text}

    def _restart_if_finished(self, dbg: Debugger) -> None:
        """Restart a halted/failed/returned-to-zero program before a new run.

        A top-level ``jr $ra`` finishes at pc=0 without setting halted, so
        it needs the same restart treatment as a halted program; otherwise
        the next Run executes zero instructions at address 0.
        """
        last = self._last_run
        if (
            dbg.halted
            or (last is not None and last.get("status") == "error")
            or (last is not None and last.get("status") == "finished" and dbg.pc == 0)
        ):
            saved_breakpoints = set(dbg.breakpoints)
            dbg.reset()
            dbg.interpreter.state.pc = self._entry
            dbg.breakpoints.update(saved_breakpoints)
            self._waiting_for_input = False

    def _start_run(self, ignore_breakpoints: bool) -> str:
        with self._lock:
            if self._debugger is None:
                return json.dumps(self._snapshot())
            if self._run_active():
                return json.dumps(self._snapshot("running", steps=self._executed_steps))
            dbg = self._debugger
            # Restart finished or failed programs instead of replaying the
            # same stop.
            self._restart_if_finished(dbg)
            self._stop_requested.clear()
            self._last_run = None
            self._trace = []
            self._executed_steps = 0
            thread = threading.Thread(
                target=self._execute_run,
                args=(ignore_breakpoints,),
                daemon=True,
                name="moth-run",
            )
            self._run_thread = thread
            thread.start()
        return json.dumps(self._snapshot("running"))

    def run(self) -> str:
        return self._start_run(False)

    def runWithoutDebugging(self) -> str:
        return self._start_run(True)

    def runToLine(self, line: int) -> str:
        """Run until execution reaches `line` (or stops/breaks/errors/finishes)."""
        with self._lock:
            dbg = self._debugger
            if dbg is None:
                return json.dumps(self._snapshot())
            if self._run_active():
                return json.dumps(self._snapshot("running", steps=self._executed_steps))
            if isinstance(line, bool) or not isinstance(line, int) or line < 1:
                return json.dumps(self._snapshot())
            self._restart_if_finished(dbg)
            try:
                target_pc = dbg.address_for_line(line)
            except ValueError as exc:
                return json.dumps(self._snapshot("error", str(exc)))
            self._stop_requested.clear()
            self._last_run = None
            self._trace = []
            self._executed_steps = 0
            thread = threading.Thread(
                target=self._execute_run_to_line,
                args=(target_pc,),
                daemon=True,
                name="moth-run-to-line",
            )
            self._run_thread = thread
            thread.start()
        return json.dumps(self._snapshot("running"))

    def _execute_run_to_line(self, target_pc: int) -> None:
        dbg = self._debugger
        if dbg is None:
            return
        stopped = False
        error_text: str | None = None
        final_status = "paused"
        final_error: str | None = None
        try:
            with self._tracing(dbg, cancellable=True):
                steps = 0
                while steps < DEFAULT_MAX_STEPS:
                    if self._stop_requested.is_set():
                        raise _RunStopped
                    # Stop when we're already at the requested address. A
                    # label/blank/directive request resolves to the address
                    # of the next instruction, whose line differs from the
                    # requested line, so compare PCs, not lines.
                    if dbg.pc == target_pc:
                        final_status, final_error = "paused", None
                        break
                    event = dbg.step()
                    steps += event.steps
                    err = str(event.error) if event.error is not None else None
                    if self._input_needed(dbg, err):
                        self._waiting_for_input = True
                        self._last_run = {"status": "input", "steps": steps, "error": None}
                        return
                    if event.reason != "step":
                        final_status, final_error = self._normalize(event)
                        break
                    if dbg.halted:
                        final_status, final_error = "finished", None
                        break
                    if dbg.pc in dbg.breakpoints:
                        final_status, final_error = "breakpoint", None
                        break
                    if dbg.pc == target_pc:
                        final_status, final_error = "paused", None
                        break
                else:
                    final_status, final_error = "step_limit", None
        except _RunStopped:
            stopped = True
        except Exception as exc:
            error_text = str(exc)

        if stopped:
            self._last_run = {"status": "stopped", "steps": self._executed_steps, "error": None}
        elif error_text is not None:
            self._last_run = {"status": "error", "steps": self._executed_steps, "error": error_text}
        else:
            self._last_run = {
                "status": final_status,
                "steps": self._executed_steps,
                "error": final_error,
            }

    def getState(self) -> str:
        if self._run_active():
            return json.dumps(self._snapshot("running", steps=self._executed_steps))
        last = self._last_run
        if last is not None:
            return json.dumps(self._snapshot(last["status"], last["error"], last["steps"]))
        return json.dumps(self._snapshot())

    def getSystemTheme(self) -> str:
        return _system_theme()

    def stop(self) -> str:
        self._stop_requested.set()
        if self._run_active():
            return json.dumps(self._snapshot("running", steps=self._executed_steps))
        return json.dumps(self._snapshot())

    def submitInput(self, value) -> str:
        """Feed one typed value to the read syscall that is waiting for it.

        The failed read left the PC on the syscall instruction, so the next
        Run/Step simply retries it and consumes this queued value first.
        """
        with self._lock:
            dbg = self._debugger
            if dbg is None or not self._waiting_for_input:
                return json.dumps(self._snapshot())
            self._waiting_for_input = False
            self._trace = []
            self._last_run = None
            if isinstance(value, bool) or not isinstance(value, (int, str)):
                value = str(value)
            dbg.interpreter.inputs.append(value)
            return json.dumps(self._snapshot("paused"))

    def toggleBreakpoint(self, line: int) -> str:
        with self._lock:
            if self._run_active():
                return json.dumps(self._snapshot("running", steps=self._executed_steps))
            if isinstance(line, bool) or not isinstance(line, int) or line < 1:
                return json.dumps(self._snapshot())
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

    def setBreakpoints(self, lines) -> str:
        """Replace all breakpoints with the ones for `lines` (deduped by address)."""
        with self._lock:
            if self._run_active():
                return json.dumps(self._snapshot("running", steps=self._executed_steps))
            dbg = self._debugger
            if dbg is None or not isinstance(lines, (list, tuple)):
                return json.dumps(self._snapshot())
            self._trace = []
            dbg.breakpoints.clear()
            addresses: set[int] = set()
            for line in lines:
                if isinstance(line, bool) or not isinstance(line, int) or line < 1:
                    continue
                try:
                    addresses.add(dbg.address_for_line(line))
                except ValueError:
                    continue
            for address in addresses:
                dbg.set_breakpoint(address)
            return json.dumps(self._snapshot())

    # -- real files on disk (native dialogs on the desktop) --------------
    def _show_dialog(self, dialog_type, **kwargs):
        """Show a native file dialog in a separate GUI process.

        pywebview's Windows backend runs dialogs on the calling thread;
        JS-API calls arrive on a non-GUI thread, where the WinForms dialog
        blocks without ever appearing. A short-lived subprocess
        (moth.file_dialog) owns a normal GUI main thread, so its dialog
        shows reliably. Falls back to pywebview's own dialog only if the
        subprocess cannot run at all.
        """
        window = self._window
        if window is None:
            return None
        kind = {10: "open", 20: "folder", 30: "save"}.get(int(dialog_type), "open")
        payload = {
            "save_filename": kwargs.get("save_filename", ""),
            "default_extension": kwargs.get("default_extension", ""),
            "file_types": list(kwargs.get("file_types", ())),
        }
        env = None
        if getattr(sys, "frozen", False):
            args = [sys.executable, "--moth-file-dialog", kind, json.dumps(payload)]
        else:
            args = [
                sys.executable,
                "-c",
                "from moth.file_dialog import main; main()",
                "--moth-file-dialog",
                kind,
                json.dumps(payload),
            ]
            env = dict(os.environ)
            src_dir = str(Path(__file__).resolve().parents[1])
            existing = env.get("PYTHONPATH", "")
            env["PYTHONPATH"] = src_dir + (os.pathsep + existing if existing else "")
        proc = subprocess.run(args, capture_output=True, env=env)
        if proc.returncode != 0:
            # Subprocess unavailable (e.g. no Tkinter): try pywebview itself.
            return window.create_file_dialog(dialog_type, **kwargs)
        stdout = proc.stdout
        if isinstance(stdout, bytes):
            stdout = stdout.decode("utf-8", errors="replace")
        lines = stdout.strip().splitlines()
        path = lines[-1].strip() if lines else ""
        return (path,) if path else None

    def openFile(self) -> str:
        if self._window is None:
            return json.dumps({"cancelled": True})
        import webview

        try:
            result = self._show_dialog(
                webview.FileDialog.OPEN,
                allow_multiple=False,
                file_types=("Source and text (*.asm;*.mips;*.s;*.txt)", "All files (*.*)"),
            )
        except Exception as exc:
            return json.dumps({"cancelled": True, "error": str(exc)})
        if not result:
            return json.dumps({"cancelled": True})
        path = Path(result[0])
        try:
            return json.dumps(_file_payload(path))
        except OSError as exc:
            return json.dumps({"cancelled": True, "error": str(exc)})

    def saveFile(self, path: str | None, content: str, suggested_name: str | None = None) -> str:
        if not path:
            if self._window is None:
                return json.dumps({"cancelled": True})
            import webview

            try:
                result = self._show_dialog(
                    webview.FileDialog.SAVE,
                    save_filename=suggested_name or "main.asm",
                    file_types=("Source and text (*.asm;*.mips;*.s;*.txt)", "All files (*.*)"),
                )
            except Exception as exc:
                return json.dumps({"cancelled": True, "error": str(exc)})
            if not result:
                return json.dumps({"cancelled": True})
            path = result[0]
        target = Path(path)
        try:
            target.write_text(content, encoding="utf-8")
        except OSError as exc:
            return json.dumps({"cancelled": True, "error": str(exc)})
        return json.dumps({"path": str(target), "name": target.name})

    def openFolder(self) -> str:
        if self._window is None:
            return json.dumps({"cancelled": True})
        import webview

        try:
            result = self._show_dialog(webview.FileDialog.FOLDER)
        except Exception as exc:
            return _json_error(exc)
        if not result:
            return json.dumps({"cancelled": True})
        return self.openWorkspace(result[0])

    def openWorkspaceFile(self) -> str:
        """Pick a .moth-workspace file directly, like VS Code's Open Workspace."""
        if self._window is None:
            return json.dumps({"cancelled": True})
        import webview

        try:
            result = self._show_dialog(
                webview.FileDialog.OPEN,
                allow_multiple=False,
                file_types=(f"Moth workspace (*{WORKSPACE_EXTENSION})", "All files (*.*)"),
            )
        except Exception as exc:
            return json.dumps({"cancelled": True, "error": str(exc)})
        if not result:
            return json.dumps({"cancelled": True})
        return self.openWorkspace(result[0])

    def openWorkspace(self, path: str) -> str:
        try:
            target, workspace_file, name = _resolve_workspace(path)
        except ValueError as exc:
            return _json_error(exc)
        if workspace_file is not None:
            self._recent.remember(workspace_file, name)
        return _workspace_result(workspace_file or target)

    def scanWorkspace(self, path: str) -> str:
        try:
            return _workspace_result(path)
        except ValueError as exc:
            return _json_error(exc)

    def saveWorkspaceAs(
        self,
        folder: str,
        name: str,
        tabs: list[str] | None = None,
        active: str | None = None,
    ) -> str:
        target = Path(folder).expanduser()
        if not target.is_dir():
            return _json_error(f"Not a folder: {folder}")
        if self._window is None:
            return json.dumps({"cancelled": True})
        import webview

        suggested = (name or target.name or "workspace").strip()
        if suggested.lower().endswith(WORKSPACE_EXTENSION):
            suggested = suggested[: -len(WORKSPACE_EXTENSION)]
        try:
            result = self._show_dialog(
                webview.FileDialog.SAVE,
                save_filename=f"{suggested}{WORKSPACE_EXTENSION}",
                default_extension=WORKSPACE_EXTENSION,
                file_types=(f"Moth workspace (*{WORKSPACE_EXTENSION})", "All files (*.*)"),
            )
        except Exception as exc:
            return json.dumps({"cancelled": True, "error": str(exc)})
        if not result:
            return json.dumps({"cancelled": True})
        path = Path(result[0]).expanduser()
        if path.suffix.lower() != WORKSPACE_EXTENSION:
            path = path.with_name(path.name + WORKSPACE_EXTENSION)
        try:
            _write_workspace_file(path, target, tabs or [], active)
        except OSError as exc:
            return _json_error(exc)
        return self.openWorkspace(str(path))

    def updateWorkspace(self, path: str, tabs: list[str], active: str | None = None) -> str:
        """Refresh the open tabs kept inside a saved workspace file."""
        target = Path(path).expanduser()
        if not target.is_file() or target.suffix.lower() != WORKSPACE_EXTENSION:
            return _json_error("Not a workspace file")
        try:
            data = json.loads(target.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            return _json_error(exc)
        folder = data.get("folder") if isinstance(data, dict) else None
        if not isinstance(folder, str) or not folder:
            return _json_error("Workspace file has no folder")
        try:
            _write_workspace_file(target, Path(folder), tabs or [], active)
        except OSError as exc:
            return _json_error(exc)
        return json.dumps({"path": str(target), "updated": True})

    def renameWorkspace(self, path: str, name: str) -> str:
        target = Path(path).expanduser()
        if not target.is_file() or target.suffix.lower() != WORKSPACE_EXTENSION:
            return _json_error("Not a workspace file")
        new_name = name.strip()
        if not new_name:
            return _json_error("Name cannot be empty")
        if "/" in new_name or "\\" in new_name:
            return _json_error("Name cannot contain path separators")
        if not new_name.lower().endswith(WORKSPACE_EXTENSION):
            new_name += WORKSPACE_EXTENSION
        dest = target.with_name(new_name)
        if dest == target:
            return json.dumps(
                {"path": str(target), "name": target.stem, "recent": self._recent.load()}
            )
        if dest.exists():
            return _json_error(f"Already exists: {dest.name}")
        try:
            target.rename(dest)
        except OSError as exc:
            return _json_error(exc)
        self._recent.forget(target)
        recent = self._recent.remember(dest, dest.stem)
        return json.dumps({"path": str(dest), "name": dest.stem, "recent": recent})

    def recentWorkspaces(self) -> str:
        return json.dumps({"recent": self._recent.load()})

    def forgetWorkspace(self, path: str) -> str:
        return json.dumps({"recent": self._recent.forget(path)})

    def readFile(self, path: str) -> str:
        target = Path(path).expanduser()
        try:
            return json.dumps(_file_payload(target))
        except OSError as exc:
            return _json_error(exc)

    def writeFile(self, path: str, content: str) -> str:
        target = Path(path).expanduser()
        try:
            target.write_text(content, encoding="utf-8")
        except OSError as exc:
            return _json_error(exc)
        return json.dumps({"path": str(target), "name": target.name})

    def createFile(self, path: str) -> str:
        target = Path(path).expanduser()
        try:
            target.touch(exist_ok=False)
        except OSError as exc:
            return _json_error(exc)
        return json.dumps({"path": str(target), "name": target.name})

    def createFolder(self, path: str) -> str:
        target = Path(path).expanduser()
        try:
            target.mkdir()
        except OSError as exc:
            return _json_error(exc)
        return json.dumps({"path": str(target), "name": target.name})

    def renamePath(self, path: str, name: str) -> str:
        target = Path(path).expanduser()
        try:
            dest = target.with_name(name)
        except ValueError as exc:
            return _json_error(exc)
        if dest.exists():
            return _json_error(f"Already exists: {dest.name}")
        try:
            target.rename(dest)
        except OSError as exc:
            return _json_error(exc)
        return json.dumps({"path": str(dest), "name": dest.name, "oldPath": str(target)})

    def deletePath(self, path: str) -> str:
        target = Path(path).expanduser()
        try:
            if target.is_dir():
                shutil.rmtree(target)
            else:
                target.unlink()
        except OSError as exc:
            return _json_error(exc)
        return json.dumps({"path": str(target), "deleted": True})


def _file_payload(path: Path) -> dict:
    return {
        "path": str(path),
        "name": path.name,
        "content": path.read_text(encoding="utf-8", errors="replace"),
        "binary": _is_binary(path),
    }


def _json_error(exc: object) -> str:
    return json.dumps({"cancelled": True, "error": str(exc)})


def _gui() -> str | None:
    """Skip pywebview's GTK probe on Linux: the ui extra installs Qt."""
    if os.environ.get("PYWEBVIEW_GUI"):
        return None
    return "qt" if sys.platform.startswith("linux") else None


ENGINE_SMOKE_SOURCE = """
.text
main:
    li   $t0, 2
    addi $t1, $t0, 3
    li   $v0, 10
    syscall
"""


def _engine_smoke(api: MothApi) -> tuple[bool, str]:
    """Assemble and step a tiny program inside the running app.

    ``li`` is a pseudo instruction, so this reads PseudoOps.txt and catches a
    bundle that is missing engine data even when the window still loads.
    """
    try:
        assembled = json.loads(api.assemble(ENGINE_SMOKE_SOURCE))
    except Exception as exc:
        return False, f"engine assemble raised {exc}"
    if assembled.get("errors"):
        return False, f"engine errors={assembled['errors']!r}"
    snapshot: dict = {}
    for _ in range(10):
        snapshot = json.loads(api.step())
        if snapshot.get("status") in {"finished", "halted", "error"}:
            break
    result = snapshot.get("registers", {}).get("$t1")
    if snapshot.get("status") != "finished" or result != 5:
        return False, f"engine status={snapshot.get('status')!r} $t1={result!r}"
    return True, "engine=ok"


def _smoke_test(index: Path, api: MothApi) -> int:
    """Open the real UI, confirm React and the bridge loaded, then exit.

    Used by CI to prove the desktop window starts and serves the built web
    assets, including inside the PyInstaller bundle.
    """
    import webview

    window = webview.create_window(
        "Moth IDE",
        url=str(index),
        js_api=api,
        width=1024,
        height=700,
        hidden=True,
        http_port=0,
        background_color="#0a0a0a",
    )
    api._window = window
    passed = False
    reloaded = False
    started = time.monotonic()

    def check() -> None:
        nonlocal passed, reloaded
        deadline = time.monotonic() + 30
        detail = "timed out"
        while time.monotonic() < deadline:
            try:
                title = window.evaluate_js("document.title")
                root = window.evaluate_js("document.getElementById('root')?.children.length ?? 0")
                bridge = window.evaluate_js("!!(window.pywebview && window.pywebview.api)")
                detail = f"title={title!r} root={root!r} bridge={bridge!r}"
                if title == "Moth IDE" and int(root or 0) > 0 and bridge:
                    passed = True
                    break
                if not reloaded and time.monotonic() - started > 3:
                    # The local HTTP server can still be binding when the first
                    # load fires on a slow runner. Reload once it is definitely up.
                    window.load_url(str(index))
                    reloaded = True
            except Exception as exc:
                detail = str(exc)
            time.sleep(0.5)
        engine_ok, engine_detail = _engine_smoke(api)
        passed = passed and engine_ok
        detail = f"{detail} {engine_detail}"
        print(f"SMOKE_{'OK' if passed else 'FAIL'} {detail}", flush=True)
        window.destroy()

    webview.start(check, debug=False, gui=_gui())
    return 0 if passed else 1


def _prepare_qt_app() -> None:
    """Pin the Qt app-id to `moth-ide` before pywebview creates the app.

    Wayland bars look apps up by app-id, not by the per-window icon; without
    this the app-id is `python3` (dev) or the binary name (frozen).
    """
    if not sys.platform.startswith("linux"):
        return
    if os.environ.get("PYWEBVIEW_GUI") not in (None, "qt"):
        return
    if not (os.environ.get("WAYLAND_DISPLAY") or os.environ.get("DISPLAY")):
        return
    try:
        from qtpy.QtWidgets import QApplication
    except Exception:
        return
    app = QApplication.instance()
    if app is None:
        app = QApplication(sys.argv)
        globals()["_qt_app"] = app  # keep the singleton alive for pywebview
    app.setApplicationName("moth-ide")
    app.setDesktopFileName("moth-ide")


def _hold_windows_app_mutex() -> None:
    """Keep the installer's AppMutex present while the Windows IDE is open."""
    global _app_mutex_handle
    if sys.platform != "win32":
        return
    import ctypes

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.CreateMutexW.argtypes = (ctypes.c_void_p, ctypes.c_bool, ctypes.c_wchar_p)
    kernel32.CreateMutexW.restype = ctypes.c_void_p
    _app_mutex_handle = kernel32.CreateMutexW(None, False, _APP_MUTEX_NAME)
    if not _app_mutex_handle:
        raise ctypes.WinError(ctypes.get_last_error())


def _wire_window_chrome(window, api: MothApi) -> None:
    """Cancel OS closes and re-ask through the UI, which saves then confirms
    via windowClose. No UI yet means close now, never trap the window."""

    def on_closing() -> bool:
        if api._close_confirmed:
            return True

        def ask() -> None:
            try:
                prepared = window.evaluate_js(
                    "window.__mothPrepareClose ? (window.__mothPrepareClose(), true) : false"
                )
            except Exception:
                prepared = False
            if prepared is not True:
                api.windowClose()

        threading.Thread(target=ask, daemon=True, name="moth-close").start()
        return False

    def notify_maximized(value: bool) -> None:
        api._window_maximized = value
        try:
            window.evaluate_js(
                f"window.__mothSetMaximized && window.__mothSetMaximized({str(value).lower()})"
            )
        except Exception:
            pass

    window.events.closing += on_closing
    window.events.maximized += lambda: notify_maximized(True)
    window.events.restored += lambda: notify_maximized(False)


def main() -> int:
    if "--moth-file-dialog" in sys.argv:
        # Frozen-build dialog subprocess entry point (see _show_dialog).
        from moth.file_dialog import main as dialog_main

        return dialog_main(sys.argv)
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
    if "--smoke-test" in sys.argv:
        if not index.is_file():
            print("Moth web UI is not built; run pnpm --dir web run build", file=sys.stderr)
            return 1
        return _smoke_test(index, api)
    _hold_windows_app_mutex()
    if index.is_file():
        window = webview.create_window(
            "Moth IDE",
            url=str(index),
            js_api=api,
            width=1440,
            height=900,
            min_size=(1100, 700),
            frameless=True,
            easy_drag=False,
            background_color="#0a0a0a",
            text_select=True,
        )
        api._window = window
    else:
        window = webview.create_window(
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
            frameless=True,
            easy_drag=False,
            text_select=True,
        )
        api._window = window
    _wire_window_chrome(window, api)
    _prepare_qt_app()
    storage_path = _data_dir() / "webview"
    storage_path.mkdir(parents=True, exist_ok=True)
    webview.start(
        debug=False,
        gui=_gui(),
        icon=_icon_path(),
        private_mode=False,
        storage_path=str(storage_path),
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())

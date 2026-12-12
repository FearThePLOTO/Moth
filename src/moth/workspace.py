"""Recent workspace registry for the desktop app.

Workspaces are ordinary folders. The registry is a small JSON file in the
per-user config directory, so it survives restarts and never lives inside a
project the user might delete.
"""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

MAX_RECENT = 10
REGISTRY_NAME = "workspaces.json"
WORKSPACE_EXTENSION = ".moth-workspace"


def config_dir() -> Path:
    if sys.platform == "win32":
        base = os.environ.get("APPDATA") or Path.home() / "AppData" / "Roaming"
    elif sys.platform == "darwin":
        base = Path.home() / "Library" / "Application Support"
    else:
        base = os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config"
    return Path(base) / "Moth"


def _key(path: str | Path) -> str:
    try:
        resolved = Path(path).expanduser().resolve()
    except (OSError, ValueError):
        resolved = Path(path).expanduser()
    return os.path.normcase(str(resolved))


def _clean(entries: object) -> list[dict]:
    if not isinstance(entries, list):
        return []
    out: list[dict] = []
    seen: set[str] = set()
    for entry in entries:
        if not isinstance(entry, dict):
            continue
        path = entry.get("path")
        if not isinstance(path, str) or not path:
            continue
        # Only saved workspace files belong in the list; plain folders are
        # opened directly and are not saved workspaces.
        if Path(path).suffix.lower() != WORKSPACE_EXTENSION:
            continue
        key = _key(path)
        if key in seen:
            continue
        seen.add(key)
        stamp = entry.get("lastOpened")
        out.append(
            {
                "path": path,
                "name": str(entry.get("name") or Path(path).stem or path),
                "lastOpened": stamp if isinstance(stamp, int) else 0,
            }
        )
    return out[:MAX_RECENT]


class RecentWorkspaces:
    """Newest-first list of opened workspace folders."""

    def __init__(self, path: Path | None = None) -> None:
        self._path = path or config_dir() / REGISTRY_NAME

    def load(self) -> list[dict]:
        try:
            raw = json.loads(self._path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return []
        entries = _clean(raw.get("recent") if isinstance(raw, dict) else raw)
        return sorted(entries, key=lambda entry: entry["lastOpened"], reverse=True)

    def remember(self, root: Path, name: str | None = None) -> list[dict]:
        resolved = root.expanduser().resolve()
        entries = [entry for entry in self.load() if _key(entry["path"]) != _key(resolved)]
        default_name = (
            resolved.stem if resolved.suffix.lower() == WORKSPACE_EXTENSION else resolved.name
        )
        entries.insert(
            0,
            {
                "path": str(resolved),
                "name": name or default_name or str(resolved),
                "lastOpened": int(time.time()),
            },
        )
        return self._write(entries[:MAX_RECENT])

    def forget(self, path: str | Path) -> list[dict]:
        key = _key(path)
        return self._write([entry for entry in self.load() if _key(entry["path"]) != key])

    def _write(self, entries: list[dict]) -> list[dict]:
        entries = entries[:MAX_RECENT]
        try:
            self._path.parent.mkdir(parents=True, exist_ok=True)
            temp = self._path.with_name(self._path.name + ".tmp")
            temp.write_text(json.dumps({"recent": entries}, indent=2), encoding="utf-8")
            temp.replace(self._path)
        except OSError:
            # A read-only config dir must not stop the user opening a folder.
            pass
        return entries

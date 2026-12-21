#!/usr/bin/env python3
"""Trim unused Qt/Qt WebEngine files from the Linux PyInstaller onedir bundle.

Run after PyInstaller: ``python packaging/trim_bundle.py dist/MothIDE``. The
bundle only needs the Qt modules imported by pywebview, the WebEngine widget
stack, English WebEngine locales, and the Tcl/Tk runtime used by the file
dialog subprocess. Everything else (extra locales, QML/Quick3D/Charts,
Qt translation catalogs, the GTK3 theme plugin and its ICU 78 dependency
chain, and devtools resources) is removed. Non-Linux bundles are untouched.
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
from pathlib import Path, PurePosixPath

_REQUIRED = (
    "MothIDE",
    "_internal/web/dist/index.html",
    "_internal/web/dist/moth-icon.png",
    "_internal/moth/asm/PseudoOps.txt",
    "_internal/PySide6/QtWebEngineCore.abi3.so",
    "_internal/PySide6/Qt/libexec/QtWebEngineProcess",
    "_internal/PySide6/Qt/plugins/platforms/libqxcb.so",
    "_internal/PySide6/Qt/plugins/platforms/libqwayland.so",
    "_internal/PySide6/Qt/plugins/platforms/libqoffscreen.so",
    "_internal/PySide6/Qt/translations/qtwebengine_locales/en-US.pak",
    "_internal/PySide6/Qt/resources/qtwebengine_resources.pak",
    "_internal/PySide6/Qt/resources/icudtl.dat",
)

_KEPT_TRANSLATIONS = {
    "PySide6/Qt/translations/qtwebengine_locales/en-US.pak",
    "PySide6/Qt/translations/qtwebengine_locales/en-GB.pak",
    "PySide6/Qt/translations/qtwebengine_en.qm",
}

# Files that are never loaded by Moth's window stack.
_DROPPED_FILES = {
    "PySide6/Qt/resources/qtwebengine_devtools_resources.pak",
    "PySide6/Qt/plugins/platformthemes/libqgtk3.so",
}

_NEEDED_RE = re.compile(r"Shared library: \[([^\]]+)\]")
_SONAME_RE = re.compile(r"\(SONAME\)\s+Library soname: \[([^\]]+)\]")


def _is_elf(path: Path) -> bool:
    try:
        with path.open("rb") as handle:
            return handle.read(4) == b"\x7fELF"
    except OSError:
        return False


def _elf_links(path: Path) -> tuple[list[str], str | None]:
    try:
        proc = subprocess.run(
            ["readelf", "-d", str(path)],
            capture_output=True,
            text=True,
            check=False,
        )
    except FileNotFoundError as exc:
        raise SystemExit("trim_bundle: readelf (binutils) is required on Linux") from exc
    needed = _NEEDED_RE.findall(proc.stdout)
    soname = _SONAME_RE.search(proc.stdout)
    return needed, soname.group(1) if soname else None


def _drop_data(rel: str) -> bool:
    if rel.startswith("PySide6/Qt/qml/"):
        return True
    if rel.startswith("PySide6/Qt/translations/"):
        return rel not in _KEPT_TRANSLATIONS
    if rel.startswith("PySide6/Qt/plugins/qmltooling/"):
        return True
    return rel in _DROPPED_FILES


def _is_root(rel: str) -> bool:
    name = PurePosixPath(rel).name
    if rel == "MothIDE" or name.startswith("libpython3."):
        return True
    if re.match(r"python3\.\d+/lib-dynload/", rel) and rel.endswith(".so"):
        return True
    if rel.startswith("PySide6/") and rel.endswith(".abi3.so"):
        return True
    if rel.startswith("shiboken6/") and ".so" in name:
        return True
    if rel.startswith("PySide6/Qt/plugins/") and rel.endswith(".so"):
        return True
    if rel.startswith("PySide6/Qt/libexec/") and rel != "PySide6/Qt/libexec/qt.conf":
        return True
    if rel.startswith("PySide6/libpyside6") and ".so" in name:
        return True
    # Loaded with dlopen/QLibrary at runtime rather than DT_NEEDED.
    if name.startswith(("libssl.so.", "libcrypto.so.", "libsoftokn3.so", "libfreebl")):
        return True
    return name == "libnssckbi.so"


def _format_bytes(count: int) -> str:
    return f"{count / 1e6:.1f} MB"


def trim_bundle(bundle: Path) -> None:
    internal = bundle / "_internal"
    if not internal.is_dir():
        raise SystemExit(f"trim_bundle: not a PyInstaller bundle: {bundle}")

    files = sorted(path for path in internal.rglob("*") if path.is_file())
    links: dict[str, list[str]] = {}
    sonames: dict[str, str] = {}
    for path in files:
        rel = path.relative_to(internal).as_posix()
        if _drop_data(rel) or not _is_elf(path):
            continue
        needed, soname = _elf_links(path)
        links[rel] = needed
        sonames.setdefault(PurePosixPath(rel).name, rel)
        if soname:
            sonames[soname] = rel

    roots = [path.relative_to(internal).as_posix() for path in files]
    stack = [rel for rel in roots if _is_root(rel)]
    reachable: set[str] = set()
    while stack:
        rel = stack.pop()
        if rel in reachable:
            continue
        reachable.add(rel)
        for needed in links.get(rel, ()):
            target = sonames.get(needed)
            if target and target not in reachable:
                stack.append(target)

    removed = 0
    freed = 0
    for path in files:
        rel = path.relative_to(internal).as_posix()
        drop = _drop_data(rel) or (rel in links and rel not in reachable)
        if not drop:
            continue
        freed += path.stat().st_size
        path.unlink()
        removed += 1

    for directory in sorted(
        (path for path in internal.rglob("*") if path.is_dir()),
        key=lambda path: len(path.parts),
        reverse=True,
    ):
        try:
            directory.rmdir()
        except OSError:
            pass

    for required in _REQUIRED:
        if not (bundle / required).exists():
            raise SystemExit(f"trim_bundle: trimmed bundle is missing {required}")

    remaining = os.path.getsize(bundle / "MothIDE")
    remaining += sum(path.stat().st_size for path in internal.rglob("*") if path.is_file())
    print(
        f"trim_bundle: removed {removed} files ({_format_bytes(freed)}); "
        f"bundle {_format_bytes(remaining)}"
    )


def main(argv: list[str] | None = None) -> int:
    args = list(sys.argv if argv is None else argv)
    bundle = Path(args[1]) if len(args) > 1 else Path("dist/MothIDE")
    if not sys.platform.startswith("linux"):
        print("trim_bundle: not Linux, skipping")
        return 0
    trim_bundle(bundle)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

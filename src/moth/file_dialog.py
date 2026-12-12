"""Native file dialog helper, run in a separate process by moth.desktop.

A tiny standalone Tkinter dialog runner. It lives in its own process so the
dialog gets a normal GUI main thread regardless of which thread in the
pywebview app requested it (pywebview's Windows backend runs its dialogs on
the calling JS-bridge thread, where WinForms dialogs block invisibly).

Invoked as::

    python -c "from moth.file_dialog import main; main()" --moth-file-dialog <kind> <json>

or, in the frozen PyInstaller build, as ``MothIDE.exe --moth-file-dialog ...``
(desktop.main dispatches here before opening any window). Prints the chosen
path on stdout; prints nothing when the user cancels.
"""

from __future__ import annotations

import json
import sys


def _tk_filetypes(entries) -> list[tuple[str, str]]:
    converted = []
    for entry in entries or []:
        if "(" in entry and entry.endswith(")"):
            desc, _, rest = entry.partition("(")
            patterns = rest[:-1].strip().replace(";", " ")
            converted.append((desc.strip(), patterns))
        else:
            converted.append((str(entry), "*.*"))
    return converted or [("All files", "*.*")]


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv if argv is None else argv)
    try:
        index = argv.index("--moth-file-dialog")
        kind = argv[index + 1]
        payload = json.loads(argv[index + 2]) if len(argv) > index + 2 else {}
    except (ValueError, IndexError, json.JSONDecodeError):
        return 2

    import tkinter
    from tkinter import filedialog

    root = tkinter.Tk()
    try:
        root.attributes("-topmost", True)
    except tkinter.TclError:
        pass
    root.withdraw()
    try:
        filetypes = _tk_filetypes(payload.get("file_types", []))
        if kind == "folder":
            result = filedialog.askdirectory(parent=root)
        elif kind == "save":
            result = filedialog.asksaveasfilename(
                parent=root,
                initialfile=payload.get("save_filename") or "main.asm",
                defaultextension=payload.get("default_extension") or ".asm",
                filetypes=filetypes,
            )
        else:
            result = filedialog.askopenfilename(parent=root, filetypes=filetypes)
    finally:
        root.destroy()
    if result:
        # Write UTF-8 bytes explicitly: Windows consoles default to cp1252,
        # which cannot encode paths containing e.g. Arabic characters.
        sys.stdout.buffer.write((result + "\n").encode("utf-8"))
        sys.stdout.buffer.flush()
    return 0


if __name__ == "__main__":
    sys.exit(main())

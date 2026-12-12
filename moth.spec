# -*- mode: python -*-
"""PyInstaller spec for the Moth IDE desktop app (onedir build).

Build the web UI first (`pnpm --dir web run build`), then run:

    python -m PyInstaller moth.spec --noconfirm

Output: dist/MothIDE/MothIDE.exe (folder distribution, zip it to share).
"""

from PyInstaller.utils.hooks import collect_all

datas = [
    ("web/dist", "web/dist"),
    # Window/taskbar icon for the frozen app (also embedded in the exe).
    ("moth.ico", "."),
    # Assembler pseudo-op table loaded at import time by moth.asm.pseudo.
    ("src/moth/asm/PseudoOps.txt", "moth/asm"),
]
binaries = []
hiddenimports = []
for package in ("webview",):
    pkg_datas, pkg_binaries, pkg_hidden = collect_all(package)
    datas += pkg_datas
    binaries += pkg_binaries
    hiddenimports += pkg_hidden

a = Analysis(
    ["src/moth/desktop.py"],
    pathex=["src"],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    exclude_binaries=True,
    noarchive=False,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="MothIDE",
    icon="moth.ico",
    version="version_info.txt",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=True,
    upx_exclude=[],
    name="MothIDE",
)

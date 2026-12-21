"""Tests for the release packaging helpers in packaging/."""

import importlib.util
from pathlib import Path

_PACKAGING = Path(__file__).resolve().parents[1] / "packaging"


def _load(name: str):
    spec = importlib.util.spec_from_file_location(name, _PACKAGING / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


trim = _load("trim_bundle")


def test_drop_data_keeps_english_webengine_locales_and_drops_the_rest():
    assert not trim._drop_data("PySide6/Qt/translations/qtwebengine_locales/en-US.pak")
    assert not trim._drop_data("PySide6/Qt/translations/qtwebengine_en.qm")
    assert trim._drop_data("PySide6/Qt/translations/qtwebengine_locales/de.pak")
    assert trim._drop_data("PySide6/Qt/qml/QtQuick/Controls/libqtquickcontrols2plugin.so")
    assert trim._drop_data("PySide6/Qt/plugins/qmltooling/libqmldbg_tcp.so")
    assert trim._drop_data("PySide6/Qt/plugins/platformthemes/libqgtk3.so")
    assert not trim._drop_data("PySide6/Qt/plugins/platforms/libqxcb.so")


def test_is_root_keeps_runtime_loaded_libraries_and_python_extensions():
    assert trim._is_root("MothIDE")
    assert trim._is_root("libpython3.12.so.1.0")
    assert trim._is_root("python3.12/lib-dynload/_tkinter.cpython-312-x86_64-linux-gnu.so")
    assert trim._is_root("libssl.so.3")
    assert trim._is_root("libnssckbi.so")
    assert trim._is_root("PySide6/Qt/plugins/platforms/libqxcb.so")
    assert trim._is_root("PySide6/Qt/libexec/QtWebEngineProcess")
    assert not trim._is_root("libQt6Quick3D.so.6")
    assert not trim._is_root("PySide6/Qt/translations/qtwebengine_de.qm")

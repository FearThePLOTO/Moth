import sys
import time
from pathlib import Path

from moth.desktop import MothApi, _icon_path, _wire_window_chrome


class _HandlerList(list):
    def __iadd__(self, item):
        self.append(item)
        return self


class FakeWindow:
    def __init__(self):
        self.calls = []
        self.closing = _HandlerList()
        self.maximized = _HandlerList()
        self.restored = _HandlerList()
        self.events = self
        self.js = []
        self.destroyed = False

    def minimize(self):
        self.calls.append(("minimize",))

    def maximize(self):
        self.calls.append(("maximize",))

    def restore(self):
        self.calls.append(("restore",))

    def move(self, x, y):
        self.calls.append(("move", x, y))

    def resize(self, width, height, fix_point=None):
        self.calls.append(("resize", width, height))

    def destroy(self):
        self.destroyed = True
        self.calls.append(("destroy",))

    def evaluate_js(self, script):
        self.js.append(script)
        return True


def _api_with_window():
    api = MothApi()
    window = FakeWindow()
    api._window = window
    return api, window


def test_icon_path_exists():
    icon_path = _icon_path()
    if sys.platform == "win32":
        # Windows uses the icon embedded in the executable. Passing moth.ico
        # to pywebview's WinForms backend crashes in System.Drawing.Icon.
        assert icon_path is None
    else:
        assert icon_path is not None
        assert Path(icon_path).is_file()


def test_window_controls_delegate_to_native_window():
    api, window = _api_with_window()
    assert api.windowMinimize() is True
    assert api.windowToggleMaximize() is True
    assert api.windowIsMaximized() is True
    assert api.windowToggleMaximize() is False
    assert api.windowMove(10, 20) is True
    assert api.windowSetBounds(5, 6, 1200, 800) is True
    assert window.calls == [
        ("minimize",),
        ("maximize",),
        ("restore",),
        ("move", 10, 20),
        ("resize", 1200, 800),
        ("move", 5, 6),
    ]


def test_window_controls_without_window_are_noops():
    api = MothApi()
    assert api.windowMinimize() is False
    assert api.windowToggleMaximize() is False
    assert api.windowMove(0, 0) is False
    assert api.windowSetBounds(0, 0, 800, 600) is False


def test_confirmed_close_destroys_window_once():
    api, window = _api_with_window()
    assert api.windowClose() is True
    assert api._close_confirmed is True
    assert window.destroyed is True


def test_os_close_is_cancelled_and_asks_ui_to_save():
    api, window = _api_with_window()
    _wire_window_chrome(window, api)
    assert len(window.closing) == 1
    # First OS close: cancelled so the UI can save, then it asks.
    assert window.closing[0]() is False
    deadline = time.monotonic() + 2
    while not window.js and time.monotonic() < deadline:
        time.sleep(0.01)
    assert any("__mothPrepareClose" in script for script in window.js)
    # After the UI confirms, the same handler lets the close through.
    api._close_confirmed = True
    assert window.closing[0]() is True


def test_os_close_without_ui_falls_back_to_closing():
    api, window = _api_with_window()
    _wire_window_chrome(window, api)
    window.evaluate_js = lambda script: False  # no __mothPrepareClose in page
    assert window.closing[0]() is False
    deadline = time.monotonic() + 2
    while not window.destroyed and time.monotonic() < deadline:
        time.sleep(0.01)
    assert window.destroyed is True
    assert api._close_confirmed is True

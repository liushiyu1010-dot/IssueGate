from __future__ import annotations

import importlib
import json
import sys
from pathlib import Path


CLIENT_ROOT = Path(__file__).resolve().parents[1]


def _desktop_module(name: str):
    module_path = CLIENT_ROOT / "desktop" / f"{name}.py"
    assert module_path.is_file(), f"Desktop module has not been implemented yet: {module_path}"
    if str(CLIENT_ROOT) not in sys.path:
        sys.path.insert(0, str(CLIENT_ROOT))
    return importlib.import_module(f"desktop.{name}")


class Event:
    def __init__(self) -> None:
        self.handlers = []

    def __iadd__(self, handler):
        self.handlers.append(handler)
        return self

    def emit(self, *args):
        return [handler(*args) for handler in self.handlers]


class Events:
    def __init__(self) -> None:
        self.closing = Event()
        self.moved = Event()
        self.maximized = Event()
        self.restored = Event()
        self.minimized = Event()
        self.loaded = Event()


class FakeWindow:
    def __init__(self, **options) -> None:
        self.options = options
        self.events = Events()
        self.x = options.get("x", 0) or 0
        self.y = options.get("y", 0) or 0
        self.on_top = options.get("on_top", False)
        self.visible = not options.get("hidden", False)
        self.destroyed = False
        self.evaluated_scripts = []
        self.show_calls = 0
        self.hide_calls = 0

    def show(self) -> None:
        self.visible = True
        self.show_calls += 1

    def hide(self) -> None:
        self.visible = False
        self.hide_calls += 1

    def restore(self) -> None:
        self.visible = True

    def destroy(self) -> None:
        self.destroyed = True

    def evaluate_js(self, script: str) -> None:
        self.evaluated_scripts.append(script)


class FakeHotkey:
    def __init__(self, callback) -> None:
        self.callback = callback
        self.started = False
        self.stopped = False

    def start(self) -> None:
        self.started = True

    def stop(self) -> None:
        self.stopped = True


def _manager(tmp_path: Path, *, stop_service=None):
    window_manager = _desktop_module("window_manager")
    created = []
    hotkeys = []

    def create_window(**options):
        window = FakeWindow(**options)
        created.append(window)
        return window

    def make_hotkey(callback):
        hotkey = FakeHotkey(callback)
        hotkeys.append(hotkey)
        return hotkey

    manager = window_manager.WindowManager(
        create_window=create_window,
        main_url="http://127.0.0.1:43123/",
        state_path=tmp_path / "window-state.json",
        hotkey_factory=make_hotkey,
        stop_service=stop_service,
    )
    return manager, created, hotkeys


def test_creates_one_main_and_one_hidden_440_by_660_assistant(tmp_path: Path) -> None:
    manager, created, _ = _manager(tmp_path)

    main, assistant = manager.create_windows()
    assert manager.create_windows() == (main, assistant)
    assert len(created) == 2
    assert main.options["width"] >= 960
    assert main.options["maximized"] is True
    assert assistant.options["width"] == 440
    assert assistant.options["height"] == 660
    assert assistant.options["hidden"] is True
    assert assistant.options["url"].startswith("http://127.0.0.1:43123/?window=assistant")


def test_ignores_windows_offscreen_position_sentinel(tmp_path: Path) -> None:
    (tmp_path / "window-state.json").write_text(
        json.dumps({"main": {"x": -32000, "y": -32000}, "assistant": {"x": 120, "y": 80}}),
        encoding="utf-8",
    )
    manager, created, _ = _manager(tmp_path)
    main, assistant = manager.create_windows()

    assert main.options["x"] is None
    assert main.options["y"] is None
    assert assistant.options["x"] == 120
    assert assistant.options["y"] == 80


def test_assistant_reopens_the_same_window_and_main_close_hides_to_tray(tmp_path: Path) -> None:
    manager, created, _ = _manager(tmp_path)
    main, assistant = manager.create_windows()

    manager.show_assistant()
    manager.show_assistant()
    assert len(created) == 2
    assert assistant.visible is True
    assert assistant.show_calls == 2

    main.visible = True
    results = main.events.closing.emit()
    assert results == [False]
    assert main.visible is False
    assistant.visible = True
    assert assistant.events.closing.emit() == [False]
    assert assistant.visible is False
    manager.show_assistant()
    assert len(created) == 2
    assert manager.exiting is False


def test_hotkey_and_topmost_state_are_persisted_without_other_data(tmp_path: Path) -> None:
    manager, _, hotkeys = _manager(tmp_path)
    main, assistant = manager.create_windows()
    manager.start_hotkey()
    assert hotkeys[0].started is True

    manager.set_assistant_on_top(True)
    main.events.moved.emit(120, 80)
    assistant.events.moved.emit(900, 140)
    manager.save_window_state()

    state = json.loads((tmp_path / "window-state.json").read_text(encoding="utf-8"))
    assert state == {
        "main": {"x": 120, "y": 80},
        "assistant": {"x": 900, "y": 140},
        "assistant_on_top": True,
        "remember_window_position": True,
        "startup_assistant": False,
    }

    hotkeys[0].callback()
    assert assistant.visible is True
    hotkeys[0].callback()
    assert assistant.visible is False
    manager.stop_hotkey()
    assert hotkeys[0].stopped is True


def test_startup_and_position_preferences_survive_restart_and_control_recording(tmp_path: Path) -> None:
    manager, created, _ = _manager(tmp_path)
    manager.create_windows()
    manager.set_remember_window_position(False)
    manager.set_startup_assistant(True)
    manager._record_position("main", 700, 500)
    assert manager._positions.get("main") is None
    state = json.loads((tmp_path / "window-state.json").read_text(encoding="utf-8"))
    assert state["remember_window_position"] is False
    assert state["startup_assistant"] is True

    restored, _, _ = _manager(tmp_path)
    assert restored.remember_window_position is False
    assert restored.startup_assistant is True
    _, assistant = restored.create_windows()
    assert assistant.options["hidden"] is False
    assert restored.assistant_visible is True


def test_exit_is_idempotent_stops_only_owned_service_and_all_windows(tmp_path: Path) -> None:
    stopped = []
    manager, created, _ = _manager(tmp_path, stop_service=lambda: stopped.append("owned-service"))
    manager.create_windows()

    manager.exit()
    manager.exit()

    assert stopped == ["owned-service"]
    assert manager.exiting is True
    assert all(window.destroyed for window in created)


def test_webview_shutdown_callback_is_compatible_with_pywebview_versions() -> None:
    entry = _desktop_module("entry")
    calls: list[str] = []

    callback = entry.webview_shutdown_callback(object())
    assert callable(callback)
    callback()
    assert calls == []

    callback = entry.webview_shutdown_callback(type("WebView", (), {"destroy": lambda self: calls.append("destroy")})())
    callback()
    assert calls == ["destroy"]


def test_native_main_window_state_syncs_workbench_layout_and_survives_minimize(tmp_path: Path) -> None:
    manager, created, _ = _manager(tmp_path)
    main, _ = manager.create_windows()

    main.events.maximized.emit()
    assert len(main.evaluated_scripts) == 1
    assert main.evaluated_scripts, "the native layout event should reach the loaded WebView"
    assert 'IssueGateWindowLayout = "maximized"' in main.evaluated_scripts[-1]
    assert 'data-layout' in main.evaluated_scripts[-1]

    main.events.minimized.emit()
    main.events.restored.emit()
    assert main.evaluated_scripts, "the native layout event should reach the loaded WebView"
    assert 'IssueGateWindowLayout = "maximized"' in main.evaluated_scripts[-1]

    main.events.restored.emit()
    assert 'IssueGateWindowLayout = "windowed"' in main.evaluated_scripts[-1]


def test_loaded_main_window_receives_current_layout_state(tmp_path: Path) -> None:
    manager, created, _ = _manager(tmp_path)
    main, _ = manager.create_windows()

    main.events.maximized.emit()
    main.events.loaded.emit()

    assert main.evaluated_scripts, "the native layout event should reach the loaded WebView"
    assert 'IssueGateWindowLayout = "maximized"' in main.evaluated_scripts[-1]

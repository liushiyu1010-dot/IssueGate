"""Manage the main window, floating assistant, tray, and global hotkey."""

from __future__ import annotations

import ctypes
import json
import os
from pathlib import Path
import threading
from typing import Any, Callable
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit


def default_window_state_path() -> Path:
    root = Path(os.getenv("LOCALAPPDATA") or (Path.home() / "AppData" / "Local"))
    return root / "IssueGate" / "window-state.json"


def _position(value: Any) -> dict[str, int] | None:
    if not isinstance(value, dict):
        return None
    x, y = value.get("x"), value.get("y")
    if type(x) is not int or type(y) is not int:
        return None
    # Windows uses -32000 for an unavailable/off-screen window position in
    # several APIs. Never restore that sentinel (or similarly extreme values)
    # because pywebview will create a valid window that cannot be reached from
    # the taskbar.
    if not (-10000 <= x <= 32000 and -10000 <= y <= 32000):
        return None
    return {"x": x, "y": y}


class GlobalHotkey:
    """Register Ctrl+Shift+G with the native Windows hotkey API."""

    HOTKEY_ID = 0x4951
    MOD_CONTROL = 0x0002
    MOD_SHIFT = 0x0004
    MOD_NOREPEAT = 0x4000
    WM_HOTKEY = 0x0312
    WM_QUIT = 0x0012
    PM_REMOVE = 0x0001
    VK_G = 0x47

    def __init__(self, callback: Callable[[], None]) -> None:
        self.callback = callback
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self.registered = False
        self._thread_id: int | None = None

    def start(self) -> bool:
        if os.name != "nt":
            return False
        if self._thread is not None and self._thread.is_alive():
            return self.registered
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, name="issuegate-hotkey", daemon=True)
        self._thread.start()
        self._thread.join(timeout=0.3)
        return self.registered

    def _run(self) -> None:
        class Point(ctypes.Structure):
            _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]

        class Message(ctypes.Structure):
            _fields_ = [
                ("hwnd", ctypes.c_void_p),
                ("message", ctypes.c_uint),
                ("wParam", ctypes.c_size_t),
                ("lParam", ctypes.c_ssize_t),
                ("time", ctypes.c_uint),
                ("pt", Point),
            ]

        user32 = ctypes.WinDLL("user32", use_last_error=True)
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel32.GetCurrentThreadId.restype = ctypes.c_uint
        self._thread_id = int(kernel32.GetCurrentThreadId())
        register = user32.RegisterHotKey
        register.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_uint, ctypes.c_uint]
        register.restype = ctypes.c_int
        self.registered = bool(
            register(
                None,
                self.HOTKEY_ID,
                self.MOD_CONTROL | self.MOD_SHIFT | self.MOD_NOREPEAT,
                self.VK_G,
            )
        )
        if not self.registered:
            return
        peek = user32.PeekMessageW
        peek.argtypes = [ctypes.POINTER(Message), ctypes.c_void_p, ctypes.c_uint, ctypes.c_uint, ctypes.c_uint]
        peek.restype = ctypes.c_int
        unregister = user32.UnregisterHotKey
        unregister.argtypes = [ctypes.c_void_p, ctypes.c_int]
        try:
            while not self._stop.is_set():
                message = Message()
                while peek(ctypes.byref(message), None, 0, 0, self.PM_REMOVE):
                    if message.message == self.WM_HOTKEY and message.wParam == self.HOTKEY_ID:
                        try:
                            self.callback()
                        except Exception:
                            pass
                    elif message.message == self.WM_QUIT:
                        self._stop.set()
                        break
                self._stop.wait(0.05)
        finally:
            unregister(None, self.HOTKEY_ID)
            self.registered = False

    def stop(self, timeout: float = 1) -> None:
        self._stop.set()
        if self._thread is not None:
            self._thread.join(timeout=timeout)
            self._thread = None


class WindowManager:
    """Own and reuse exactly one main window and one assistant window."""

    def __init__(
        self,
        *,
        create_window: Callable[..., Any],
        main_url: str,
        state_path: Path | str | None = None,
        hotkey_factory: Callable[[Callable[[], None]], Any] = GlobalHotkey,
        tray_factory: Callable[["WindowManager"], Any] | None = None,
        stop_service: Callable[[], None] | None = None,
        on_exit: Callable[[], None] | None = None,
    ) -> None:
        self._create_window = create_window
        self.main_url = main_url
        self.state_path = Path(state_path) if state_path is not None else default_window_state_path()
        self._hotkey_factory = hotkey_factory
        self._tray_factory = tray_factory
        self._stop_service = stop_service
        self._on_exit = on_exit
        self.main_window: Any | None = None
        self.assistant_window: Any | None = None
        self._hotkey: Any | None = None
        self._tray: Any | None = None
        self._lock = threading.RLock()
        self.exiting = False
        self.main_visible = True
        self.assistant_visible = False
        self.assistant_on_top = False
        self.remember_window_position = True
        self.startup_assistant = False
        # The main window opens maximized once on a fresh webview show.  Keep
        # this as a one-shot flag so hiding it to the tray and showing it
        # again preserves the user's manually chosen size/state.
        self._main_startup_maximize_pending = True
        # The layout mode is supplied by the native window state.  It is
        # deliberately independent from resize events so ordinary dragging
        # never causes the page to continuously reflow.
        self._main_layout = "maximized"
        self._main_was_minimized = False
        self._positions: dict[str, dict[str, int]] = {}
        self._load_window_state()

    def _load_window_state(self) -> None:
        try:
            saved = json.loads(self.state_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return
        if not isinstance(saved, dict):
            return
        if type(saved.get("remember_window_position")) is bool:
            self.remember_window_position = saved["remember_window_position"]
        if type(saved.get("startup_assistant")) is bool:
            self.startup_assistant = saved["startup_assistant"]
        for name in ("main", "assistant"):
            position = _position(saved.get(name)) if self.remember_window_position else None
            if position is not None:
                self._positions[name] = position
        self.assistant_on_top = bool(saved.get("assistant_on_top", False))

    def _assistant_url(self) -> str:
        parsed = urlsplit(self.main_url)
        query = dict(parse_qsl(parsed.query, keep_blank_values=True))
        query["window"] = "assistant"
        return urlunsplit((parsed.scheme, parsed.netloc, parsed.path, urlencode(query), parsed.fragment))

    def _attach_events(self, window: Any, name: str) -> None:
        events = getattr(window, "events", None)
        if events is None:
            return
        closing = getattr(events, "closing", None)
        moved = getattr(events, "moved", None)
        shown = getattr(events, "shown", None)
        maximized = getattr(events, "maximized", None)
        restored = getattr(events, "restored", None)
        minimized = getattr(events, "minimized", None)
        loaded = getattr(events, "loaded", None)
        if closing is not None:
            closing += self._on_main_closing if name == "main" else self._on_assistant_closing
        if moved is not None:
            moved += lambda x, y, window_name=name: self._record_position(window_name, x, y)
        if shown is not None and name == "main":
            shown += lambda *args: self._maximize_main_on_startup(window)
        if name == "main":
            if maximized is not None:
                maximized += lambda *args: self._on_main_maximized(window)
            if minimized is not None:
                minimized += lambda *args: self._on_main_minimized()
            if restored is not None:
                restored += lambda *args: self._on_main_restored(window)
            if loaded is not None:
                loaded += lambda *args: self._sync_main_layout(window)

    def _sync_main_layout(self, window: Any | None = None) -> None:
        """Tell the loaded WebView which fixed canvas preset is active."""
        target = window or self.main_window
        if target is None:
            return
        layout = "maximized" if self._main_layout == "maximized" else "windowed"
        script = (
            "(() => {"
            f'window.IssueGateWindowLayout = "{layout}";'
            "document.documentElement.dataset.windowLayout = "
            f'"{layout}";'
            "document.querySelectorAll('.workbench-page').forEach((page) => "
            f'{{ page.dataset.layout = "{layout}"; page.setAttribute("data-layout", "{layout}"); }});'
            "window.dispatchEvent(new CustomEvent('issuegate-window-layout', "
            f"{{ detail: {{ layout: \"{layout}\" }} }}));"
            "})();"
        )
        evaluate = getattr(target, "evaluate_js", None)
        if callable(evaluate):
            try:
                evaluate(script)
            except Exception:
                # A native event can race WebView teardown; layout state will
                # be sent again on the next loaded event.
                pass

    def _on_main_maximized(self, window: Any) -> None:
        with self._lock:
            self._main_layout = "maximized"
            self._main_was_minimized = False
        self._sync_main_layout(window)

    def _on_main_minimized(self) -> None:
        with self._lock:
            self._main_was_minimized = True

    def _on_main_restored(self, window: Any) -> None:
        with self._lock:
            if self._main_was_minimized:
                self._main_was_minimized = False
            else:
                self._main_layout = "windowed"
        self._sync_main_layout(window)

    @staticmethod
    def _maximize(window: Any) -> bool:
        """Maximize a native window when the backend exposes that operation.

        pywebview starts its GUI loop after ``create_window`` returns, so a
        backend may reject an early maximize call.  The shown-event callback
        invokes this after the native handle is ready; swallowing backend
        errors keeps the desktop shell usable on older pywebview versions.
        """

        maximize = getattr(window, "maximize", None)
        if not callable(maximize):
            return False
        try:
            maximize()
            return True
        except Exception:
            return False

    def _maximize_main_on_startup(self, window: Any) -> None:
        with self._lock:
            if not self._main_startup_maximize_pending:
                return
            self._main_startup_maximize_pending = False
        self._maximize(window)
        self._sync_main_layout(window)

    def create_windows(self) -> tuple[Any, Any]:
        with self._lock:
            if self.main_window is not None and self.assistant_window is not None:
                return self.main_window, self.assistant_window
            main_position = self._positions.get("main", {})
            assistant_position = self._positions.get("assistant", {})
            if self.main_window is None:
                self.main_window = self._create_window(
                    title="IssueGate",
                    url=self.main_url,
                    width=1320,
                    height=860,
                    min_size=(980, 640),
                    # pywebview 6 supports native maximization at creation
                    # time, so the first frame uses the full available
                    # desktop without resizing the page itself.
                    maximized=True,
                    x=main_position.get("x"),
                    y=main_position.get("y"),
                    resizable=True,
                    background_color="#F6F5F2",
                )
                if self.main_window is None:
                    raise RuntimeError("无法创建 IssueGate 主窗口。")
                self._attach_events(self.main_window, "main")
            if self.assistant_window is None:
                self.assistant_window = self._create_window(
                    title="IssueGate 悬浮助手",
                    url=self._assistant_url(),
                    width=440,
                    height=660,
                    min_size=(360, 480),
                    x=assistant_position.get("x"),
                    y=assistant_position.get("y"),
                    resizable=True,
                    hidden=not self.startup_assistant,
                    on_top=self.assistant_on_top,
                    background_color="#F6F5F2",
                )
                if self.assistant_window is None:
                    raise RuntimeError("无法创建 IssueGate 悬浮助手窗口。")
                self._attach_events(self.assistant_window, "assistant")
                self.assistant_visible = self.startup_assistant
            return self.main_window, self.assistant_window

    def _record_position(self, name: str, x: Any, y: Any) -> None:
        try:
            position = {"x": int(x), "y": int(y)}
        except (TypeError, ValueError):
            return
        if _position(position) is None:
            return
        with self._lock:
            if not self.remember_window_position:
                return
            self._positions[name] = position
            self.save_window_state()

    def save_window_state(self) -> None:
        with self._lock:
            state: dict[str, Any] = {
                **{name: dict(position) for name, position in self._positions.items()},
                "assistant_on_top": self.assistant_on_top,
                "remember_window_position": self.remember_window_position,
                "startup_assistant": self.startup_assistant,
            }
        try:
            self.state_path.parent.mkdir(parents=True, exist_ok=True)
            temporary = self.state_path.with_suffix(".tmp")
            temporary.write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")
            os.replace(temporary, self.state_path)
        except OSError:
            # The windows remain usable when the user profile is temporarily
            # read-only; the last saved positions stay in memory.
            pass

    @staticmethod
    def _restore(window: Any) -> None:
        restore = getattr(window, "restore", None)
        if callable(restore):
            restore()

    def show_main(self) -> None:
        with self._lock:
            if self.exiting:
                return
            if self.main_window is None:
                self.create_windows()
            assert self.main_window is not None
            self.main_window.show()
            self.main_visible = True

    def hide_main(self) -> None:
        with self._lock:
            if self.main_window is not None:
                self.main_window.hide()
            self.main_visible = False

    def show_assistant(self) -> None:
        with self._lock:
            if self.exiting:
                return
            if self.assistant_window is None:
                self.create_windows()
            assert self.assistant_window is not None
            self.assistant_window.show()
            self._restore(self.assistant_window)
            self.assistant_visible = True

    def hide_assistant(self) -> None:
        with self._lock:
            if self.assistant_window is not None:
                self.assistant_window.hide()
            self.assistant_visible = False

    def toggle_assistant(self) -> bool:
        with self._lock:
            if self.exiting:
                return False
            if self.assistant_visible:
                self.hide_assistant()
                return False
            self.show_assistant()
            return True

    def set_assistant_on_top(self, enabled: bool) -> bool:
        with self._lock:
            self.assistant_on_top = bool(enabled)
            if self.assistant_window is not None:
                self.assistant_window.on_top = self.assistant_on_top
            self.save_window_state()
            return self.assistant_on_top

    def set_remember_window_position(self, enabled: bool) -> bool:
        with self._lock:
            self.remember_window_position = bool(enabled)
            if not self.remember_window_position:
                self._positions.clear()
            self.save_window_state()
            return self.remember_window_position

    def set_startup_assistant(self, enabled: bool) -> bool:
        with self._lock:
            self.startup_assistant = bool(enabled)
            self.save_window_state()
            return self.startup_assistant

    def _on_main_closing(self) -> bool:
        if self.exiting:
            return True
        self.main_visible = False
        self.save_window_state()
        self.hide_main()
        return False

    def _on_assistant_closing(self) -> bool:
        if self.exiting:
            return True
        self.assistant_visible = False
        self.save_window_state()
        self.hide_assistant()
        return False

    def start_hotkey(self) -> bool:
        if self._hotkey is not None:
            return bool(getattr(self._hotkey, "registered", True))
        self._hotkey = self._hotkey_factory(self.toggle_assistant)
        result = self._hotkey.start()
        return bool(result if result is not None else getattr(self._hotkey, "registered", True))

    def stop_hotkey(self) -> None:
        if self._hotkey is not None:
            try:
                self._hotkey.stop()
            finally:
                self._hotkey = None

    def start_tray(self) -> bool:
        if self._tray is not None:
            return True
        if self._tray_factory is not None:
            self._tray = self._tray_factory(self)
            started = bool(self._tray and self._tray.start())
            if not started:
                self._tray = None
            return started
        try:
            from PIL import Image
            import pystray

            with Image.open(Path(__file__).resolve().with_name("issuegate.ico")) as icon_file:
                image = icon_file.convert("RGBA")
            resampling = getattr(getattr(Image, "Resampling", Image), "LANCZOS")
            image = image.resize((64, 64), resampling)
            menu = pystray.Menu(
                pystray.MenuItem("打开 IssueGate", lambda icon, item: self.show_main(), default=True),
                pystray.MenuItem("切换悬浮助手  Ctrl+Shift+G", lambda icon, item: self.toggle_assistant()),
                pystray.MenuItem("退出 IssueGate", lambda icon, item: self.exit()),
            )
            self._tray = pystray.Icon("issuegate", image, "IssueGate", menu)
            self._tray.run_detached()
            return True
        except Exception:
            self._tray = None
            return False

    def stop_tray(self) -> None:
        if self._tray is None:
            return
        tray, self._tray = self._tray, None
        try:
            tray.stop()
        except Exception:
            pass

    def exit(self) -> None:
        with self._lock:
            if self.exiting:
                return
            self.exiting = True
        self.save_window_state()
        self.stop_hotkey()
        self.stop_tray()
        for window in (self.assistant_window, self.main_window):
            if window is not None:
                try:
                    window.destroy()
                except Exception:
                    pass
        if self._stop_service is not None:
            try:
                self._stop_service()
            except Exception:
                pass
        if self._on_exit is not None:
            try:
                self._on_exit()
            except Exception:
                pass

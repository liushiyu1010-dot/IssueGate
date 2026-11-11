from launcher.service_manager import find_site_port
from launcher.service_manager import stop_owned_site
from launcher import app as launcher_app
from launcher import service_manager
from launcher.service_manager import SiteSession

from pathlib import Path
import socket
import subprocess
import sys
import threading
import pytest


def test_published_runtime_is_preferred_for_launcher_startup(tmp_path, monkeypatch):
    runtime_dir = tmp_path / "runtime" / "python"
    runtime_dir.mkdir(parents=True)
    published_pythonw = runtime_dir / "pythonw.exe"
    published_python = runtime_dir / "python.exe"
    published_pythonw.write_bytes(b"")
    published_python.write_bytes(b"")

    selected = launcher_app.select_python_executable(
        project_root=tmp_path,
        prefer_window=True,
        allow_development=False,
    )

    assert selected == published_pythonw


def test_published_runtime_never_falls_back_to_system_python(tmp_path):
    (tmp_path / "runtime" / "python").mkdir(parents=True)
    (tmp_path / ".venv" / "Scripts").mkdir(parents=True)
    (tmp_path / ".venv" / "Scripts" / "python.exe").write_bytes(b"")

    with pytest.raises(RuntimeError, match="runtime"):
        launcher_app.select_python_executable(
            project_root=tmp_path,
            prefer_window=False,
            allow_development=True,
        )


def test_frozen_launcher_resolves_release_root_next_to_executable(tmp_path, monkeypatch):
    executable = tmp_path / "IssueGate.exe"
    executable.write_bytes(b"MZ")
    monkeypatch.setattr(launcher_app.sys, "frozen", True, raising=False)
    monkeypatch.setattr(launcher_app.sys, "executable", str(executable))

    assert launcher_app._resolve_project_root() == tmp_path


def test_source_checkout_can_use_development_venv(tmp_path):
    venv_python = tmp_path / ".venv" / "Scripts" / "python.exe"
    venv_python.parent.mkdir(parents=True)
    venv_python.write_bytes(b"")

    selected = launcher_app.select_python_executable(
        project_root=tmp_path,
        prefer_window=False,
        allow_development=True,
    )

    assert selected == venv_python


def test_launcher_does_not_auto_start_without_a_saved_key(monkeypatch):
    class Window:
        def __init__(self):
            self.scheduled = []

        def title(self, *_args):
            pass

        def geometry(self, *_args):
            pass

        def minsize(self, *_args):
            pass

        def configure(self, **_kwargs):
            pass

        def protocol(self, *_args):
            pass

        def after(self, delay, callback):
            self.scheduled.append((delay, callback))

    window = Window()
    started = []
    monkeypatch.setattr(launcher_app.tk, "Tk", lambda: window)
    monkeypatch.setattr(launcher_app.key_store, "load_key", lambda: None)
    monkeypatch.setattr(launcher_app.key_store, "has_saved_key", lambda: False)
    monkeypatch.setattr(launcher_app.IssueGateLauncher, "_build_ui", lambda self: None)
    monkeypatch.setattr(launcher_app.IssueGateLauncher, "_start", lambda self, *, replay: started.append(replay))

    launcher_app.IssueGateLauncher()

    assert window.scheduled == []
    assert started == []


def test_launcher_schedules_automatic_start_when_a_saved_key_exists(monkeypatch):
    class Window:
        def __init__(self):
            self.scheduled = []

        def title(self, *_args):
            pass

        def geometry(self, *_args):
            pass

        def minsize(self, *_args):
            pass

        def configure(self, **_kwargs):
            pass

        def protocol(self, *_args):
            pass

        def after(self, delay, callback):
            self.scheduled.append((delay, callback))

    window = Window()
    started = []
    monkeypatch.setattr(launcher_app.tk, "Tk", lambda: window)
    monkeypatch.setattr(launcher_app.key_store, "load_key", lambda: "saved-key")
    monkeypatch.setattr(launcher_app.key_store, "has_saved_key", lambda: True)
    monkeypatch.setattr(launcher_app.IssueGateLauncher, "_build_ui", lambda self: None)
    monkeypatch.setattr(launcher_app.IssueGateLauncher, "_start", lambda self, *, replay: started.append(replay))

    launcher_app.IssueGateLauncher()

    assert [(delay, callback.__name__) for delay, callback in window.scheduled] == [(350, "_auto_start")]
    window.scheduled[0][1]()
    assert started == [False]


def test_reuses_only_a_compatible_issuegate_site():
    available = {8002, 8004}
    compatible = {8003}

    assert find_site_port(
        first_port=8000,
        last_port=8004,
        is_compatible=lambda port: port in compatible,
        is_available=lambda port: port in available,
    ) == (8003, True)


def test_prefers_existing_compatible_site_to_free_port():
    assert find_site_port(
        first_port=8000,
        last_port=8002,
        is_compatible=lambda port: port == 8001,
        is_available=lambda port: True,
    ) == (8001, True)


def test_skips_ports_owned_by_other_apps():
    assert find_site_port(
        first_port=8000,
        last_port=8002,
        is_compatible=lambda _port: False,
        is_available=lambda port: port == 8002,
    ) == (8002, False)


def test_saturated_listening_port_is_not_reported_available():
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
        listener.listen(0)
        with socket.socket() as pending_connection:
            pending_connection.connect(("127.0.0.1", port))

            assert not service_manager.is_port_available(port)


def test_double_click_entry_uses_windows_batch_line_endings():
    entry = Path(__file__).resolve().parents[1] / "启动 IssueGate.cmd"
    content = entry.read_bytes()

    assert b"\r\n" in content
    assert b"\n" not in content.replace(b"\r\n", b"")


def test_published_entry_checks_runtime_before_development_fallback():
    entry = (Path(__file__).resolve().parents[1] / "启动 IssueGate.cmd").read_text(encoding="utf-8")
    runtime_marker = entry.index("runtime\\python")
    development_fallback = entry.index("where pyw.exe")

    assert runtime_marker < development_fallback
    assert "发布包缺少 runtime\\python\\python.exe" in entry


def test_only_reuses_issuegate_with_launcher_key_policy(monkeypatch):
    class Response:
        def __init__(self, payload):
            self.payload = payload

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def read(self):
            import json
            return json.dumps(self.payload).encode("utf-8")

    payload = {
        "service": "IssueGate",
        "interface": "portfolio",
        "version": "1",
        "key_policy": "launcher_explicit_only",
    }
    monkeypatch.setattr(service_manager, "urlopen", lambda *_args, **_kwargs: Response(payload))
    assert service_manager.is_compatible_site(8000)

    payload["key_policy"] = "external"
    assert not service_manager.is_compatible_site(8000)

    payload.pop("key_policy")
    assert not service_manager.is_compatible_site(8000)


def test_non_object_launcher_identity_is_treated_as_incompatible(monkeypatch):
    class Response:
        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def read(self):
            return b"null"

    monkeypatch.setattr(service_manager, "urlopen", lambda *_args, **_kwargs: Response())

    assert not service_manager.is_compatible_site(8000)


def test_stops_only_the_owned_child_process():
    child = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"])
    stop_owned_site(child)

    assert child.poll() is not None


def test_child_service_uses_only_a_key_supplied_to_the_launcher(tmp_path, monkeypatch):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "inherited-deepseek-fixture")
    monkeypatch.setenv("OPENAI_API_KEY", "inherited-openai-fixture")
    captured = {}

    class Child:
        def poll(self):
            return None

    def fake_popen(*_args, **kwargs):
        captured.update(kwargs)
        return Child()

    monkeypatch.setattr(service_manager, "find_site_port", lambda **_kwargs: (8765, False))
    monkeypatch.setattr(service_manager, "is_compatible_site", lambda _port: True)
    monkeypatch.setattr(service_manager.subprocess, "Popen", fake_popen)

    service_manager.start_site(
        project_root=tmp_path,
        python_exe=Path(sys.executable),
        log_path=tmp_path / "backend.log",
    )

    assert "DEEPSEEK_API_KEY" not in captured["env"]
    assert "OPENAI_API_KEY" not in captured["env"]
    assert captured["env"]["ISSUEGATE_DISABLE_DEEPSEEK_SECRET_FILE"] == "1"

    service_manager.start_site(
        project_root=tmp_path,
        python_exe=Path(sys.executable),
        log_path=tmp_path / "backend.log",
        api_key="launcher-supplied-fixture",
    )

    assert captured["env"]["DEEPSEEK_API_KEY"] == "launcher-supplied-fixture"
    assert captured["env"]["OPENAI_API_KEY"] == "launcher-supplied-fixture"
    assert captured["env"]["ISSUEGATE_DISABLE_DEEPSEEK_SECRET_FILE"] == "1"


def test_launcher_scrolls_to_bottom_in_a_compact_window():
    try:
        window = launcher_app.tk.Tk()
    except launcher_app.tk.TclError as exc:
        pytest.skip(f"Tk desktop is unavailable: {exc}")

    launcher = object.__new__(launcher_app.IssueGateLauncher)
    launcher.window = window
    launcher.saved_key = None
    try:
        launcher._build_ui()
        window.geometry("430x480+0+0")
        window.attributes("-alpha", 0.0)
        window.deiconify()
        window.update_idletasks()

        canvas = launcher.scroll_canvas
        assert canvas.winfo_height() > 0
        top, bottom = canvas.yview()
        assert bottom < 1.0

        launcher.key_entry.event_generate("<MouseWheel>", delta=-120)
        window.update()
        assert canvas.yview()[0] > top

        canvas.yview_moveto(1.0)
        window.update_idletasks()
        footer_bottom = launcher.footer_label.winfo_rooty() + launcher.footer_label.winfo_height()
        viewport_bottom = canvas.winfo_rooty() + canvas.winfo_height()
        assert footer_bottom <= viewport_bottom + 2
    finally:
        window.destroy()


def test_closing_before_start_result_is_shown_stops_the_new_service(monkeypatch):
    class Child:
        stopped = False

        def poll(self):
            return 0 if self.stopped else None

        def terminate(self):
            self.stopped = True

        def wait(self, timeout=None):
            return 0

    class DeferredWindow:
        callbacks = []

        def after(self, _delay, callback):
            self.callbacks.append(callback)

        def destroy(self):
            pass

    child = Child()
    session = SiteSession("http://127.0.0.1:8765/", child, reused=False)
    monkeypatch.setattr(launcher_app, "prepare_runtime", lambda _report: Path(sys.executable))
    start_entered = threading.Event()
    allow_start_to_finish = threading.Event()

    def delayed_start(**_kwargs):
        start_entered.set()
        allow_start_to_finish.wait(timeout=5)
        return session

    monkeypatch.setattr(launcher_app, "start_site", delayed_start)

    launcher = object.__new__(launcher_app.IssueGateLauncher)
    launcher.window = DeferredWindow()
    launcher.session = None
    launcher.saved_key = None
    launcher._lifecycle_lock = threading.Lock()
    launcher._closing = False
    launcher._pending_session = None

    worker = threading.Thread(
        target=launcher._start_in_background,
        kwargs={"api_key": "", "typed_key": "", "remember": False, "replay": False},
    )
    worker.start()
    try:
        assert start_entered.wait(timeout=2)
        launcher._close()
    finally:
        allow_start_to_finish.set()
    worker.join(timeout=5)

    assert not worker.is_alive()
    assert child.stopped

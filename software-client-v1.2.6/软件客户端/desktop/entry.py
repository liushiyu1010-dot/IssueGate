"""Windows entry point for the IssueGate desktop client."""

from __future__ import annotations

import os
from pathlib import Path
import sys
from typing import Any, Callable


CLIENT_ROOT = Path(__file__).resolve().parents[1]
PROJECT_ROOT = CLIENT_ROOT.parent


def _add_project_import_path() -> None:
    candidates = [PROJECT_ROOT]
    bundle_root = getattr(sys, "_MEIPASS", None)
    if bundle_root:
        candidates.insert(0, Path(bundle_root))
    for candidate in candidates:
        resolved = str(candidate.resolve())
        if resolved not in sys.path:
            sys.path.insert(0, resolved)


def webview_shutdown_callback(webview_module: Any) -> Callable[[], None]:
    """Return a safe shutdown callback across supported pywebview versions."""

    destroy = getattr(webview_module, "destroy", None)
    if callable(destroy):
        return destroy
    return lambda: None


def run_desktop() -> None:
    _add_project_import_path()
    from desktop.local_api import LocalApiServer, prepare_server_only_runtime_environment

    prepare_server_only_runtime_environment()

    import webview

    from desktop.app import create_desktop_app
    from desktop.window_manager import WindowManager

    manager_ref: dict[str, Any] = {}

    def open_data_directory() -> bool:
        try:
            from issuegate.runtime import data_dir

            os.startfile(str(data_dir()))
            return True
        except (AttributeError, OSError):
            return False

    local_app = create_desktop_app(
        window_manager_provider=lambda: manager_ref.get("manager"),
        open_data_directory=open_data_directory,
    )
    server = LocalApiServer(local_app)
    service_url = server.start()

    manager = WindowManager(
        create_window=webview.create_window,
        main_url=service_url,
        stop_service=server.stop,
        on_exit=webview_shutdown_callback(webview),
    )
    manager_ref["manager"] = manager
    manager.create_windows()
    manager.start_tray()
    manager.start_hotkey()
    try:
        webview.start(debug=False)
    finally:
        manager.exit()


def main() -> None:
    os.environ.setdefault("PYWEBVIEW_GUI", "edgechromium")
    run_desktop()


if __name__ == "__main__":
    main()

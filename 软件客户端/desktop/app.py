"""Compose the desktop UI and local desktop routes around the existing API."""

from __future__ import annotations

from pathlib import Path
import sys
from typing import Any, Callable

import httpx
from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.routing import Mount

from .local_api import create_desktop_router


CLIENT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_UI_DIR = CLIENT_ROOT / "ui"
DEFAULT_ASSET_DIR = CLIENT_ROOT / "assets"


class ClientFirstStaticFallback:
    """Serve client files first, then delegate misses to the portfolio root."""

    def __init__(self, ui_dir: Path, asset_dir: Path, fallback: Any) -> None:
        self.ui_dir = ui_dir.resolve()
        self.asset_dir = asset_dir.resolve()
        self.fallback = fallback

    @staticmethod
    def _safe_file(root: Path, relative: str) -> Path | None:
        try:
            candidate = (root / relative).resolve()
            candidate.relative_to(root)
        except (OSError, ValueError):
            return None
        if candidate.is_dir():
            candidate = candidate / "index.html"
        return candidate if candidate.is_file() else None

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] in {"http", "websocket"} and scope.get("type") == "http" and scope.get("method") in {"GET", "HEAD"}:
            request_path = scope.get("path", "/")
            if request_path == "/":
                candidate = self._safe_file(self.ui_dir, "index.html")
            elif request_path == "/assets" or request_path.startswith("/assets/"):
                candidate = self._safe_file(self.asset_dir, request_path.removeprefix("/assets/").lstrip("/"))
            else:
                candidate = self._safe_file(self.ui_dir, request_path.lstrip("/"))
            if candidate is not None:
                response = FileResponse(candidate)
                await response(scope, receive, send)
                return
        await self.fallback(scope, receive, send)


def _portfolio_static(path: Path | str | None) -> Any:
    if path is not None:
        directory = Path(path)
    else:
        bundle_root = Path(getattr(sys, "_MEIPASS", CLIENT_ROOT))
        candidates = (
            bundle_root / "portfolio",
            CLIENT_ROOT / "desktop" / "release_portfolio",
            CLIENT_ROOT.parent / "portfolio",
        )
        directory = next((candidate for candidate in candidates if candidate.is_dir()), candidates[0])
    return StaticFiles(directory=directory, html=True, check_dir=True)


def create_desktop_app(
    api_app: FastAPI | None = None,
    *,
    ui_dir: Path | str = DEFAULT_UI_DIR,
    asset_dir: Path | str = DEFAULT_ASSET_DIR,
    portfolio_dir: Path | str | None = None,
    database_path: Path | str | Callable[[], Path | str] | None = None,
    on_analysis_deleted: Callable[[str], None] | None = None,
    diagnostics_provider: Callable[[], dict[str, Any]] | None = None,
    window_manager_provider: Callable[[], Any | None] | None = None,
    open_data_directory: Callable[[], bool] | None = None,
    remote_transport: httpx.AsyncBaseTransport | None = None,
) -> FastAPI:
    """Build a client-only FastAPI shell with its local proxy and data routes."""

    if api_app is None:
        api_app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    if getattr(api_app, "_issuegate_desktop_configured", False):
        return api_app

    root_mount = next(
        (
            route
            for route in api_app.router.routes
            if isinstance(route, Mount) and route.path in {"", "/"}
        ),
        None,
    )
    if root_mount is None:
        fallback = _portfolio_static(portfolio_dir)
    else:
        api_app.router.routes.remove(root_mount)
        fallback = root_mount.app

    api_app.include_router(
        create_desktop_router(
            database_path=database_path,
            on_analysis_deleted=on_analysis_deleted,
            diagnostics_provider=diagnostics_provider,
            window_manager_provider=window_manager_provider,
            open_data_directory=open_data_directory,
            remote_transport=remote_transport,
        )
    )
    api_app.mount(
        "/",
        ClientFirstStaticFallback(Path(ui_dir), Path(asset_dir), fallback),
        name="desktop-client-and-portfolio",
    )
    setattr(api_app, "_issuegate_desktop_configured", True)
    return api_app

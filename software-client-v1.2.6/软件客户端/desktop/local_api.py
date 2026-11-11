"""Loopback API helpers for the IssueGate desktop client."""

from __future__ import annotations

import json
import os
import platform
import socket
import sqlite3
import threading
import time
import asyncio
import uuid
from pathlib import Path
from typing import Any, Awaitable, Callable
from urllib.parse import quote, urlencode, urlsplit

import httpx
import uvicorn
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse


LOOPBACK_HOST = "127.0.0.1"
DESKTOP_API_PREFIX = "/api/desktop"
REMOTE_API_BASE_URL = "https://issuegate.eu.cc"
TRANSIENT_REMOTE_ERRORS = {429, 502, 503, 504}
TASK_CREATE_ATTEMPTS = 3
TASK_POLL_FAILURE_LIMIT = 5


def _resolve_database_path(path: Path | str | Callable[[], Path | str] | None) -> Path:
    if callable(path):
        return Path(path())
    if path is not None:
        return Path(path)
    from issuegate.runtime import database_path

    return Path(database_path())


def prepare_server_only_runtime_environment() -> None:
    """Keep upstream credentials out of the desktop client process."""
    os.environ["ISSUEGATE_ENV"] = "local"
    os.environ["ISSUEGATE_DISABLE_DEEPSEEK_SECRET_FILE"] = "1"
    os.environ["ISSUEGATE_DISABLE_GITHUB_SECRET_FILE"] = "1"
    for name in ("GITHUB_TOKEN", "ISSUEGATE_GITHUB_TOKEN", "DEEPSEEK_API_KEY", "OPENAI_API_KEY"):
        os.environ.pop(name, None)


def _empty_database(database: Path) -> bool:
    try:
        with sqlite3.connect(database, timeout=1) as db:
            row = db.execute(
                "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'analysis_snapshots'"
            ).fetchone()
            return row is None
    except sqlite3.Error:
        return True


def _snapshot_summary(analysis_id: str, payload_text: str) -> dict[str, Any] | None:
    try:
        payload = json.loads(payload_text)
    except (TypeError, json.JSONDecodeError):
        return None
    if not isinstance(payload, dict):
        return None
    issue = payload.get("issue") if isinstance(payload.get("issue"), dict) else {}
    summary = {
        "analysis_id": analysis_id,
        "issue_url": issue.get("url"),
        "repository": issue.get("repository"),
        "issue_number": issue.get("number"),
        "title": issue.get("title"),
        "route": payload.get("route"),
        "category": payload.get("category"),
        "analysis_mode": payload.get("analysis_mode"),
    }
    decision = payload.get("decision") if isinstance(payload.get("decision"), dict) else {}
    optional = {
        "analysis_time": payload.get("analysis_time") or payload.get("analyzed_at") or payload.get("created_at"),
        "summary": payload.get("summary") or decision.get("summary"),
        "conclusion": payload.get("conclusion"),
        "recommendation": payload.get("recommendation") or payload.get("suggestion") or payload.get("advice") or decision.get("recommendation"),
        "reason": payload.get("reason") or payload.get("rationale") or decision.get("reason"),
        "next_action": payload.get("next_action") or payload.get("nextStep") or decision.get("next_action"),
        "report_available": bool(payload.get("report") or payload.get("report_html") or payload.get("conclusion") or payload.get("reply_draft")),
    }
    for key, value in optional.items():
        if value not in (None, "", [], False):
            summary[key] = value
    return summary


def _embedding_diagnostics() -> dict[str, Any]:
    try:
        from issuegate.embedding import embedding_diagnostics, get_embedding_provider

        return embedding_diagnostics(get_embedding_provider())
    except Exception:
        return {
            "provider": "unknown", "status": "unavailable", "ready": False,
            "semantic_ready": False, "retrieval": "BM25",
        }


def create_desktop_router(
    *,
    database_path: Path | str | Callable[[], Path | str] | None = None,
    on_analysis_deleted: Callable[[str], None] | None = None,
    diagnostics_provider: Callable[[], dict[str, Any]] | None = None,
    window_manager_provider: Callable[[], Any | None] | None = None,
    open_data_directory: Callable[[], bool] | None = None,
    remote_transport: httpx.AsyncBaseTransport | None = None,
    disconnect_checker: Callable[[Request], Awaitable[bool]] | None = None,
) -> APIRouter:
    """Create local desktop routes, including the fixed IssueGate API proxy."""

    router = APIRouter(prefix=DESKTOP_API_PREFIX, tags=["desktop"])

    def get_database() -> Path:
        return _resolve_database_path(database_path)

    def manager() -> Any | None:
        if window_manager_provider is None:
            return None
        try:
            return window_manager_provider()
        except Exception:
            return None

    def window_snapshot(target: Any) -> dict[str, Any]:
        hotkey = getattr(target, "_hotkey", None)
        return {
            "available": True,
            "assistant_on_top": bool(getattr(target, "assistant_on_top", False)),
            "remember_window_position": bool(getattr(target, "remember_window_position", True)),
            "startup_assistant": bool(getattr(target, "startup_assistant", False)),
            "hotkey_registered": bool(getattr(hotkey, "registered", False)),
            "main_visible": bool(getattr(target, "main_visible", False)),
            "assistant_visible": bool(getattr(target, "assistant_visible", False)),
        }

    def require_same_origin(request: Request) -> None:
        sources = [request.headers.get("origin"), request.headers.get("referer")]
        for source in filter(None, sources):
            parsed = urlsplit(source)
            if parsed.scheme != request.url.scheme or parsed.netloc != request.url.netloc:
                raise HTTPException(status_code=403, detail="请求来源无效")

    async def remote_json(
        path: str,
        *,
        method: str = "GET",
        payload: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
        timeout: httpx.Timeout | None = None,
    ) -> dict[str, Any]:
        try:
            async with httpx.AsyncClient(
                base_url=REMOTE_API_BASE_URL,
                transport=remote_transport,
                timeout=timeout or httpx.Timeout(30.0, connect=10.0),
                follow_redirects=False,
            ) as client:
                response = await client.request(method, path, json=payload, headers=headers)
        except httpx.TimeoutException:
            raise HTTPException(status_code=504, detail="IssueGate 在线服务响应超时，请稍后重试") from None
        except httpx.RequestError:
            raise HTTPException(status_code=503, detail="无法连接 IssueGate 在线服务，请检查网络后重试") from None

        if not 200 <= response.status_code < 300:
            if response.status_code == 429:
                raise HTTPException(status_code=429, detail="在线分析请求较多，请稍后重试")
            if response.status_code == 422:
                raise HTTPException(status_code=422, detail="Issue 链接或所选模型未被在线服务接受")
            if response.status_code in {400, 401, 403, 404, 409, 410}:
                messages = {
                    404: "分析任务不存在或已过期，请重新开始分析",
                    410: "分析任务已过期，请重新开始分析",
                    409: "请求标识已用于其他分析，请重新开始分析",
                }
                raise HTTPException(status_code=response.status_code, detail=messages.get(response.status_code, "IssueGate 在线服务拒绝了此请求"))
            if response.status_code in {503, 504}:
                raise HTTPException(status_code=response.status_code, detail="IssueGate 在线服务暂时无法完成请求")
            raise HTTPException(status_code=502, detail="IssueGate 在线服务暂时无法完成请求")
        try:
            result = response.json()
        except ValueError:
            raise HTTPException(status_code=502, detail="IssueGate 在线服务返回了无法读取的数据") from None
        if not isinstance(result, dict):
            raise HTTPException(status_code=502, detail="IssueGate 在线服务返回的数据格式无效")
        return result

    @router.get("/remote/health")
    async def remote_health() -> dict[str, Any]:
        result = await remote_json("/api/health")
        if result.get("status") != "ok":
            raise HTTPException(status_code=503, detail="IssueGate 在线服务当前不可用")
        return result

    @router.get("/remote/models")
    async def remote_models() -> dict[str, Any]:
        from issuegate.domain import ModelCatalog

        result = await remote_json("/api/models")
        try:
            return ModelCatalog.model_validate(result).model_dump(mode="json")
        except Exception:
            raise HTTPException(status_code=502, detail="IssueGate 在线服务返回了无效的模型目录") from None

    @router.get("/remote/embedding-status")
    async def remote_embedding_status() -> dict[str, Any]:
        result = await remote_json("/api/embedding-status")
        required = {"status", "ready", "provider"}
        if (
            not required.issubset(result)
            or not isinstance(result.get("status"), str)
            or not isinstance(result.get("ready"), bool)
            or not isinstance(result.get("provider"), str)
        ):
            raise HTTPException(status_code=502, detail="IssueGate 在线服务返回了无效的语义状态")
        return result

    @router.post("/remote/analyze")
    async def remote_analyze(request: Request) -> Any:
        require_same_origin(request)
        if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
            raise HTTPException(status_code=415, detail="分析请求格式无效")
        raw_body = await request.body()
        if len(raw_body) > 4096:
            raise HTTPException(status_code=413, detail="分析请求过大")
        try:
            body = json.loads(raw_body)
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise HTTPException(status_code=400, detail="分析请求格式无效") from None
        allowed = {"issue_url", "model"}
        if not isinstance(body, dict) or set(body) - allowed or "issue_url" not in body:
            raise HTTPException(status_code=400, detail="分析请求只允许 Issue 链接和模型字段")
        issue_url = body.get("issue_url")
        model = body.get("model")
        if not isinstance(issue_url, str) or not issue_url.strip() or len(issue_url) > 2048:
            raise HTTPException(status_code=400, detail="GitHub Issue 链接无效")
        if model is not None and (not isinstance(model, str) or not model.strip() or len(model) > 100):
            raise HTTPException(status_code=400, detail="所选模型无效")
        normalized_issue_url = issue_url.strip()
        try:
            parsed_url = urlsplit(normalized_issue_url)
            if (
                parsed_url.scheme.lower() != "https"
                or (parsed_url.hostname or "").lower() != "github.com"
                or parsed_url.username is not None
                or parsed_url.password is not None
                or parsed_url.port is not None
                or parsed_url.query
                or parsed_url.fragment
                or "?" in normalized_issue_url
                or "#" in normalized_issue_url
            ):
                raise ValueError("GitHub Issue 链接无效")
            from issuegate.github import parse_issue_url

            issue_identity = parse_issue_url(normalized_issue_url)
        except (ValueError, UnicodeError) as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None

        upstream_payload = {"issue_url": normalized_issue_url}
        if model is not None:
            upstream_payload["model"] = model.strip()
        idempotency_key = request.headers.get("idempotency-key") or uuid.uuid4().hex
        if not 8 <= len(idempotency_key) <= 200 or not idempotency_key.isascii():
            raise HTTPException(status_code=400, detail="分析请求标识无效，请重新开始分析")
        task_id: str | None = None
        cancel_sent = False
        remote_terminal = False

        async def request_disconnected() -> bool:
            if disconnect_checker is not None:
                return await disconnect_checker(request)
            return await request.is_disconnected()

        async def cancel_remote_task() -> None:
            nonlocal cancel_sent
            if cancel_sent:
                return
            cancel_sent = True
            try:
                await remote_json(
                    f"/api/analysis-tasks/{quote(task_id, safe='')}/cancel" if task_id else "/api/analysis-tasks/cancel",
                    method="POST",
                    headers={"Idempotency-Key": idempotency_key},
                    timeout=httpx.Timeout(15.0, connect=5.0),
                )
            except (Exception, asyncio.CancelledError):
                return

        try:
            for attempt in range(TASK_CREATE_ATTEMPTS):
                if await request_disconnected():
                    raise HTTPException(status_code=499, detail="分析已取消")
                try:
                    accepted = await remote_json(
                        "/api/analysis-tasks",
                        method="POST",
                        payload=upstream_payload,
                        headers={"Idempotency-Key": idempotency_key},
                        timeout=httpx.Timeout(30.0, connect=10.0),
                    )
                    break
                except HTTPException as exc:
                    if exc.status_code not in TRANSIENT_REMOTE_ERRORS or attempt + 1 == TASK_CREATE_ATTEMPTS:
                        raise
                    await asyncio.sleep(0.5 * (2 ** attempt))
            task_id = accepted.get("task_id")
            if not isinstance(task_id, str) or not task_id.strip():
                raise HTTPException(status_code=502, detail="IssueGate 在线服务没有返回有效的分析任务编号")
            task_id = task_id.strip()
            deadline = time.monotonic() + 15 * 60
            delay_ms = accepted.get("poll_after_ms", 500)
            transient_poll_failures = 0
            while True:
                if await request_disconnected():
                    await cancel_remote_task()
                    raise HTTPException(status_code=499, detail="分析已取消")
                if time.monotonic() >= deadline:
                    await cancel_remote_task()
                    raise HTTPException(status_code=504, detail="在线分析任务超过 15 分钟仍未完成")
                try:
                    task = await remote_json(
                        f"/api/analysis-tasks/{quote(task_id, safe='')}",
                        timeout=httpx.Timeout(30.0, connect=10.0),
                    )
                    transient_poll_failures = 0
                except HTTPException as exc:
                    if exc.status_code not in TRANSIENT_REMOTE_ERRORS:
                        raise
                    transient_poll_failures += 1
                    if transient_poll_failures >= TASK_POLL_FAILURE_LIMIT:
                        raise HTTPException(status_code=exc.status_code, detail="多次无法读取在线分析进度，已请求取消任务，请检查网络后重试") from None
                    delay = min(10.0, 0.5 * (2 ** min(transient_poll_failures - 1, 4)))
                    await asyncio.sleep(delay)
                    continue
                task_status = task.get("status")
                if await request_disconnected():
                    raise HTTPException(status_code=499, detail="分析已取消")
                if task_status in {"queued", "running"}:
                    try:
                        delay = min(5.0, max(0.25, float(delay_ms) / 1000))
                    except (TypeError, ValueError):
                        delay = 1.0
                    await asyncio.sleep(delay)
                    try:
                        default_delay = min(5000, max(500, float(delay_ms) * 2))
                    except (TypeError, ValueError):
                        default_delay = 1000
                    delay_ms = task.get("poll_after_ms", default_delay)
                    continue
                if task_status in {"failed", "cancelled"}:
                    remote_terminal = True
                    code = str(task.get("error_code") or ("analysis_cancelled" if task_status == "cancelled" else "analysis_failed"))
                    summary = str(task.get("error_summary") or "在线分析任务未完成")[:500]
                    raise HTTPException(status_code=502, detail=f"{code} · {summary}")
                if task_status not in {"succeeded", "success", "completed"}:
                    raise HTTPException(status_code=502, detail="IssueGate 在线服务返回了无法识别的任务状态")
                remote_result = task.get("result")
                if not isinstance(remote_result, dict):
                    raise HTTPException(status_code=502, detail="IssueGate 在线服务没有返回有效的分析结果")
                remote_terminal = True
                break
        except asyncio.CancelledError:
            await cancel_remote_task()
            raise
        except HTTPException as exc:
            if not remote_terminal and (task_id or exc.status_code in TRANSIENT_REMOTE_ERRORS | {499}):
                await cancel_remote_task()
            raise
        try:
            from issuegate.domain import AnalysisMode, AnalysisResult
            validated = AnalysisResult.model_validate(remote_result)
        except Exception:
            raise HTTPException(status_code=502, detail="IssueGate 在线服务返回的分析结果无效") from None
        remote_issue = validated.issue
        if (
            remote_issue.owner.casefold() != issue_identity[0].casefold()
            or remote_issue.repo.casefold() != issue_identity[1].casefold()
            or remote_issue.number != issue_identity[2]
        ):
            raise HTTPException(status_code=502, detail="IssueGate 在线服务返回的结果与所请求的 Issue 不匹配")
        expected_model = upstream_payload.get("model") or accepted.get("model") or validated.model_used
        if (
            validated.analysis_mode is not AnalysisMode.DEEPSEEK
            or not expected_model or validated.model_used != expected_model
            or validated.embedding_provider != "bge-m3" or validated.semantic_query_count < 1
            or not all(any(
                call.get("stage") == stage and call.get("requested_model") == expected_model
                and call.get("returned_model") == expected_model
                and call.get("status") == "succeeded" and call.get("parse_status") == "ok"
                for call in validated.model_calls
            ) for stage in ("retrieval", "synthesis"))
        ):
            raise HTTPException(status_code=502, detail="在线结果缺少所选 DeepSeek 模型或 BGE-M3 语义分析的成功记录，未保存为成功分析")
        if await request_disconnected():
            raise HTTPException(status_code=499, detail="分析已取消")
        try:
            from issuegate.reviews import ReviewStore

            saved = ReviewStore(get_database()).save_analysis(validated)
        except Exception:
            raise HTTPException(status_code=503, detail="无法将分析结果保存在本机，请检查本地数据空间") from None
        return saved

    @router.get("/analyses")
    async def list_analyses(limit: int = 100) -> dict[str, Any]:
        if limit < 1 or limit > 200:
            raise HTTPException(status_code=400, detail="记录数量无效")
        database = get_database()
        if _empty_database(database):
            return {"analyses": [], "count": 0}
        try:
            with sqlite3.connect(database, timeout=2) as db:
                rows = db.execute(
                    "SELECT analysis_id, payload FROM analysis_snapshots ORDER BY rowid DESC LIMIT ?",
                    (limit,),
                ).fetchall()
        except sqlite3.Error:
            raise HTTPException(status_code=503, detail="本地记录暂时不可用") from None
        records = [
            summary
            for analysis_id, payload in rows
            if (summary := _snapshot_summary(analysis_id, payload)) is not None
        ]
        return {"analyses": records, "count": len(records)}

    @router.get("/analyses/{analysis_id}")
    async def get_analysis(analysis_id: str) -> Any:
        try:
            from issuegate.reviews import ReviewStore

            return ReviewStore(get_database()).read_analysis(analysis_id)
        except KeyError:
            raise HTTPException(status_code=404, detail="分析记录不存在") from None
        except sqlite3.Error:
            raise HTTPException(status_code=503, detail="本机分析记录暂时不可用") from None

    @router.get("/analyses/{analysis_id}/export")
    async def export_analysis(analysis_id: str) -> JSONResponse:
        database = get_database()
        if _empty_database(database):
            raise HTTPException(status_code=404, detail="分析记录不存在")
        try:
            with sqlite3.connect(database, timeout=2) as db:
                row = db.execute(
                    "SELECT payload FROM analysis_snapshots WHERE analysis_id = ?",
                    (analysis_id,),
                ).fetchone()
                if row is None:
                    raise HTTPException(status_code=404, detail="分析记录不存在")
                payload = json.loads(row[0])
                reviews = db.execute(
                    "SELECT payload FROM human_reviews WHERE analysis_id = ? ORDER BY rowid",
                    (analysis_id,),
                ).fetchall()
            if not isinstance(payload, dict):
                raise ValueError("snapshot payload is not an object")
            payload["human_reviews"] = [json.loads(item[0]) for item in reviews]
        except HTTPException:
            raise
        except (sqlite3.Error, TypeError, json.JSONDecodeError, ValueError):
            raise HTTPException(status_code=503, detail="本地记录暂时不可用") from None
        return JSONResponse(
            content=payload,
            headers={"Content-Disposition": f'attachment; filename="issuegate-analysis-{analysis_id}.json"'},
        )

    @router.delete("/analyses/{analysis_id}")
    async def delete_analysis(analysis_id: str) -> dict[str, Any]:
        database = get_database()
        if _empty_database(database):
            raise HTTPException(status_code=404, detail="分析记录不存在")
        try:
            with sqlite3.connect(database, timeout=2) as db:
                db.execute("BEGIN IMMEDIATE")
                exists = db.execute(
                    "SELECT 1 FROM analysis_snapshots WHERE analysis_id = ?",
                    (analysis_id,),
                ).fetchone()
                if exists is None:
                    raise HTTPException(status_code=404, detail="分析记录不存在")
                db.execute("DELETE FROM human_reviews WHERE analysis_id = ?", (analysis_id,))
                db.execute("DELETE FROM analysis_snapshots WHERE analysis_id = ?", (analysis_id,))
        except HTTPException:
            raise
        except sqlite3.Error:
            raise HTTPException(status_code=503, detail="本地记录暂时不可用") from None
        if on_analysis_deleted is not None:
            try:
                on_analysis_deleted(analysis_id)
            except Exception:
                # Deletion is already durable; a stale in-memory cache is safe
                # to expire with its normal TTL if cache invalidation fails.
                pass
        return {"deleted": True, "analysis_id": analysis_id}

    @router.get("/window")
    async def get_window_preferences() -> dict[str, Any]:
        target = manager()
        return window_snapshot(target) if target is not None else {"available": False}

    @router.patch("/window")
    async def update_window_preferences(request: Request) -> dict[str, Any]:
        require_same_origin(request)
        if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
            raise HTTPException(status_code=415, detail="窗口设置请求格式无效")
        target = manager()
        if target is None:
            raise HTTPException(status_code=503, detail="桌面窗口状态不可用")
        try:
            body = await request.json()
        except Exception:
            raise HTTPException(status_code=400, detail="窗口设置格式无效") from None
        allowed = {"assistant_on_top", "remember_window_position", "startup_assistant"}
        if not isinstance(body, dict) or set(body) - allowed or any(type(value) is not bool for value in body.values()):
            raise HTTPException(status_code=400, detail="窗口设置格式无效")
        setters = {
            "assistant_on_top": "set_assistant_on_top",
            "remember_window_position": "set_remember_window_position",
            "startup_assistant": "set_startup_assistant",
        }
        for key, value in body.items():
            setter = getattr(target, setters[key], None)
            if not callable(setter):
                raise HTTPException(status_code=503, detail="桌面窗口设置不可用")
            setter(value)
        return window_snapshot(target)

    @router.post("/window/main")
    async def show_main_window(request: Request) -> dict[str, bool]:
        require_same_origin(request)
        target = manager()
        if target is None:
            raise HTTPException(status_code=503, detail="桌面窗口不可用")
        target.show_main()
        return {"shown": True}

    @router.post("/window/assistant")
    async def show_assistant_window(request: Request) -> dict[str, bool]:
        require_same_origin(request)
        target = manager()
        if target is None:
            raise HTTPException(status_code=503, detail="桌面窗口不可用")
        target.show_assistant()
        return {"shown": True}

    @router.post("/window/assistant/hide")
    async def hide_assistant_window(request: Request) -> dict[str, bool]:
        require_same_origin(request)
        target = manager()
        if target is None:
            raise HTTPException(status_code=503, detail="桌面窗口不可用")
        target.hide_assistant()
        return {"hidden": True}

    @router.post("/window/open-data-directory")
    async def open_user_data_directory(request: Request) -> dict[str, bool]:
        require_same_origin(request)
        if open_data_directory is None:
            raise HTTPException(status_code=503, detail="打开数据目录不可用")
        try:
            opened = bool(open_data_directory())
        except Exception:
            opened = False
        if not opened:
            raise HTTPException(status_code=503, detail="无法打开本机数据目录")
        return {"opened": True}

    @router.get("/diagnostics")
    async def diagnostics() -> dict[str, Any]:
        database = get_database()
        database_available = False
        try:
            with sqlite3.connect(database, timeout=1) as db:
                db.execute("SELECT 1").fetchone()
                database_available = True
        except sqlite3.Error:
            pass
        extra = diagnostics_provider() if diagnostics_provider is not None else {}
        if not isinstance(extra, dict):
            extra = {}
        return {
            "service": "IssueGate Desktop",
            "environment": "local",
            "python_version": platform.python_version(),
            "platform": platform.system(),
            "database_available": database_available,
            "embedding": _embedding_diagnostics(),
            "checks": extra,
        }

    return router


class LocalApiServer:
    """Own a same-process Uvicorn server bound exclusively to loopback."""

    host = LOOPBACK_HOST

    def __init__(self, app: Any, *, port: int = 0, startup_timeout: float = 12.0) -> None:
        self.app = app
        self.port = port
        self.startup_timeout = startup_timeout
        self.server: uvicorn.Server | None = None
        self._socket: socket.socket | None = None
        self._thread: threading.Thread | None = None
        self._start_error: BaseException | None = None

    @property
    def url(self) -> str:
        if not self.port:
            raise RuntimeError("本机服务尚未启动")
        return f"http://{self.host}:{self.port}/"

    @property
    def running(self) -> bool:
        return bool(self.server and self.server.started and self._thread and self._thread.is_alive())

    def _run(self) -> None:
        assert self.server is not None and self._socket is not None
        try:
            self.server.run(sockets=[self._socket])
        except BaseException as exc:
            self._start_error = exc

    def start(self) -> str:
        if self.running:
            return self.url
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            sock.bind((self.host, self.port))
            sock.listen(2048)
            sock.setblocking(False)
        except OSError:
            sock.close()
            raise RuntimeError("无法在本机启动 IssueGate 服务；请检查端口占用。") from None

        self._socket = sock
        self.port = int(sock.getsockname()[1])
        config = uvicorn.Config(
            self.app,
            host=self.host,
            port=self.port,
            access_log=False,
            log_config=None,
            log_level="warning",
        )
        self.server = uvicorn.Server(config)
        self._thread = threading.Thread(target=self._run, name="issuegate-local-api", daemon=True)
        self._thread.start()

        deadline = time.monotonic() + self.startup_timeout
        while time.monotonic() < deadline:
            if self.server.started:
                return self.url
            if self._start_error is not None or not self._thread.is_alive():
                break
            time.sleep(0.025)
        self.stop()
        raise RuntimeError("IssueGate 本机服务未能就绪。") from None

    def stop(self, timeout: float = 5.0) -> None:
        """Stop only the in-process server and listening socket this object owns."""

        server = self.server
        thread = self._thread
        if server is not None:
            server.should_exit = True
        if thread is not None and thread.is_alive():
            thread.join(timeout=timeout)
            if thread.is_alive() and server is not None:
                server.force_exit = True
                thread.join(timeout=timeout)
        if self._socket is not None:
            try:
                self._socket.close()
            except OSError:
                pass
            self._socket = None
        self.server = None
        self._thread = None

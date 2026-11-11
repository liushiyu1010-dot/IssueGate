from __future__ import annotations

from collections import deque
import asyncio
import logging
import os
from pathlib import Path
import threading
import time
from typing import Any

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from issuegate.agent import AgentTimeoutError, IssueGateAgent
from issuegate.domain import AnalysisRequest, AnalysisResult, HumanReviewDecision, ModelCatalog, ReviewDecisionRequest
from issuegate.embedding import get_embedding_provider
from issuegate.github import GitHubError, GitHubIssueNotFoundError, GitHubPullRequestError, parse_issue_url
from issuegate.llm import ModelInvocationError
from issuegate.models import configured_model_catalog
from issuegate.resources import load_demo_payload
from issuegate.reviews import ReviewConflict, ReviewStore
from issuegate.secrets import deepseek_api_key
from issuegate.service import DemoTools, analyze_github_issue

logger = logging.getLogger(__name__)
WEB = Path(__file__).resolve().parent / "web"
PORTFOLIO = Path(__file__).resolve().parents[1] / "portfolio"
ENVIRONMENT = os.getenv("ISSUEGATE_ENV", "development").strip().lower() or "development"
PRODUCTION = ENVIRONMENT == "production"
MAX_REQUEST_BYTES = max(4096, int(os.getenv("ISSUEGATE_MAX_REQUEST_BYTES", "8192")))
RATE_LIMIT_PER_IP = int(os.getenv("ISSUEGATE_RATE_LIMIT_PER_IP", "3"))
RATE_LIMIT_WINDOW_SECONDS = max(1, float(os.getenv("ISSUEGATE_RATE_LIMIT_WINDOW_SECONDS", "60")))
MAX_CONCURRENT_ANALYSES = max(1, int(os.getenv("ISSUEGATE_MAX_CONCURRENT_ANALYSES", "2")))
CACHE_TTL_SECONDS = max(1, float(os.getenv("ISSUEGATE_ANALYSIS_CACHE_TTL_SECONDS", "120")))
PUBLIC_HTTPS_HOSTS = {"issuegate.eu.cc", "issuegate.55555.uno"}


class _IpRateLimiter:
    def __init__(self, limit: int, window_seconds: float) -> None:
        self.limit = limit
        self.window_seconds = window_seconds
        self._entries: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def allow(self, client_ip: str) -> bool:
        if self.limit <= 0:
            return True
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            timestamps = self._entries.setdefault(client_ip, deque())
            while timestamps and timestamps[0] <= cutoff:
                timestamps.popleft()
            if len(timestamps) >= self.limit:
                return False
            timestamps.append(now)
            if len(self._entries) > 1024:
                self._entries = {key: value for key, value in self._entries.items() if value and value[-1] > cutoff}
            return True


_rate_limiter = _IpRateLimiter(RATE_LIMIT_PER_IP, RATE_LIMIT_WINDOW_SECONDS)
_analysis_slots = threading.BoundedSemaphore(MAX_CONCURRENT_ANALYSES)
_result_cache: dict[str, tuple[float, AnalysisResult]] = {}
_cache_lock = threading.Lock()
_warmup_task: asyncio.Task[None] | None = None


def review_store() -> ReviewStore:
    return ReviewStore()


def _client_ip(request: Request) -> str:
    client = request.client
    return client.host if client and client.host else "unknown"


def _cache_key(issue_url: str, model: str | None) -> str:
    return f"{issue_url.strip()}\x00{model or ''}"


def _cached_result(key: str) -> AnalysisResult | None:
    now = time.monotonic()
    with _cache_lock:
        item = _result_cache.get(key)
        if item is None:
            return None
        created, result = item
        if now - created > CACHE_TTL_SECONDS:
            _result_cache.pop(key, None)
            return None
        return result.model_copy(deep=True)


def _remember_result(key: str, result: AnalysisResult) -> None:
    with _cache_lock:
        _result_cache[key] = (time.monotonic(), result.model_copy(deep=True))
        if len(_result_cache) > 512:
            oldest = min(_result_cache, key=lambda item: _result_cache[item][0])
            _result_cache.pop(oldest, None)


def _acquire_analysis_slot(request: Request) -> None:
    # Desktop launches are single-user and must preserve the existing local
    # behavior. Public throttling is enabled only for the production service.
    if not PRODUCTION:
        return
    if not _rate_limiter.allow(_client_ip(request)):
        raise HTTPException(status_code=429, detail="请求过于频繁，请稍后再试")
    if not _analysis_slots.acquire(blocking=False):
        raise HTTPException(status_code=429, detail="当前分析任务较多，请稍后再试")


def _release_analysis_slot() -> None:
    if PRODUCTION:
        _analysis_slots.release()


async def _startup() -> None:
    global _warmup_task
    provider = get_embedding_provider()
    if provider is not None and hasattr(provider, "start_background_warmup"):
        _warmup_task = provider.start_background_warmup()


async def _shutdown() -> None:
    global _warmup_task
    if _warmup_task is not None and not _warmup_task.done():
        _warmup_task.cancel()
        await asyncio.gather(_warmup_task, return_exceptions=True)
    _warmup_task = None


def _cors_origins() -> list[str]:
    configured = os.getenv("ISSUEGATE_CORS_ORIGINS", "")
    if configured.strip():
        return [origin.strip() for origin in configured.split(",") if origin.strip()]
    if PRODUCTION:
        return []
    return ["http://localhost:4173", "http://127.0.0.1:4173", "http://localhost:4174", "http://127.0.0.1:4174"]


app = FastAPI(
    title="IssueGate",
    version="0.1.0",
    description="GitHub Issue 智能分诊与开发准入助手",
    docs_url=None if PRODUCTION else "/docs",
    redoc_url=None if PRODUCTION else "/redoc",
    openapi_url=None if PRODUCTION else "/openapi.json",
    on_startup=[_startup],
    on_shutdown=[_shutdown],
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins(),
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
    expose_headers=["X-IssueGate-Result-Cache"],
)


@app.middleware("http")
async def public_request_guard(request: Request, call_next):
    if PRODUCTION and (request.url.path == "/static" or request.url.path.startswith("/static/")):
        response = JSONResponse(status_code=404, content={"error": "资源不存在"})
    elif PRODUCTION and request.url.scheme == "http" and request.url.hostname in PUBLIC_HTTPS_HOSTS:
        response = RedirectResponse(str(request.url.replace(scheme="https")), status_code=308)
    else:
        if PRODUCTION and request.url.path in {"/docs", "/redoc", "/openapi.json"}:
            return JSONResponse(status_code=404, content={"error": "资源不存在"})
        if PRODUCTION and request.method in {"POST", "PUT", "PATCH"}:
            content_length = request.headers.get("content-length")
            if content_length:
                try:
                    too_large = int(content_length) > MAX_REQUEST_BYTES
                except ValueError:
                    too_large = True
                if too_large:
                    return JSONResponse(status_code=413, content={"error": "请求内容过大"})
        response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if PRODUCTION and request.url.scheme == "https":
        response.headers["Strict-Transport-Security"] = "max-age=31536000"
    return response


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    del request, exc
    if PRODUCTION:
        return JSONResponse(status_code=422, content={"error": "请求参数无效"})
    return JSONResponse(status_code=422, content={"detail": "请求参数无效"})


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    del request
    if not PRODUCTION:
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})
    if exc.status_code == 413:
        message = "请求内容过大"
    elif exc.status_code == 429:
        message = str(exc.detail) if isinstance(exc.detail, str) else "请求过于频繁，请稍后再试"
    elif exc.status_code in {400, 404, 409, 422}:
        message = str(exc.detail) if isinstance(exc.detail, str) else "请求无效"
    elif exc.status_code in {502, 503, 504}:
        message = "分析失败，请稍后重试"
    else:
        message = "请求失败，请稍后重试"
    return JSONResponse(status_code=exc.status_code, content={"error": message})


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled request %s %s", request.method, request.url.path, exc_info=exc)
    if PRODUCTION:
        return JSONResponse(status_code=500, content={"error": "分析失败，请稍后重试"})
    return JSONResponse(status_code=500, content={"detail": "服务器内部错误"})


@app.get("/api/health")
async def health() -> dict[str, Any]:
    provider = get_embedding_provider()
    embedding_state = getattr(provider, "status", "disabled") if provider is not None else "disabled"
    mode = os.getenv("ISSUEGATE_EMBEDDING", "local").strip().lower() or "local"
    return {"status": "ok", "service": "IssueGate", "environment": ENVIRONMENT, "llm_enabled": bool(deepseek_api_key()), "embedding_mode": mode, "embedding_status": embedding_state}


@app.get("/api/embedding-status")
async def embedding_status() -> dict[str, str | bool]:
    provider = get_embedding_provider()
    if provider is None:
        return {"status": "disabled", "ready": False, "provider": "none"}
    return {"status": getattr(provider, "status", "ready"), "ready": bool(getattr(provider, "is_ready", True)), "provider": getattr(provider, "name", "unknown")}


@app.get("/api/launcher-info")
async def launcher_info() -> dict[str, str]:
    key_policy = "launcher_explicit_only" if os.getenv("ISSUEGATE_DISABLE_DEEPSEEK_SECRET_FILE") == "1" else "external"
    return {"service": "IssueGate", "interface": "portfolio", "version": "1", "key_policy": key_policy}


@app.get("/api/models", response_model=ModelCatalog)
async def models() -> ModelCatalog:
    return await configured_model_catalog().list_models()


@app.post("/api/demo", response_model=AnalysisResult)
async def demo(request: Request) -> AnalysisResult:
    key = "__demo__"
    cached = _cached_result(key)
    if cached is not None:
        return cached
    _acquire_analysis_slot(request)
    try:
        payload = load_demo_payload()
        tools = DemoTools(payload)
        result = review_store().save_analysis(await IssueGateAgent(tools).analyze(payload["issue"]["url"]))
        _remember_result(key, result)
        return result
    finally:
        _release_analysis_slot()


@app.post("/api/analyze", response_model=AnalysisResult)
async def analyze(request: Request, body: AnalysisRequest, response: Response) -> AnalysisResult:
    try:
        parse_issue_url(body.issue_url)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    _acquire_analysis_slot(request)
    try:
        catalog = await configured_model_catalog().list_models()
        if not catalog.llm_enabled:
            raise HTTPException(status_code=503, detail="DeepSeek API Key 未配置，在线分析无法调用模型")
        allowed_models = {item.id for item in catalog.models}
        if body.model is not None and body.model not in allowed_models:
            raise HTTPException(status_code=422, detail="所选模型不在服务端当前可用模型列表中")
        selected_model = body.model or catalog.default_model
        try:
            token = None if PRODUCTION else body.github_token
            result = await analyze_github_issue(body.issue_url, token, model=selected_model, allowed_models=allowed_models)
            saved = review_store().save_analysis(result)
            response.headers["X-IssueGate-Result-Cache"] = "miss"
            return saved
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        except AgentTimeoutError as exc:
            raise HTTPException(status_code=504, detail=str(exc)) from exc
        except ModelInvocationError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        except GitHubIssueNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except GitHubPullRequestError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        except GitHubError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
    finally:
        _release_analysis_slot()


@app.get("/api/analyses/{analysis_id}", response_model=AnalysisResult, include_in_schema=not PRODUCTION)
async def saved_analysis(analysis_id: str) -> AnalysisResult:
    if PRODUCTION:
        raise HTTPException(status_code=404, detail="资源不存在")
    try:
        return review_store().read_analysis(analysis_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="分析记录不存在") from exc


@app.get("/api/reviews/{review_id}", response_model=HumanReviewDecision, include_in_schema=not PRODUCTION)
async def get_review(review_id: str) -> HumanReviewDecision:
    if PRODUCTION:
        raise HTTPException(status_code=404, detail="资源不存在")
    try:
        return review_store().read_review(review_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="审核记录不存在") from exc


@app.post("/api/reviews/{review_id}/decision", response_model=AnalysisResult, include_in_schema=not PRODUCTION)
async def review_decision(review_id: str, body: ReviewDecisionRequest) -> AnalysisResult:
    if PRODUCTION:
        raise HTTPException(status_code=404, detail="资源不存在")
    try:
        return review_store().decide(review_id, **body.model_dump())
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="审核记录不存在") from exc
    except ReviewConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


app.mount("/static", StaticFiles(directory=WEB), name="static")
app.mount("/", StaticFiles(directory=PORTFOLIO, html=True), name="portfolio")

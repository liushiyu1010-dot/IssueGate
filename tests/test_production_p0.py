"""P0 acceptance tests for the public, single-instance deployment.

These tests describe the production boundary before the implementation is
changed.  The production app is reloaded per fixture so the existing desktop
TestClient in ``test_api.py`` keeps its local-development behavior.
"""

from __future__ import annotations

import importlib
import json
from pathlib import Path
import threading

import pytest
from fastapi.testclient import TestClient

from issuegate.github import GitHubError


@pytest.fixture
def production_api(monkeypatch):
    """Load a fresh API app with the public deployment settings enabled."""

    monkeypatch.setenv("ISSUEGATE_ENV", "production")
    monkeypatch.setenv("ISSUEGATE_DISABLE_DEEPSEEK_SECRET_FILE", "1")
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    monkeypatch.setenv("ISSUEGATE_EMBEDDING", "none")

    import issuegate.api as api

    api = importlib.reload(api)
    from types import SimpleNamespace

    async def list_models():
        return SimpleNamespace(
            models=[SimpleNamespace(id="deepseek-flash")],
            default_model="deepseek-flash",
            llm_enabled=True,
        )

    monkeypatch.setattr(api, "configured_model_catalog", lambda: SimpleNamespace(list_models=list_models))
    try:
        yield api
    finally:
        # Restore the desktop defaults for the rest of the test suite. The
        # module-level FastAPI app captures its environment at import time.
        monkeypatch.setenv("ISSUEGATE_ENV", "development")
        monkeypatch.delenv("ISSUEGATE_DISABLE_DEEPSEEK_SECRET_FILE", raising=False)
        importlib.reload(api)


def _client(api) -> TestClient:
    return TestClient(api.app, raise_server_exceptions=False)


@pytest.mark.parametrize("limit", [0, -1])
def test_ip_rate_limiter_allows_all_requests_when_limit_is_non_positive(limit):
    from issuegate.api import _IpRateLimiter

    limiter = _IpRateLimiter(limit, 60)

    assert [limiter.allow("198.51.100.10") for _ in range(4)] == [True] * 4
    assert limiter._entries == {}


def test_ip_rate_limiter_enforces_positive_window_limit():
    from issuegate.api import _IpRateLimiter

    limiter = _IpRateLimiter(2, 60)

    assert limiter.allow("198.51.100.10") is True
    assert limiter.allow("198.51.100.10") is True
    assert limiter.allow("198.51.100.10") is False
    assert limiter.allow("198.51.100.11") is True


def test_analysis_slots_remain_bounded_even_when_ip_limit_can_be_disabled(production_api):
    assert production_api.MAX_CONCURRENT_ANALYSES >= 1
    assert isinstance(production_api._analysis_slots, threading.BoundedSemaphore)


def test_production_hides_interactive_api_documentation(production_api):
    client = _client(production_api)

    home = client.get("/")
    assert home.status_code == 200
    assert "IssueGate" in home.text
    assert client.get("/docs").status_code == 404
    assert client.get("/redoc").status_code == 404
    assert client.get("/openapi.json").status_code == 404


def test_health_response_contains_only_non_secret_runtime_state(production_api, monkeypatch, tmp_path):
    secret = "deepseek-test-secret"
    github_secret = "github-test-secret"
    data_dir = str(tmp_path / "private-data")
    monkeypatch.setenv("DEEPSEEK_API_KEY", secret)
    monkeypatch.setenv("GITHUB_TOKEN", github_secret)
    monkeypatch.setenv("ISSUEGATE_DATA_DIR", data_dir)

    response = _client(production_api).get("/api/health")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "IssueGate"
    assert secret not in response.text
    assert github_secret not in response.text
    assert data_dir not in response.text
    assert all("key" not in key.lower() and "token" not in key.lower() for key in payload)
    assert all("path" not in key.lower() for key in payload)


def test_production_analyze_is_rate_limited_per_client_ip(production_api, monkeypatch):
    calls: list[str | None] = []

    async def fail_upstream(issue_url, token=None, *, model=None, allowed_models=None):
        calls.append(token)
        raise GitHubError("upstream unavailable")

    monkeypatch.setattr(production_api, "analyze_github_issue", fail_upstream)

    client = _client(production_api)
    responses = [
        client.post(
            "/api/analyze",
            json={"issue_url": "https://github.com/acme/demo/issues/8"},
        )
        for _ in range(4)
    ]

    assert [response.status_code for response in responses[:3]] == [502, 502, 502]
    assert responses[3].status_code == 429
    assert "error" in responses[3].json()
    assert calls == [None, None, None]


def test_production_rejects_oversized_analyze_request(production_api, monkeypatch):
    async def fail_upstream(issue_url, token=None, *, model=None, allowed_models=None):
        raise GitHubError("upstream should not be called for an oversized request")

    monkeypatch.setattr(production_api, "analyze_github_issue", fail_upstream)

    response = _client(production_api).post(
        "/api/analyze",
        content=json.dumps(
            {
                "issue_url": "https://github.com/acme/demo/issues/8",
                "unused_client_payload": "x" * 10000,
            }
        ),
        headers={"content-type": "application/json"},
    )

    assert response.status_code == 413
    assert response.json().get("error") == "请求内容过大"
    assert "Traceback" not in response.text


def test_production_does_not_forward_browser_github_token(production_api, monkeypatch):
    received_tokens: list[str | None] = []

    async def fail_upstream(issue_url, token=None, *, model=None, allowed_models=None):
        received_tokens.append(token)
        raise GitHubError("upstream unavailable")

    monkeypatch.setattr(production_api, "analyze_github_issue", fail_upstream)

    response = _client(production_api).post(
        "/api/analyze",
        json={
            "issue_url": "https://github.com/acme/demo/issues/8",
            "github_token": "browser-token-must-not-be-forwarded",
        },
    )

    assert response.status_code == 502
    assert received_tokens == [None]
    assert "browser-token-must-not-be-forwarded" not in response.text


def test_production_github_credentials_are_read_only_from_environment(monkeypatch, tmp_path):
    monkeypatch.setenv("ISSUEGATE_ENV", "production")
    monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    from issuegate import secrets

    monkeypatch.setattr(secrets, "SECRETS_FILE", tmp_path / "secrets.env")
    (tmp_path / "secrets.env").write_text("GITHUB_TOKEN=local-file-token\n", encoding="utf-8")

    importlib.reload(secrets)
    monkeypatch.setattr(secrets, "SECRETS_FILE", tmp_path / "secrets.env")
    assert secrets.github_token() is None

    monkeypatch.setenv("GITHUB_TOKEN", "server-token")
    assert secrets.github_token() == "server-token"


def test_embedding_none_keeps_api_available(monkeypatch):
    monkeypatch.setenv("ISSUEGATE_EMBEDDING", "none")

    from issuegate import embedding

    importlib.reload(embedding)
    assert embedding.get_embedding_provider() is None

    response = TestClient(importlib.import_module("issuegate.api").app).get("/api/embedding-status")
    assert response.status_code == 200
    assert response.json() == {"status": "disabled", "ready": False, "provider": "none"}


def test_review_store_uses_explicit_production_data_directory(tmp_path, monkeypatch):
    data_dir = tmp_path / "persistent-volume"
    monkeypatch.setenv("ISSUEGATE_DATA_DIR", str(data_dir))
    monkeypatch.delenv("ISSUEGATE_DB_PATH", raising=False)

    from issuegate.reviews import ReviewStore

    store = ReviewStore()

    assert Path(store.path) == data_dir / "issuegate.db"
    assert (data_dir / "issuegate.db").is_file()


def test_unhandled_production_exception_is_sanitized(production_api, monkeypatch):
    async def leak_traceback(issue_url, token=None, *, model=None, allowed_models=None):
        raise RuntimeError("FileNotFoundError: E:\\private\\secret\\issuegate.db")

    monkeypatch.setattr(production_api, "analyze_github_issue", leak_traceback)

    response = _client(production_api).post(
        "/api/analyze",
        json={"issue_url": "https://github.com/acme/demo/issues/8"},
    )

    assert response.status_code == 500
    assert response.json().get("error") == "分析失败，请稍后重试"
    assert "FileNotFoundError" not in response.text
    assert "E:\\private\\secret" not in response.text
    assert "Traceback" not in response.text

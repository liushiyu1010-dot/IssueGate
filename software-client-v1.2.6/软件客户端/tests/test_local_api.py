from __future__ import annotations

import importlib
import json
import os
import sqlite3
import sys
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient
from fastapi.staticfiles import StaticFiles
import httpx
import pytest


CLIENT_ROOT = Path(__file__).resolve().parents[1]
STAGED_SOURCE = CLIENT_ROOT / "semantic-release" / "source"
if str(STAGED_SOURCE) not in sys.path:
    sys.path.insert(0, str(STAGED_SOURCE))


def _desktop_module(name: str):
    module_path = CLIENT_ROOT / "desktop" / f"{name}.py"
    assert module_path.is_file(), f"Desktop module has not been implemented yet: {module_path}"
    if str(CLIENT_ROOT) not in sys.path:
        sys.path.insert(0, str(CLIENT_ROOT))
    return importlib.import_module(f"desktop.{name}")


def _snapshot_db(path: Path) -> None:
    with sqlite3.connect(path) as db:
        db.execute("CREATE TABLE analysis_snapshots(analysis_id TEXT PRIMARY KEY, payload TEXT NOT NULL)")
        db.execute("CREATE TABLE human_reviews(review_id TEXT PRIMARY KEY, analysis_id TEXT NOT NULL, payload TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0)")
        result = {
            "analysis_id": "snapshot-a1",
            "issue": {"url": "https://github.com/acme/widget/issues/18", "repository": "acme/widget", "number": 18, "title": "Wrong button label"},
            "route": "needs_info",
            "category": "bug",
            "analysis_mode": "rules",
        }
        db.execute("INSERT INTO analysis_snapshots VALUES (?, ?)", ("snapshot-a1", json.dumps(result)))
        db.execute("INSERT INTO human_reviews VALUES (?, ?, ?, ?)", ("review-a1", "snapshot-a1", '{"review_id":"review-a1"}', 0))


def _remote_analysis_payload() -> dict[str, object]:
    return {
        "analysis_id": "upstream-analysis-id",
        "issue": {
            "owner": "acme", "repo": "widget", "number": 18,
            "title": "Wrong button label", "url": "https://github.com/acme/widget/issues/18",
        },
        "category": "bug", "route": "needs_info", "confidence": 0.72,
        "reply_draft": "Please provide reproduction steps.",
        "analysis_mode": "deepseek", "model_used": "deepseek-flash",
        "embedding_provider": "bge-m3", "semantic_query_count": 2,
        "vector_hit_count": 3, "semantic_embedding_ms": 40,
        "vector_search_ms": 5, "semantic_query_cache_hits": 1,
        "model_calls": [
            {"stage": stage, "requested_model": "deepseek-flash", "returned_model": "deepseek-flash", "status": "succeeded", "parse_status": "ok"}
            for stage in ("retrieval", "synthesis")
        ],
    }


def test_remote_analysis_uses_fixed_upstream_and_saves_result_to_local_history(tmp_path: Path) -> None:
    local_api = _desktop_module("local_api")
    requests: list[httpx.Request] = []
    poll_count = 0

    def upstream(request: httpx.Request) -> httpx.Response:
        nonlocal poll_count
        requests.append(request)
        if request.method == "POST" and request.url.path == "/api/analysis-tasks":
            assert request.headers.get("idempotency-key")
            return httpx.Response(202, json={
                "task_id": "task-123",
                "status": "queued",
                "stage": "queued",
                "poll_after_ms": 1,
            })
        if request.method == "GET" and request.url.path == "/api/analysis-tasks/task-123":
            poll_count += 1
            if poll_count == 1:
                return httpx.Response(200, json={"task_id": "task-123", "status": "running", "stage": "deepseek_planning", "poll_after_ms": 1})
            return httpx.Response(200, json={
                "task_id": "task-123",
                "status": "succeeded",
                "result": _remote_analysis_payload(),
            })
        return httpx.Response(404, json={"detail": "unexpected request"})

    api = FastAPI()
    api.include_router(local_api.create_desktop_router(
        database_path=tmp_path / "remote-analysis.sqlite",
        remote_transport=httpx.MockTransport(upstream),
    ))

    with TestClient(api) as client:
        response = client.post("/api/desktop/remote/analyze", json={
            "issue_url": "https://github.com/acme/widget/issues/18",
            "model": "deepseek-flash",
        }, headers={"Idempotency-Key": "desktop-request-123"})
        assert response.status_code == 200, response.text
        result = response.json()
        assert result["analysis_id"] != "upstream-analysis-id"
        assert result["issue"]["url"] == "https://github.com/acme/widget/issues/18"
        assert client.get("/api/desktop/analyses").json()["count"] == 1
        exported = client.get(f"/api/desktop/analyses/{result['analysis_id']}/export")
        assert exported.status_code == 200
        assert exported.json()["analysis_id"] == result["analysis_id"]
        for field in ("embedding_provider", "semantic_query_count", "vector_hit_count",
                      "semantic_embedding_ms", "vector_search_ms", "semantic_query_cache_hits", "model_calls"):
            assert result[field] == _remote_analysis_payload()[field]
            assert exported.json()[field] == _remote_analysis_payload()[field]

    assert [str(request.url) for request in requests] == [
        "https://issuegate.eu.cc/api/analysis-tasks",
        "https://issuegate.eu.cc/api/analysis-tasks/task-123",
        "https://issuegate.eu.cc/api/analysis-tasks/task-123",
    ]
    assert json.loads(requests[0].read()) == {
        "issue_url": "https://github.com/acme/widget/issues/18",
        "model": "deepseek-flash",
    }
    assert requests[0].headers["idempotency-key"] == "desktop-request-123"
    assert "authorization" not in requests[0].headers
    assert "x-github-token" not in requests[0].headers
    assert "api-key" not in requests[0].headers


def test_remote_analysis_reports_server_task_failure_without_saving_rules_result(tmp_path: Path) -> None:
    local_api = _desktop_module("local_api")

    def upstream(request: httpx.Request) -> httpx.Response:
        if request.method == "POST":
            return httpx.Response(202, json={"task_id": "failed-task", "status": "queued", "poll_after_ms": 1})
        return httpx.Response(200, json={
            "task_id": "failed-task",
            "status": "failed",
            "error_code": "deepseek_timeout",
            "error_summary": "DeepSeek 请求超时。",
        })

    api = FastAPI()
    api.include_router(local_api.create_desktop_router(
        database_path=tmp_path / "remote-task-failure.sqlite",
        remote_transport=httpx.MockTransport(upstream),
    ))

    with TestClient(api) as client:
        response = client.post("/api/desktop/remote/analyze", json={
            "issue_url": "https://github.com/acme/widget/issues/18",
            "model": "deepseek-flash",
        })
        assert response.status_code == 502
        assert "deepseek_timeout" in response.text
        assert client.get("/api/desktop/analyses").json()["count"] == 0


def test_remote_analysis_cancels_server_task_when_local_request_disconnects(tmp_path: Path) -> None:
    local_api = _desktop_module("local_api")
    requests: list[httpx.Request] = []
    disconnect_checks = 0

    async def disconnected(_request) -> bool:
        nonlocal disconnect_checks
        disconnect_checks += 1
        return disconnect_checks > 2

    def upstream(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.method == "POST" and request.url.path == "/api/analysis-tasks":
            return httpx.Response(202, json={"task_id": "cancel-me", "status": "queued", "poll_after_ms": 1})
        if request.method == "GET":
            return httpx.Response(200, json={"task_id": "cancel-me", "status": "running", "stage": "retrieval", "poll_after_ms": 1})
        if request.method == "POST" and request.url.path == "/api/analysis-tasks/cancel-me/cancel":
            return httpx.Response(200, json={"task_id": "cancel-me", "status": "cancelled"})
        return httpx.Response(404, json={"detail": "unexpected request"})

    api = FastAPI()
    api.include_router(local_api.create_desktop_router(
        database_path=tmp_path / "remote-task-cancel.sqlite",
        remote_transport=httpx.MockTransport(upstream),
        disconnect_checker=disconnected,
    ))

    with TestClient(api) as client:
        response = client.post("/api/desktop/remote/analyze", json={
            "issue_url": "https://github.com/acme/widget/issues/18",
        })

    assert response.status_code == 499
    assert [request.url.path for request in requests] == [
        "/api/analysis-tasks",
        "/api/analysis-tasks/cancel-me",
        "/api/analysis-tasks/cancel-me/cancel",
    ]


def test_remote_analysis_retries_transient_task_status_errors_by_task_id(tmp_path: Path) -> None:
    local_api = _desktop_module("local_api")
    requests: list[httpx.Request] = []
    poll_count = 0

    def upstream(request: httpx.Request) -> httpx.Response:
        nonlocal poll_count
        requests.append(request)
        if request.method == "POST":
            return httpx.Response(202, json={"task_id": "retry-task", "status": "queued", "poll_after_ms": 1})
        poll_count += 1
        if poll_count == 1:
            return httpx.Response(503, json={"detail": "temporarily unavailable"})
        if poll_count == 2:
            return httpx.Response(200, json={"task_id": "retry-task", "status": "running", "poll_after_ms": 1})
        return httpx.Response(200, json={
            "task_id": "retry-task",
            "status": "succeeded",
            "result": _remote_analysis_payload(),
        })

    api = FastAPI()
    api.include_router(local_api.create_desktop_router(
        database_path=tmp_path / "remote-task-retry.sqlite",
        remote_transport=httpx.MockTransport(upstream),
    ))

    with TestClient(api) as client:
        response = client.post("/api/desktop/remote/analyze", json={
            "issue_url": "https://github.com/acme/widget/issues/18",
        })

    assert response.status_code == 200, response.text
    assert [request.url.path for request in requests] == [
        "/api/analysis-tasks",
        "/api/analysis-tasks/retry-task",
        "/api/analysis-tasks/retry-task",
        "/api/analysis-tasks/retry-task",
    ]


def test_create_response_lost_retries_same_key_without_duplicate_work(tmp_path: Path, monkeypatch) -> None:
    local_api = _desktop_module("local_api")
    async def no_wait(_delay):
        pass
    monkeypatch.setattr(local_api.asyncio, "sleep", no_wait)
    submissions = []

    def upstream(request):
        if request.url.path == "/api/analysis-tasks":
            submissions.append(request.headers["idempotency-key"])
            if len(submissions) == 1:
                raise httpx.ReadTimeout("response lost after acceptance", request=request)
            return httpx.Response(202, json={"task_id": "once", "status": "running"})
        return httpx.Response(200, json={"task_id": "once", "status": "succeeded", "result": _remote_analysis_payload()})

    api = FastAPI()
    api.include_router(local_api.create_desktop_router(database_path=tmp_path / "once.db", remote_transport=httpx.MockTransport(upstream)))
    with TestClient(api) as client:
        response = client.post("/api/desktop/remote/analyze", json={"issue_url": "https://github.com/acme/widget/issues/18"})
        assert response.status_code == 200, response.text
        assert client.get("/api/desktop/analyses").json()["count"] == 1
    assert len(submissions) == 2 and len(set(submissions)) == 1


def test_create_response_never_arrives_cancels_by_idempotency_key(tmp_path: Path, monkeypatch) -> None:
    local_api = _desktop_module("local_api")
    async def no_wait(_delay):
        pass
    monkeypatch.setattr(local_api.asyncio, "sleep", no_wait)
    submissions, cancellations = [], []

    def upstream(request):
        if request.url.path == "/api/analysis-tasks/cancel":
            cancellations.append(request.headers["idempotency-key"])
            return httpx.Response(202, json={"status": "cancelled"})
        submissions.append(request.headers["idempotency-key"])
        raise httpx.ReadTimeout("response lost", request=request)

    api = FastAPI()
    api.include_router(local_api.create_desktop_router(database_path=tmp_path / "lost.db", remote_transport=httpx.MockTransport(upstream)))
    with TestClient(api) as client:
        response = client.post("/api/desktop/remote/analyze", json={"issue_url": "https://github.com/acme/widget/issues/18"})
        assert response.status_code == 504
        assert client.get("/api/desktop/analyses").json()["count"] == 0
    assert len(submissions) == 3 and len(set(submissions)) == 1
    assert cancellations == [submissions[0]]


@pytest.mark.parametrize("status,expected_polls", [(404, 1), (503, 5)])
def test_status_failure_stops_without_waiting_fifteen_minutes(tmp_path: Path, monkeypatch, status, expected_polls) -> None:
    local_api = _desktop_module("local_api")
    async def no_wait(_delay):
        pass
    monkeypatch.setattr(local_api.asyncio, "sleep", no_wait)
    polls = 0

    def upstream(request):
        nonlocal polls
        if request.method == "POST":
            return httpx.Response(202, json={"task_id": "gone", "status": "queued"})
        polls += 1
        # Guard the pre-fix infinite retry without a fifteen-minute test.
        if polls > expected_polls:
            raise AssertionError("Client kept polling beyond the retry budget")
        return httpx.Response(status, json={"detail": "status unavailable"})

    api = FastAPI()
    api.include_router(local_api.create_desktop_router(database_path=tmp_path / "poll.db", remote_transport=httpx.MockTransport(upstream)))
    with TestClient(api) as client:
        response = client.post("/api/desktop/remote/analyze", json={"issue_url": "https://github.com/acme/widget/issues/18"})
        assert response.status_code == status
        assert client.get("/api/desktop/analyses").json()["count"] == 0
    assert polls == expected_polls


def test_disconnect_during_last_poll_does_not_save_snapshot(tmp_path: Path) -> None:
    local_api = _desktop_module("local_api")
    disconnected = False
    async def check(_request):
        return disconnected
    def upstream(request):
        nonlocal disconnected
        if request.method == "POST":
            return httpx.Response(202, json={"task_id": "late", "status": "queued"})
        disconnected = True
        return httpx.Response(200, json={"task_id": "late", "status": "succeeded", "result": _remote_analysis_payload()})
    api = FastAPI()
    api.include_router(local_api.create_desktop_router(database_path=tmp_path / "late.db", remote_transport=httpx.MockTransport(upstream), disconnect_checker=check))
    with TestClient(api) as client:
        response = client.post("/api/desktop/remote/analyze", json={"issue_url": "https://github.com/acme/widget/issues/18"})
        assert response.status_code == 499
        assert client.get("/api/desktop/analyses").json()["count"] == 0


def test_remote_analysis_rejects_client_credentials_instead_of_forwarding_them(tmp_path: Path) -> None:
    local_api = _desktop_module("local_api")
    requests: list[httpx.Request] = []
    api = FastAPI()
    api.include_router(local_api.create_desktop_router(
        database_path=tmp_path / "remote-analysis.sqlite",
        remote_transport=httpx.MockTransport(lambda request: requests.append(request) or httpx.Response(500)),
    ))

    with TestClient(api) as client:
        response = client.post("/api/desktop/remote/analyze", json={
            "issue_url": "https://github.com/acme/widget/issues/18",
            "github_token": "must-not-leave-this-computer",
        })

    assert response.status_code == 400
    assert requests == []


def test_remote_analysis_rejects_credentials_embedded_in_issue_url(tmp_path: Path) -> None:
    local_api = _desktop_module("local_api")
    requests: list[httpx.Request] = []
    api = FastAPI()
    api.include_router(local_api.create_desktop_router(
        database_path=tmp_path / "remote-analysis.sqlite",
        remote_transport=httpx.MockTransport(lambda request: requests.append(request) or httpx.Response(500)),
    ))
    unsafe_urls = (
        "https://github.com/acme?token=ghp_PRIVATE/widget/issues/18",
        "https://github.com/acme#token=ghp_PRIVATE/widget/issues/18",
        "https://ghp_PRIVATE@github.com/acme/widget/issues/18",
    )

    with TestClient(api) as client:
        for issue_url in unsafe_urls:
            response = client.post("/api/desktop/remote/analyze", json={"issue_url": issue_url})
            assert response.status_code == 422, (issue_url, response.text)

    assert requests == []


def test_remote_analysis_fails_closed_on_timeout_connection_http_and_schema_errors(tmp_path: Path) -> None:
    local_api = _desktop_module("local_api")
    failure = {"kind": "timeout"}

    def upstream(request: httpx.Request) -> httpx.Response:
        if failure["kind"] == "timeout":
            raise httpx.ReadTimeout("private upstream detail")
        if failure["kind"] == "connection":
            raise httpx.ConnectError("private connection detail")
        if failure["kind"] == "http":
            return httpx.Response(503, json={"detail": "private upstream detail"})
        if failure["kind"] == "redirect":
            return httpx.Response(302, json=_remote_analysis_payload())
        return httpx.Response(200, json={"analysis_id": "incomplete"})

    api = FastAPI()
    database = tmp_path / "remote-failures.sqlite"
    api.include_router(local_api.create_desktop_router(
        database_path=database,
        remote_transport=httpx.MockTransport(upstream),
    ))

    with TestClient(api) as client:
        for kind, expected_status in (("timeout", 504), ("connection", 503), ("http", 503), ("redirect", 502), ("schema", 502)):
            failure["kind"] = kind
            response = client.post("/api/desktop/remote/analyze", json={
                "issue_url": "https://github.com/acme/widget/issues/18",
            })
            assert response.status_code == expected_status, (kind, response.text)
            assert "private" not in response.text
            assert client.get("/api/desktop/analyses").json()["count"] == 0


@pytest.mark.parametrize("invalid", ["wrong_issue", "invalid_schema", "rules", "semantic", "wrong_model"])
def test_remote_analysis_rejects_invalid_completed_results(tmp_path: Path, invalid: str) -> None:
    local_api = _desktop_module("local_api")
    wrong_issue = _remote_analysis_payload()
    if invalid == "wrong_issue":
        wrong_issue["issue"] = {**wrong_issue["issue"], "number": 19, "url": "https://github.com/acme/widget/issues/19"}
    elif invalid == "invalid_schema":
        wrong_issue.pop("reply_draft")
    elif invalid == "rules":
        wrong_issue["analysis_mode"] = "rules"
    elif invalid == "semantic":
        wrong_issue["semantic_query_count"] = 0
    elif invalid == "wrong_model":
        wrong_issue["model_used"] = "deepseek-v4-pro"
    def upstream(request):
        if request.method == "POST":
            return httpx.Response(202, json={"task_id": "invalid", "status": "queued", "model": "deepseek-flash"})
        return httpx.Response(200, json={"task_id": "invalid", "status": "succeeded", "result": wrong_issue})
    api = FastAPI()
    database = tmp_path / "wrong-issue.sqlite"
    api.include_router(local_api.create_desktop_router(
        database_path=database,
        remote_transport=httpx.MockTransport(upstream),
    ))

    with TestClient(api) as client:
        response = client.post("/api/desktop/remote/analyze", json={
            "issue_url": "https://github.com/acme/widget/issues/18",
        })
        assert response.status_code == 502
        assert client.get("/api/desktop/analyses").json()["count"] == 0


def test_remote_status_endpoints_proxy_health_models_and_server_bge_status(tmp_path: Path) -> None:
    local_api = _desktop_module("local_api")
    responses = {
        "/api/health": {"status": "ok", "llm_enabled": True},
        "/api/models": {
            "models": [{"id": "deepseek-flash", "name": "DeepSeek Flash", "description": "Fast", "recommended": True}],
            "default_model": "deepseek-flash", "source": "remote", "llm_enabled": True, "message": "Ready",
        },
        "/api/embedding-status": {"status": "ready", "ready": True, "provider": "bge-m3"},
    }
    requests: list[str] = []

    def upstream(request: httpx.Request) -> httpx.Response:
        requests.append(str(request.url))
        return httpx.Response(200, json=responses[request.url.path])

    api = FastAPI()
    api.include_router(local_api.create_desktop_router(
        database_path=tmp_path / "remote-status.sqlite",
        remote_transport=httpx.MockTransport(upstream),
    ))

    with TestClient(api) as client:
        assert client.get("/api/desktop/remote/health").json()["llm_enabled"] is True
        assert client.get("/api/desktop/remote/models").json()["default_model"] == "deepseek-flash"
        embedding = client.get("/api/desktop/remote/embedding-status").json()

    assert embedding == {"status": "ready", "ready": True, "provider": "bge-m3"}
    assert requests == [
        "https://issuegate.eu.cc/api/health",
        "https://issuegate.eu.cc/api/models",
        "https://issuegate.eu.cc/api/embedding-status",
    ]


def test_desktop_routes_list_export_and_delete_only_the_requested_snapshot(tmp_path: Path) -> None:
    local_api = _desktop_module("local_api")
    api = FastAPI()
    database = tmp_path / "analyses.sqlite"
    _snapshot_db(database)
    app = local_api.create_desktop_router(
        database_path=database,
    )
    api.include_router(app)

    with TestClient(api) as client:
        listing = client.get("/api/desktop/analyses")
        assert listing.status_code == 200
        assert listing.json() == {
            "analyses": [
                {
                    "analysis_id": "snapshot-a1",
                    "issue_url": "https://github.com/acme/widget/issues/18",
                    "repository": "acme/widget",
                    "issue_number": 18,
                    "title": "Wrong button label",
                    "route": "needs_info",
                    "category": "bug",
                    "analysis_mode": "rules",
                }
            ],
            "count": 1,
        }

        exported = client.get("/api/desktop/analyses/snapshot-a1/export")
        assert exported.status_code == 200
        assert exported.json()["analysis_id"] == "snapshot-a1"
        assert "attachment" in exported.headers["content-disposition"]

        missing = client.delete("/api/desktop/analyses/../../other")
        assert missing.status_code in {404, 422}
        assert client.get("/api/desktop/analyses").json()["count"] == 1

        deleted = client.delete("/api/desktop/analyses/snapshot-a1")
        assert deleted.status_code == 200
        assert deleted.json() == {"deleted": True, "analysis_id": "snapshot-a1"}
        assert client.get("/api/desktop/analyses/snapshot-a1/export").status_code == 404
        assert client.get("/api/desktop/analyses").json() == {"analyses": [], "count": 0}

    with sqlite3.connect(database) as db:
        assert db.execute("SELECT COUNT(*) FROM human_reviews WHERE analysis_id = ?", ("snapshot-a1",)).fetchone()[0] == 0


def test_desktop_route_reads_analysis_detail_from_local_database(tmp_path: Path) -> None:
    local_api = _desktop_module("local_api")
    from issuegate.domain import AnalysisResult
    from issuegate.reviews import ReviewStore

    api = FastAPI()
    database = tmp_path / "analysis-detail.sqlite"
    stored = ReviewStore(database).save_analysis(AnalysisResult.model_validate(_remote_analysis_payload()))
    api.include_router(local_api.create_desktop_router(database_path=database))

    with TestClient(api) as client:
        response = client.get(f"/api/desktop/analyses/{stored.analysis_id}")

    assert response.status_code == 200
    assert response.json()["analysis_id"] == stored.analysis_id
    assert response.json()["issue"]["title"] == "Wrong button label"


def test_client_api_does_not_expose_local_model_key_endpoints(tmp_path: Path) -> None:
    local_api = _desktop_module("local_api")
    api = FastAPI()
    router = local_api.create_desktop_router(database_path=tmp_path / "empty.sqlite")
    api.include_router(router)

    with TestClient(api) as client:
        assert client.get("/api/desktop/key").status_code == 404
        assert client.post("/api/desktop/key", json={"api_key": "client-secret"}).status_code == 404
        assert client.delete("/api/desktop/key").status_code == 404


def test_window_preferences_bridge_reads_persists_and_controls_native_windows(tmp_path: Path) -> None:
    local_api = _desktop_module("local_api")
    api = FastAPI()

    class WindowManagerDouble:
        assistant_on_top = False
        remember_window_position = True
        startup_assistant = False
        main_visible = True
        assistant_visible = False

        class Hotkey:
            registered = True

        _hotkey = Hotkey()

        def set_assistant_on_top(self, value):
            self.assistant_on_top = value

        def set_remember_window_position(self, value):
            self.remember_window_position = value

        def set_startup_assistant(self, value):
            self.startup_assistant = value

        def show_main(self):
            self.main_visible = True

        def show_assistant(self):
            self.assistant_visible = True

        def hide_assistant(self):
            self.assistant_visible = False

    manager = WindowManagerDouble()
    api.include_router(local_api.create_desktop_router(
        database_path=tmp_path / "empty.sqlite",
        window_manager_provider=lambda: manager,
        open_data_directory=lambda: True,
    ))

    with TestClient(api) as client:
        initial = client.get("/api/desktop/window")
        assert initial.status_code == 200
        assert initial.json() == {
            "available": True,
            "assistant_on_top": False,
            "remember_window_position": True,
            "startup_assistant": False,
            "hotkey_registered": True,
            "main_visible": True,
            "assistant_visible": False,
        }
        updated = client.patch("/api/desktop/window", json={
            "assistant_on_top": True,
            "remember_window_position": False,
            "startup_assistant": True,
        })
        assert updated.status_code == 200
        assert manager.assistant_on_top is True
        assert manager.remember_window_position is False
        assert manager.startup_assistant is True

        assert client.post("/api/desktop/window/assistant").json() == {"shown": True}
        assert client.post("/api/desktop/window/assistant/hide").json() == {"hidden": True}
        assert client.post("/api/desktop/window/main").json() == {"shown": True}
        assert client.post("/api/desktop/window/open-data-directory").json() == {"opened": True}
        invalid = client.patch("/api/desktop/window", json={"unknown": True})
        assert invalid.status_code == 400


def test_window_bridge_reports_unavailable_when_not_running_in_desktop_host(tmp_path: Path) -> None:
    local_api = _desktop_module("local_api")
    api = FastAPI()
    api.include_router(local_api.create_desktop_router(
        database_path=tmp_path / "empty.sqlite",
    ))
    with TestClient(api) as client:
        assert client.get("/api/desktop/window").json() == {"available": False}


def test_diagnostics_do_not_report_local_key_configuration(tmp_path: Path) -> None:
    local_api = _desktop_module("local_api")
    api = FastAPI()
    router = local_api.create_desktop_router(database_path=tmp_path / "diagnostics.sqlite")
    api.include_router(router)

    with TestClient(api) as client:
        assert client.post("/api/desktop/key", json={"api_key": "legacy-client-secret"}).status_code == 404

        diagnostics = client.get("/api/desktop/diagnostics")
        assert diagnostics.status_code == 200
        body = diagnostics.json()
        assert body["service"] == "IssueGate Desktop"
        assert body["database_available"] is True
        assert "model_key_configured" not in body
        assert str(tmp_path) not in diagnostics.text
        assert "secret" not in diagnostics.text.casefold()


def test_desktop_diagnostics_reports_truthful_embedding_retrieval(monkeypatch, tmp_path: Path) -> None:
    local_api = _desktop_module("local_api")
    import issuegate.embedding as embedding

    class LexicalProvider:
        name = "hash-lexical"
        status = "ready"
        is_ready = True

    monkeypatch.setattr(embedding, "get_embedding_provider", lambda: LexicalProvider())
    api = FastAPI()
    api.include_router(local_api.create_desktop_router(
        database_path=tmp_path / "diagnostics.sqlite",
    ))

    with TestClient(api) as client:
        diagnostics = client.get("/api/desktop/diagnostics").json()

    assert diagnostics["embedding"]["semantic_ready"] is False
    assert diagnostics["embedding"]["retrieval"] == "BM25 + lexical hash (not semantic)"


def test_startup_environment_clears_inherited_client_credentials(monkeypatch) -> None:
    local_api = _desktop_module("local_api")
    monkeypatch.setenv("GITHUB_TOKEN", "inherited-github-token")
    monkeypatch.setenv("DEEPSEEK_API_KEY", "inherited-value")
    monkeypatch.setenv("OPENAI_API_KEY", "another-inherited-value")
    monkeypatch.setenv("ISSUEGATE_GITHUB_TOKEN", "inherited-issuegate-token")

    local_api.prepare_server_only_runtime_environment()

    assert os.environ["ISSUEGATE_ENV"] == "local"
    assert os.environ["ISSUEGATE_DISABLE_DEEPSEEK_SECRET_FILE"] == "1"
    for name in ("GITHUB_TOKEN", "ISSUEGATE_GITHUB_TOKEN", "DEEPSEEK_API_KEY", "OPENAI_API_KEY"):
        assert name not in os.environ


def test_local_server_uses_loopback_and_releases_its_own_socket() -> None:
    local_api = _desktop_module("local_api")
    from fastapi import FastAPI
    from urllib.request import urlopen

    api = FastAPI()

    @api.get("/health")
    def health():
        return {"status": "ok"}

    server = local_api.LocalApiServer(api, port=0)
    server.start()
    try:
        assert server.host == "127.0.0.1"
        with urlopen(f"{server.url}health", timeout=2) as response:
            assert response.status == 200
            assert json.loads(response.read()) == {"status": "ok"}
    finally:
        server.stop()

    assert server.running is False


def test_client_ui_routes_precede_the_existing_portfolio_root_mount(tmp_path: Path) -> None:
    app_module = _desktop_module("app")
    api = FastAPI()
    portfolio = tmp_path / "portfolio"
    ui = tmp_path / "ui"
    assets = tmp_path / "assets"
    portfolio.mkdir()
    ui.mkdir()
    assets.mkdir()
    (portfolio / "index.html").write_text("<h1>Portfolio</h1>", encoding="utf-8")
    (portfolio / "legacy.html").write_text("Portfolio fallback", encoding="utf-8")
    (ui / "index.html").write_text("<h1>Desktop client</h1>", encoding="utf-8")
    (ui / "styles.css").write_text(".client { color: purple; }", encoding="utf-8")
    (assets / "runtime.dat").write_text("local asset", encoding="utf-8")
    api.mount("/", StaticFiles(directory=portfolio, html=True), name="portfolio")
    api = app_module.create_desktop_app(
        api,
        ui_dir=ui,
        asset_dir=assets,
        database_path=tmp_path / "desktop.sqlite",
    )

    with TestClient(api) as client:
        assert "Desktop client" in client.get("/").text
        assert "color: purple" in client.get("/styles.css").text
        assert client.get("/assets/runtime.dat").text == "local asset"
        assert client.get("/legacy.html").text == "Portfolio fallback"

    root_mounts = [route for route in api.router.routes if getattr(route, "path", None) in {"", "/"}]
    assert len(root_mounts) == 1
    assert api.router.routes[-1] is root_mounts[0]


def test_desktop_shell_does_not_expose_generic_backend_analysis_routes() -> None:
    app_module = _desktop_module("app")
    api = app_module.create_desktop_app(
        ui_dir=CLIENT_ROOT / "ui",
        asset_dir=CLIENT_ROOT / "assets",
        portfolio_dir=CLIENT_ROOT / "desktop" / "release_portfolio",
    )
    with TestClient(api) as client:
        assert client.post("/api/analyze", json={"issue_url": "https://github.com/acme/widget/issues/18"}).status_code in {404, 405}
        assert client.get("/api/health").status_code == 404
        assert client.get("/api/desktop/remote/analyze").status_code in {404, 405}

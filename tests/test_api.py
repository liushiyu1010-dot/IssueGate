from fastapi.testclient import TestClient
import pytest

from issuegate.api import app


client = TestClient(app)


def test_health_endpoint():
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["service"] == "IssueGate"


def test_health_endpoint_reports_embedding_state(monkeypatch):
    monkeypatch.setenv("ISSUEGATE_EMBEDDING", "hash")
    response = client.get("/api/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["embedding_status"] in {"ready", "not_ready", "loading", "failed", "disabled"}


def test_public_responses_include_browser_security_headers_and_https_hsts(monkeypatch):
    import issuegate.api as api

    monkeypatch.setattr(api, "PRODUCTION", True)
    http_response = client.get("/")
    https_response = TestClient(app, base_url="https://testserver").get("/")

    for response in (http_response, https_response):
        assert response.headers["x-content-type-options"] == "nosniff"
        assert response.headers["x-frame-options"] == "SAMEORIGIN"
        assert response.headers["referrer-policy"] == "strict-origin-when-cross-origin"
        assert response.headers["permissions-policy"] == "camera=(), microphone=(), geolocation=()"
    assert "strict-transport-security" not in http_response.headers
    assert https_response.headers["strict-transport-security"] == "max-age=31536000"


def test_production_public_http_requests_redirect_to_https_but_loopback_stays_http(monkeypatch):
    import issuegate.api as api

    monkeypatch.setattr(api, "PRODUCTION", True)
    public = TestClient(app, base_url="http://issuegate.eu.cc", follow_redirects=False).get("/")
    loopback = TestClient(app, base_url="http://127.0.0.1:8000", follow_redirects=False).get("/")

    assert public.status_code == 308
    assert public.headers["location"] == "https://issuegate.eu.cc/"
    assert loopback.status_code == 200


def test_legacy_token_entry_page_is_hidden_in_production(monkeypatch):
    import issuegate.api as api

    monkeypatch.setattr(api, "PRODUCTION", True)

    response = TestClient(app, base_url="https://issuegate.eu.cc").get("/static/index.html")

    assert response.status_code == 404


def test_legacy_token_entry_page_remains_available_in_development(monkeypatch):
    import issuegate.api as api

    monkeypatch.setattr(api, "PRODUCTION", False)

    response = client.get("/static/index.html")

    assert response.status_code == 200
    assert "GitHub 访问令牌" in response.text


async def test_startup_schedules_embedding_warmup_without_waiting(monkeypatch):
    import issuegate.api as api

    calls = []

    class FakeProvider:
        def start_background_warmup(self):
            calls.append("started")
            return None

    monkeypatch.setattr(api, "get_embedding_provider", lambda: FakeProvider())
    await api._startup()
    assert calls == ["started"]

def test_embedding_status_endpoint_is_available(monkeypatch):
    monkeypatch.setenv("ISSUEGATE_EMBEDDING", "hash")
    response = client.get("/api/embedding-status")
    assert response.status_code == 200
    assert response.json()["status"] == "ready"


def test_portfolio_is_served_from_the_backend_root():
    page = client.get("/")

    assert page.status_code == 200
    assert "IssueGate" in page.text
    assert client.get("/styles.css").status_code == 200
    assert client.get("/demo_cases.json").status_code == 200


def test_launcher_identity_route_precedes_the_portfolio_mount(monkeypatch):
    monkeypatch.setenv("ISSUEGATE_DISABLE_DEEPSEEK_SECRET_FILE", "1")
    response = client.get("/api/launcher-info")

    assert response.status_code == 200
    assert response.json() == {
        "service": "IssueGate",
        "interface": "portfolio",
        "version": "1",
        "key_policy": "launcher_explicit_only",
    }
def test_launcher_identity_marks_services_without_launcher_key_policy(monkeypatch):
    monkeypatch.delenv("ISSUEGATE_DISABLE_DEEPSEEK_SECRET_FILE", raising=False)

    response = client.get("/api/launcher-info")

    assert response.json()["key_policy"] == "external"


def test_models_endpoint_returns_safe_fallback_without_api_key(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    monkeypatch.setattr("issuegate.models.deepseek_api_key", lambda: None)

    response = client.get("/api/models")

    assert response.status_code == 200
    payload = response.json()
    assert payload["default_model"] == "deepseek-flash"
    assert payload["source"] == "fallback"
    assert payload["llm_enabled"] is False
    assert [item["id"] for item in payload["models"]] == ["deepseek-flash", "deepseek-v4-pro"]


def test_demo_endpoint_returns_evidence_backed_analysis():
    response = client.post("/api/demo")
    assert response.status_code == 200
    payload = response.json()
    # V3: a similar issue without a verified_duplicate marker is a side
    # candidate (possibly_related), not an automatic duplicate_review.
    assert payload["route"] == "ready_for_coding"
    assert payload["possibly_related"]
    assert payload["needs_human_review"] is True
    assert set(payload["citation_ids"]) <= {item["id"] for item in payload["evidence"]}


def test_analyze_rejects_non_github_issue_url():
    response = client.post("/api/analyze", json={"issue_url": "https://example.com/not-an-issue"})
    assert response.status_code == 422


@pytest.mark.parametrize(
    ("issue_number", "error_name", "expected_status", "expected_message"),
    [
        (8866, "GitHubIssueNotFoundError", 404, "公开 GitHub Issue"),
        (8865, "GitHubPullRequestError", 422, "不是 Issue"),
    ],
)
def test_analyze_reports_invalid_issue_targets_as_user_input_errors(
    monkeypatch, issue_number, error_name, expected_status, expected_message
):
    from types import SimpleNamespace

    import issuegate.api as api
    from issuegate.github import GitHubIssueNotFoundError, GitHubPullRequestError

    exception_type = {
        "GitHubIssueNotFoundError": GitHubIssueNotFoundError,
        "GitHubPullRequestError": GitHubPullRequestError,
    }[error_name]

    async def list_models():
        return SimpleNamespace(models=[SimpleNamespace(id="deepseek-flash")], default_model="deepseek-flash", llm_enabled=True)

    async def fail_analysis(*args, **kwargs):
        raise exception_type(expected_message)

    api._result_cache.clear()
    monkeypatch.setattr(api, "PRODUCTION", True)
    monkeypatch.setattr(api, "configured_model_catalog", lambda: SimpleNamespace(list_models=list_models))
    monkeypatch.setattr(api, "analyze_github_issue", fail_analysis)

    response = client.post(
        "/api/analyze",
        json={"issue_url": f"https://github.com/acme/langgraph/issues/{issue_number}", "model": "deepseek-flash"},
    )

    assert response.status_code == expected_status
    message = response.json().get("error") or response.json().get("detail")
    assert expected_message in message


def test_analyze_rejects_model_outside_server_catalog(monkeypatch):
    from types import SimpleNamespace
    import issuegate.api as api

    async def list_models():
        return SimpleNamespace(
            models=[SimpleNamespace(id="deepseek-flash")],
            default_model="deepseek-flash",
            llm_enabled=True,
        )

    monkeypatch.setattr(api, "configured_model_catalog", lambda: SimpleNamespace(list_models=list_models))

    response = client.post(
        "/api/analyze",
        json={
            "issue_url": "https://github.com/acme/demo/issues/8",
            "model": "attacker-controlled-model",
        },
    )

    assert response.status_code == 422
    assert "模型" in response.json()["detail"]


def test_analyze_returns_error_instead_of_rule_result_when_model_fails(monkeypatch):
    from types import SimpleNamespace
    import issuegate.api as api
    from issuegate.llm import ModelInvocationError

    async def list_models():
        return SimpleNamespace(
            models=[SimpleNamespace(id="deepseek-v4-pro")],
            default_model="deepseek-v4-pro",
            llm_enabled=True,
        )

    async def fail_model(*args, **kwargs):
        raise ModelInvocationError("所选模型 deepseek-v4-pro 调用失败：HTTP 503")

    monkeypatch.setattr(api, "configured_model_catalog", lambda: SimpleNamespace(list_models=list_models))
    monkeypatch.setattr(api, "analyze_github_issue", fail_model)

    response = client.post(
        "/api/analyze",
        json={
            "issue_url": "https://github.com/acme/demo/issues/8",
            "model": "deepseek-v4-pro",
        },
    )

    assert response.status_code == 502
    assert "deepseek-v4-pro" in response.json()["detail"]


def test_analyze_calls_model_for_every_submission_of_same_issue(monkeypatch):
    from types import SimpleNamespace
    import issuegate.api as api
    from issuegate.domain import AnalysisResult, Issue, Route

    api._result_cache.clear()
    calls = []
    issue_url = "https://github.com/acme/billing/issues/8"
    result = AnalysisResult(
        issue=Issue(owner="acme", repo="billing", number=8, title="Billing", url=issue_url),
        category="question", route=Route.NEEDS_INFO, confidence=0.5,
        reply_draft="Please provide more detail.",
    )

    async def fake_catalog():
        return SimpleNamespace(models=[SimpleNamespace(id="deepseek-flash")], default_model="deepseek-flash", llm_enabled=True)

    async def fake_analyze(*args, **kwargs):
        calls.append(1)
        return result

    monkeypatch.setattr(api, "configured_model_catalog", lambda: SimpleNamespace(list_models=fake_catalog))
    monkeypatch.setattr(api, "analyze_github_issue", fake_analyze)
    monkeypatch.setattr(api, "review_store", lambda: SimpleNamespace(save_analysis=lambda value: value))

    origin = {"Origin": "http://127.0.0.1:4173"}
    first = client.post("/api/analyze", json={"issue_url": issue_url, "model": "deepseek-flash"}, headers=origin)
    second = client.post("/api/analyze", json={"issue_url": issue_url, "model": "deepseek-flash"}, headers=origin)

    assert first.status_code == second.status_code == 200
    assert first.headers["x-issuegate-result-cache"] == "miss"
    assert second.headers["x-issuegate-result-cache"] == "miss"
    assert first.headers["access-control-allow-origin"] == origin["Origin"]
    assert "x-issuegate-result-cache" in first.headers["access-control-expose-headers"].lower()
    assert len(calls) == 2


def test_analyze_rejects_when_deepseek_is_not_configured(monkeypatch):
    from types import SimpleNamespace

    import issuegate.api as api
    from issuegate.domain import AnalysisResult, Issue, Route

    api._result_cache.clear()
    calls = []
    issue_url = "https://github.com/acme/demo/issues/8"
    result = AnalysisResult(
        issue=Issue(owner="acme", repo="demo", number=8, title="Issue", url=issue_url),
        category="bug",
        route=Route.NEEDS_INFO,
        confidence=0.5,
        reply_draft="Please provide more detail.",
    )

    async def list_models():
        return SimpleNamespace(
            models=[SimpleNamespace(id="deepseek-flash")],
            default_model="deepseek-flash",
            llm_enabled=False,
        )

    async def fake_analyze(*args, **kwargs):
        calls.append(True)
        return result

    monkeypatch.setattr(api, "configured_model_catalog", lambda: SimpleNamespace(list_models=list_models))
    monkeypatch.setattr(api, "analyze_github_issue", fake_analyze)

    response = client.post("/api/analyze", json={"issue_url": issue_url, "model": "deepseek-flash"})

    assert response.status_code == 503
    assert "DeepSeek" in response.json()["detail"]
    assert calls == []


def test_home_serves_current_portfolio_ui():
    response = client.get("/")
    assert response.status_code == 200
    assert "IssueGate" in response.text
    assert "开发准入" in response.text
    assert 'id="model-select"' in response.text
    assert 'id="backend-status"' in response.text
    assert 'id="live-input"' in response.text
    assert 'id="analysis-results"' in response.text

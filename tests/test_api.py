from fastapi.testclient import TestClient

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


def test_analyze_rejects_model_outside_server_catalog(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)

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
    from issuegate.llm import ModelInvocationError

    async def fail_model(*args, **kwargs):
        raise ModelInvocationError("所选模型 deepseek-v4-pro 调用失败：HTTP 503")

    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.setattr("issuegate.api.analyze_github_issue", fail_model)

    response = client.post(
        "/api/analyze",
        json={
            "issue_url": "https://github.com/acme/demo/issues/8",
            "model": "deepseek-v4-pro",
        },
    )

    assert response.status_code == 502
    assert "deepseek-v4-pro" in response.json()["detail"]


def test_home_serves_current_portfolio_ui():
    response = client.get("/")
    assert response.status_code == 200
    assert "IssueGate" in response.text
    assert "开发准入" in response.text
    assert 'id="model-select"' in response.text
    assert 'id="backend-status"' in response.text
    assert 'id="live-input"' in response.text
    assert 'id="analysis-results"' in response.text

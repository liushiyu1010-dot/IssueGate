from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def test_dockerfile_copies_runtime_assets_and_uses_render_port():
    content = (ROOT / "Dockerfile").read_text(encoding="utf-8")
    assert "COPY portfolio ./portfolio" in content
    assert "requirements.txt" in content
    assert "${PORT:-8000}" in content
    assert "issuegate.api:app" in content


def test_dockerignore_excludes_secrets_and_local_state():
    content = (ROOT / ".dockerignore").read_text(encoding="utf-8")
    for marker in (".env", ".venv", "dist", "issuegate.db", "tests", "IssueGate.exe"):
        assert marker in content
    assert "portfolio/" not in content
    assert "issuegate/" not in content


def test_render_blueprint_uses_docker_and_production_defaults():
    content = (ROOT / "render.yaml").read_text(encoding="utf-8")
    assert "runtime: docker" in content
    assert "healthCheckPath: /api/health" in content
    for marker in (
        "ISSUEGATE_ENV",
        "ISSUEGATE_DATA_DIR",
        "ISSUEGATE_EMBEDDING",
        "ISSUEGATE_DISABLE_DEEPSEEK_SECRET_FILE",
        "ISSUEGATE_RATE_LIMIT_PER_IP",
        "ISSUEGATE_MAX_CONCURRENT_ANALYSES",
    ):
        assert marker in content
    assert "key: DEEPSEEK_API_KEY\n        sync: false" in content
    assert "key: GITHUB_TOKEN\n        sync: false" in content
    assert "mountPath: /var/data" in content


def test_public_frontend_uses_same_origin_and_reads_production_errors():
    config = (ROOT / "portfolio/config.js").read_text(encoding="utf-8")
    app = (ROOT / "portfolio/app.js").read_text(encoding="utf-8")
    assert "window.location.origin" in config
    assert "body.error" in app
    assert "body.detail" in app
    assert "http://127.0.0.1:8000" in config

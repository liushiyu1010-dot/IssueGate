from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def test_dockerfile_builds_the_single_origin_runtime():
    dockerfile = (ROOT / "Dockerfile").read_text(encoding="utf-8")

    assert "COPY pyproject.toml README.md requirements.txt ./" in dockerfile
    assert "COPY issuegate ./issuegate" in dockerfile
    assert "COPY portfolio ./portfolio" in dockerfile
    assert "pip install --no-cache-dir -r requirements.txt" in dockerfile
    assert "${PORT:-8000}" in dockerfile


def test_dockerignore_excludes_local_state_but_keeps_env_template():
    dockerignore = (ROOT / ".dockerignore").read_text(encoding="utf-8")

    for entry in (".git", ".venv", "dist", "runtime", "launcher", "tests", "*.db", ".env", ".env.*"):
        assert entry in dockerignore
    assert "!.env.example" in dockerignore


def test_render_blueprint_uses_docker_health_check_persistent_data_and_secrets():
    render = (ROOT / "render.yaml").read_text(encoding="utf-8")

    assert "runtime: docker" in render
    assert "dockerfilePath: ./Dockerfile" in render
    assert "healthCheckPath: /api/health" in render
    assert "mountPath: /var/data" in render
    assert "DEEPSEEK_API_KEY" in render and "sync: false" in render
    assert "GITHUB_TOKEN" in render and "sync: false" in render
    for key, value in (
        ("ISSUEGATE_ENV", "production"),
        ("ISSUEGATE_DATA_DIR", "/var/data"),
        ("ISSUEGATE_EMBEDDING", "local"),
        ("ISSUEGATE_DISABLE_DEEPSEEK_SECRET_FILE", '"1"'),
        ("ISSUEGATE_RATE_LIMIT_PER_IP", '"3"'),
        ("ISSUEGATE_MAX_CONCURRENT_ANALYSES", '"2"'),
    ):
        assert f"key: {key}" in render
        assert f"value: {value}" in render

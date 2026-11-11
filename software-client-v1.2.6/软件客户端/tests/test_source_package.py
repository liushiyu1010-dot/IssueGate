from __future__ import annotations

import hashlib
import importlib.util
import json
import pytest
import sys
import tempfile
import uuid
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator
import zipfile


CLIENT_ROOT = Path(__file__).resolve().parents[1]


def _load_builder():
    script = CLIENT_ROOT / "package_source.py"
    assert script.is_file(), "source-package builder should be available in the client directory"
    spec = importlib.util.spec_from_file_location("issuegate_source_package", script)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


@contextmanager
def _client_temp_dir() -> Iterator[Path]:
    client_root = CLIENT_ROOT.resolve()
    temp_root = (CLIENT_ROOT / ".tmp-tests").resolve()
    assert temp_root.is_relative_to(client_root)
    temp_root.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="source-package-test-", dir=temp_root) as name:
        path = Path(name).resolve()
        assert path.is_relative_to(client_root)
        try:
            yield path
        finally:
            assert path.is_relative_to(client_root)


def test_source_package_preserves_build_layout_and_only_runtime_payloads() -> None:
    builder = _load_builder()
    with _client_temp_dir() as temp_dir:
        archive_path = temp_dir / "IssueGate-Desktop-Source.zip"

        metadata = builder.build_source_package(archive_path)

        with zipfile.ZipFile(archive_path) as archive:
            assert archive.testzip() is None
            names = set(archive.namelist())
            assert {
                "pyproject.toml",
                "requirements.txt",
                "软件客户端/requirements-dev.txt",
                "软件客户端/requirements-lock.txt",
                ".gitignore",
                ".env.example",
                "portfolio/index.html",
                "issuegate/api.py",
                "issuegate/runtime.py",
                "issuegate/resources/__init__.py",
                "issuegate/resources/demo_repository.json",
                "issuegate/web/index.html",
                "launcher/key_store.py",
                "软件客户端/README.md",
                "软件客户端/package_source.py",
                "软件客户端/build.py",
                "软件客户端/IssueGate Desktop.spec",
                "软件客户端/requirements-desktop.txt",
                "软件客户端/desktop/entry.py",
                "软件客户端/desktop/issuegate.ico",
                "软件客户端/ui/index.html",
                "软件客户端/assets/asset-manifest.json",
                "软件客户端/tests/test_release.py",
            } <= names

            assert names & {
                "issuegate/resources/eval_cases.jsonl",
                "issuegate/resources/eval_real_world.jsonl",
                "issuegate/evaluation.py",
                "issuegate/real_evaluation.py",
                "issuegate/cli.py",
                "portfolio/index.html",
            } == {"portfolio/index.html"}
            assert not any(
                path.startswith(("portfolio/", "软件客户端/模板图/", "软件客户端/generated/", "软件客户端/screenshots/", "软件客户端/updated-release/"))
                and path != "portfolio/index.html"
                for path in names
            )
            assert not any(
                path.endswith((".db", ".sqlite", ".sqlite3", ".log", ".pyc"))
                or path.rsplit("/", 1)[-1] == ".env"
                or (
                    path.rsplit("/", 1)[-1].startswith(".env.")
                    and path.rsplit("/", 1)[-1] != ".env.example"
                )
                for path in names
            )

            manifest = json.loads(archive.read("软件客户端/assets/asset-manifest.json"))
            asset_names = {
                "软件客户端/assets/asset-manifest.json",
                *(
                    "软件客户端/assets/" + record["webp"]
                    for record in [*manifest["assets"], *manifest["alternates"]]
                ),
                *(
                    "软件客户端/assets/" + record["path"]
                    for record in manifest.get("client_png", [])
                ),
            }
            packaged_assets = {
                name for name in names if name.startswith("软件客户端/assets/")
            }
            assert packaged_assets == asset_names

            readme = archive.read("软件客户端/README.md").decode("utf-8")
            assert "requirements-desktop.txt" in readme
            assert "requirements-lock.txt" in readme
            assert "IssueGate-BGE-M3-ONNX-INT8-v1.2.0.zip" in readme
            assert "semantic-release/model-cache" in readme
            assert 'pip install -r "软件客户端\\requirements-lock.txt"' in readme
            assert "build.py" in readme
            assert ".env.example" in readme
            env_example = archive.read(".env.example").decode("utf-8")
            assert builder.validate_env_example(env_example) is None

        assert metadata["archive"] == archive_path.name
        assert metadata["size_bytes"] == archive_path.stat().st_size
        assert metadata["sha256"] == hashlib.sha256(archive_path.read_bytes()).hexdigest()
        sidecar_path = archive_path.with_suffix(".json")
        assert json.loads(sidecar_path.read_text(encoding="utf-8")) == metadata


def test_source_package_rebuild_is_byte_for_byte_repeatable() -> None:
    builder = _load_builder()
    with _client_temp_dir() as temp_dir:
        first = temp_dir / "first.zip"
        second = temp_dir / "second.zip"

        builder.build_source_package(first)
        builder.build_source_package(second)

        assert first.read_bytes() == second.read_bytes()


def test_source_package_contains_the_staged_semantic_runtime() -> None:
    builder = _load_builder()
    staged_provider = CLIENT_ROOT / "semantic-release" / "source" / "issuegate" / "embedding_onnx.py"
    assert staged_provider.is_file()

    with _client_temp_dir() as temp_dir:
        archive_path = temp_dir / "semantic-source.zip"
        builder.build_source_package(archive_path)
        with zipfile.ZipFile(archive_path) as archive:
            assert archive.read("issuegate/embedding.py") == (
                CLIENT_ROOT / "semantic-release" / "source" / "issuegate" / "embedding.py"
            ).read_bytes()
            assert archive.read("issuegate/embedding_onnx.py") == staged_provider.read_bytes()


def test_source_package_contains_the_buildable_staged_runtime_tree() -> None:
    builder = _load_builder()
    required_members = {
        "软件客户端/semantic-release/source/issuegate/api.py",
        "软件客户端/semantic-release/source/issuegate/embedding_onnx.py",
        "软件客户端/semantic-release/source/issuegate/resources/demo_repository.json",
        "软件客户端/semantic-release/source/issuegate/web/index.html",
        "软件客户端/semantic-release/source/portfolio/index.html",
        "launcher/key_store.py",
    }

    with _client_temp_dir() as temp_dir:
        archive_path = temp_dir / "buildable-client-source.zip"
        builder.build_source_package(archive_path)
        with zipfile.ZipFile(archive_path) as archive:
            assert required_members <= set(archive.namelist())


def test_source_package_rejects_paths_outside_the_client_directory() -> None:
    builder = _load_builder()
    outside_path = CLIENT_ROOT.parent / f".source-package-{uuid.uuid4().hex}.zip"

    try:
        builder.build_source_package(outside_path)
    except ValueError as error:
        assert "client directory" in str(error).lower()
    else:
        raise AssertionError("builder accepted an output path outside the client directory")

    assert not outside_path.exists()


def test_source_package_rejects_metadata_sidecar_collision(monkeypatch: pytest.MonkeyPatch) -> None:
    builder = _load_builder()
    with _client_temp_dir() as temp_dir:
        source_path = temp_dir / "asset-manifest.json"
        source_path.write_text("{}\n", encoding="utf-8")
        archive_path = temp_dir / "asset-manifest.zip"
        monkeypatch.setattr(
            builder,
            "collect_source_files",
            lambda: {"selected/source.json": source_path},
        )

        with pytest.raises(ValueError, match="metadata sidecar would overwrite"):
            builder.build_source_package(archive_path)

        assert not archive_path.exists()
        assert source_path.read_text(encoding="utf-8") == "{}\n"


def test_env_example_validation_rejects_secret_values_without_echoing_them() -> None:
    builder = _load_builder()
    secret = "test-secret-that-must-not-be-printed"

    try:
        builder.validate_env_example(f"DEEPSEEK_API_KEY={secret}\n")
    except ValueError as error:
        assert secret not in str(error)
    else:
        raise AssertionError("builder accepted a non-empty API key in .env.example")

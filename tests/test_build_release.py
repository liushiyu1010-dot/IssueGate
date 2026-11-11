import json
from pathlib import Path
import zipfile

import pytest

import scripts.build_release as build_module
from scripts.build_release import BuildError, build_release


def _make_source_tree(root: Path) -> None:
    required = {
        "启动 IssueGate.cmd": "@echo off\r\n",
        "pyproject.toml": "[project]\nname='issuegate'\n",
        "requirements.txt": "fastapi\n",
        "README.md": "IssueGate\n",
        ".env.example": "DEEPSEEK_API_KEY=\n",
        "launcher/__init__.py": "",
        "launcher/app.py": "print('launcher')\n",
        "launcher/service_manager.py": "",
        "launcher/key_store.py": "",
        "issuegate/__init__.py": "",
        "issuegate/api.py": "",
        "issuegate/resources/demo_repository.json": "{}\n",
        "issuegate/web/index.html": "<html></html>\n",
        "portfolio/index.html": "<html></html>\n",
        "portfolio/app.js": "",
        "portfolio/config.js": "",
        "portfolio/presentation.js": "",
        "portfolio/motion.js": "",
        "portfolio/styles.css": "",
        "portfolio/demo_cases.json": "[]\n",
    }
    for relative, content in required.items():
        path = root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8", newline="")


def _make_fake_venv(root: Path) -> None:
    """Create a tiny venv/base-runtime fixture without touching the host Python."""
    base = root.parent / "base-python"
    for relative in ("python.exe", "pythonw.exe", "python312.dll", "vcruntime140.dll", "Lib/encodings/__init__.py"):
        path = base / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"runtime")
    site_packages = root / ".venv" / "Lib" / "site-packages"
    (site_packages / "demo_dependency").mkdir(parents=True)
    (site_packages / "demo_dependency" / "__init__.py").write_text("VALUE = 1\n", encoding="utf-8")
    (site_packages / "demo_dependency" / "tests").mkdir()
    (site_packages / "demo_dependency" / "tests" / "test_demo.py").write_text("assert True\n", encoding="utf-8")
    (site_packages / "__editable__.demo.pth").write_text(str(root) + "\n", encoding="utf-8")
    metadata = site_packages / "demo_dependency-1.0.dist-info"
    metadata.mkdir()
    (metadata / "direct_url.json").write_text('{"url": "file:///author/checkout"}\n', encoding="utf-8")
    cfg = root / ".venv" / "pyvenv.cfg"
    cfg.parent.mkdir(parents=True, exist_ok=True)
    cfg.write_text(f"home = {base}\nversion = 3.12.0\ninclude-system-site-packages = false\n", encoding="utf-8")


@pytest.fixture
def fake_launcher_builder(monkeypatch):
    def build_fake_launcher(*, output, **_kwargs):
        output.mkdir(parents=True, exist_ok=True)
        (output / "IssueGate.exe").write_bytes(b"MZ fake executable")

    monkeypatch.setattr(build_module, "_build_launcher_exe", build_fake_launcher)


def test_build_release_copies_runtime_and_writes_auditable_manifest(tmp_path, fake_launcher_builder):
    source = tmp_path / "source"
    output = tmp_path / "dist" / "IssueGate"
    _make_source_tree(source)
    _make_fake_venv(source)

    report = build_release(source, output)

    assert report.release_dir == output
    assert (output / "启动 IssueGate.cmd").is_file()
    assert (output / "launcher/app.py").is_file()
    assert (output / "issuegate/api.py").is_file()
    assert (output / "portfolio/index.html").is_file()
    assert (output / "IssueGate.exe").read_bytes().startswith(b"MZ")
    assert (output / "runtime/python/python.exe").is_file()
    assert (output / "runtime/python/Lib/site-packages/demo_dependency/__init__.py").is_file()
    runtime_cfg = (output / "runtime/python/pyvenv.cfg").read_text(encoding="utf-8")
    assert "home = ." in runtime_cfg
    assert str(source) not in runtime_cfg
    assert not (output / "runtime/python/Lib/site-packages/__editable__.demo.pth").exists()
    assert not (output / "runtime/python/Lib/site-packages/demo_dependency-1.0.dist-info/direct_url.json").exists()
    assert not (output / "runtime/python/Lib/site-packages/demo_dependency/tests/test_demo.py").exists()

    manifest = json.loads((output / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["format"] == 1
    assert manifest["file_count"] == len(manifest["files"])
    assert any(item["path"] == "launcher/app.py" for item in manifest["files"])
    assert all(len(item["sha256"]) == 64 for item in manifest["files"])


def test_build_release_excludes_local_state_and_sensitive_files(tmp_path, fake_launcher_builder):
    source = tmp_path / "source"
    output = tmp_path / "release"
    _make_source_tree(source)
    _make_fake_venv(source)
    excluded = {
        ".git/config": "git\n",
        ".venv/Scripts/python.exe": "binary\n",
        ".pytest_cache/v/cache": "cache\n",
        "__pycache__/app.pyc": "bytecode\n",
        "issuegate.db": "private analysis\n",
        "run.log": "private log\n",
        ".env": "DEEPSEEK_API_KEY=real-secret\n",
        "secrets.env": "GITHUB_TOKEN=real-secret\n",
        "artifacts/result.json": "research\n",
        "tests/test_api.py": "tests\n",
    }
    for relative, content in excluded.items():
        path = source / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")

    build_release(source, output)

    files = {path.relative_to(output).as_posix() for path in output.rglob("*") if path.is_file()}
    assert "issuegate.db" not in files
    assert ".env" not in files
    assert "secrets.env" not in files
    assert "tests/test_api.py" not in files
    assert "issuegate/resources/eval_real_world.jsonl" not in files
    assert all(not path.startswith((".git/", ".venv/", ".pytest_cache/", "__pycache__/", "artifacts/")) for path in files)
    assert all(not path.endswith((".log", ".pyc")) for path in files)
    assert "IssueGate.exe" in files
    assert all(not path.startswith(".venv/") for path in files)


def test_build_release_creates_zip_without_output_or_excluded_files(tmp_path, fake_launcher_builder):
    source = tmp_path / "source"
    output = tmp_path / "dist" / "IssueGate"
    archive = tmp_path / "dist" / "IssueGate.zip"
    _make_source_tree(source)
    _make_fake_venv(source)
    (source / ".env").write_text("DEEPSEEK_API_KEY=secret\n", encoding="utf-8")

    report = build_release(source, output, archive)

    assert report.archive == archive
    with zipfile.ZipFile(archive) as bundle:
        names = set(bundle.namelist())
    assert "IssueGate/launcher/app.py" in names
    assert "IssueGate/manifest.json" in names
    assert "IssueGate/IssueGate.exe" in names
    assert "IssueGate/runtime/python/python.exe" in names
    assert all(not name.endswith("/.env") for name in names)
    assert all(not name.startswith("IssueGate/.git/") for name in names)


def test_build_release_rejects_missing_required_runtime_files(tmp_path, fake_launcher_builder):
    source = tmp_path / "source"
    _make_source_tree(source)
    _make_fake_venv(source)
    (source / "portfolio/index.html").unlink()

    with pytest.raises(BuildError, match="portfolio/index.html"):
        build_release(source, tmp_path / "release")


def test_build_release_rejects_missing_venv_runtime(tmp_path, fake_launcher_builder):
    source = tmp_path / "source"
    _make_source_tree(source)

    with pytest.raises(BuildError, match=r"\.venv|运行时"):
        build_release(source, tmp_path / "release")


def test_build_release_rejects_archive_inside_output(tmp_path, fake_launcher_builder):
    source = tmp_path / "source"
    _make_source_tree(source)
    _make_fake_venv(source)

    with pytest.raises(BuildError, match="ZIP"):
        build_release(source, tmp_path / "release", tmp_path / "release" / "nested.zip")


def test_pyinstaller_unavailable_is_a_build_error(tmp_path, monkeypatch):
    source = tmp_path / "source"
    _make_source_tree(source)
    _make_fake_venv(source)
    monkeypatch.setattr(build_module, "_pyinstaller_command", lambda _root: None)

    with pytest.raises(BuildError, match="PyInstaller"):
        build_release(source, tmp_path / "release")

from __future__ import annotations

import importlib.util
import hashlib
import json
import runpy
import shutil
import sys
import zipfile
from pathlib import Path
from types import SimpleNamespace

import pytest


CLIENT_ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("issuegate_build", CLIENT_ROOT / "build.py")
assert SPEC is not None and SPEC.loader is not None
build = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = build
SPEC.loader.exec_module(build)


TEST_MODEL_PAYLOADS = {
    "onnx/model_quantized.onnx": b"release-model-fixture",
    "tokenizer.json": b"release-tokenizer-fixture",
}
TEST_MODEL_FILES = {
    name: {"size": len(data), "sha256": hashlib.sha256(data).hexdigest()}
    for name, data in TEST_MODEL_PAYLOADS.items()
}


@pytest.fixture(autouse=True)
def _stub_bundled_model_manifest(monkeypatch):
    # Keep release audit tests small while exercising the same paths and
    # digest checks as the production BGE-M3 manifest.
    monkeypatch.setattr(build, "BUNDLED_MODEL_FILES", TEST_MODEL_FILES, raising=False)


def _minimal_pe(machine: int = 0x8664) -> bytes:
    image = bytearray(128)
    image[:2] = b"MZ"
    image[0x3C:0x40] = (64).to_bytes(4, "little")
    image[64:68] = b"PE\0\0"
    image[68:70] = machine.to_bytes(2, "little")
    return bytes(image)


def _stage_valid_distribution(root: Path) -> Path:
    release = root / "IssueGate Desktop"
    internal = release / "_internal"
    release.mkdir(parents=True)
    embedded_runtime = root / "embedded-runtime"
    embedded_runtime.mkdir()
    executable = _stage_single_file_archive(embedded_runtime)
    (release / "IssueGate Desktop.exe").write_bytes(executable.read_bytes())
    (release / "启动 IssueGate 桌面版.cmd").write_text(
        '@echo off\n"%~dp0IssueGate Desktop.exe"\n', encoding="utf-8"
    )
    (release / "README.txt").write_text("Windows 10/11 与 WebView2 Runtime", encoding="utf-8")
    (release / "release-manifest.json").write_text(
        json.dumps({
            "app": build.APP_NAME, "version": build.APP_VERSION, "bundled_api_key": False,
            "retrieval": build.RETRIEVAL_MODE,
            "model_weights_bundled": True, "model_download_required_on_first_run": False,
        }),
        encoding="utf-8",
    )
    internal.mkdir(parents=True, exist_ok=True)
    (internal / "python312.dll").write_bytes(b"python-runtime")
    for directory in ("ui", "assets", "desktop", "issuegate/web", "portfolio", "webview/lib/runtimes/win-x64/native"):
        (internal / directory).mkdir(parents=True, exist_ok=True)
    shutil.copytree(CLIENT_ROOT / "ui", internal / "ui", dirs_exist_ok=True)
    (internal / "issuegate/web/index.html").write_text("<!doctype html>", encoding="utf-8")
    (internal / "portfolio/index.html").write_text("<!doctype html>", encoding="utf-8")
    for relative in (
        "webview/lib/Microsoft.Web.WebView2.Core.dll",
        "webview/lib/Microsoft.Web.WebView2.WinForms.dll",
        "webview/lib/runtimes/win-x64/native/WebView2Loader.dll",
        "onnxruntime/capi/onnxruntime_pybind11_state.pyd",
        "onnxruntime/capi/onnxruntime_providers_shared.dll",
        "onnxruntime/capi/onnxruntime.dll",
        "tokenizers/tokenizers.pyd",
    ):
        (internal / relative).parent.mkdir(parents=True, exist_ok=True)
        (internal / relative).write_bytes(b"webview-runtime")

    model_root = internal / "model-cache"
    for relative, payload in TEST_MODEL_PAYLOADS.items():
        target = model_root / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(payload)

    source_assets = CLIENT_ROOT / "assets"
    shutil.copy2(source_assets / "asset-manifest.json", internal / "assets/asset-manifest.json")
    shutil.copy2(CLIENT_ROOT / "desktop" / "issuegate.ico", internal / "desktop" / "issuegate.ico")
    ssl_runtime_data = build._ssl_companion_runtime_data()
    if ssl_runtime_data is not None:
        shutil.copy2(ssl_runtime_data, internal / ssl_runtime_data.name)
    manifest = json.loads((source_assets / "asset-manifest.json").read_text(encoding="utf-8"))
    for record in [*manifest["assets"], *manifest["alternates"]]:
        relative = Path(*Path(record["webp"]).parts)
        target = internal / "assets" / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source_assets / relative, target)
    for record in manifest.get("client_png", []):
        relative = Path(*Path(record["path"]).parts)
        target = internal / "assets" / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source_assets / relative, target)
    return release


def _stage_single_file_archive(
    root: Path,
    extra_files: tuple[str, ...] = (),
    *,
    remote_only: bool = False,
    omitted_modules: tuple[str, ...] = (),
    extra_modules: tuple[str, ...] = (),
    omitted_model_files: tuple[str, ...] = (),
    model_overrides: dict[str, bytes] | None = None,
    omitted_runtime_files: tuple[str, ...] = (),
) -> Path:
    from PyInstaller.archive.writers import CArchiveWriter, ZlibArchiveWriter

    payload = root / "payload.bin"
    payload.write_bytes(b"packaged runtime")
    module_names = ["desktop.local_api", "webview.platforms.edgechromium"]
    if not remote_only:
        module_names += ["issuegate.embedding_onnx", "onnxruntime", "tokenizers"]
    modules = tuple(name for name in module_names if name not in omitted_modules) + extra_modules
    pyz = root / "PYZ.pyz"
    ZlibArchiveWriter(
        str(pyz), [(name, "module.py", "PYMODULE") for name in modules],
        {name: compile("pass", "module.py", "exec") for name in modules},
    )
    packaged_files = [
        "entry", "runtime_hook", "python312.dll",
        "ui/index.html", "ui/styles.css", "ui/brand-assets.css", "ui/app.js",
        "desktop/issuegate.ico", "issuegate/web/index.html", "portfolio/index.html",
        "webview/lib/Microsoft.Web.WebView2.Core.dll",
        "webview/lib/Microsoft.Web.WebView2.WinForms.dll",
        "webview/lib/runtimes/win-x64/native/WebView2Loader.dll",
        *extra_files,
    ]
    ssl_runtime_data = build._ssl_companion_runtime_data()
    if ssl_runtime_data is not None and ssl_runtime_data.name not in omitted_runtime_files:
        packaged_files.append(ssl_runtime_data.name)
    if not remote_only:
        packaged_files += [
            "onnxruntime/capi/onnxruntime_pybind11_state.pyd",
            "onnxruntime/capi/onnxruntime_providers_shared.dll",
            "onnxruntime/capi/onnxruntime.dll",
            "tokenizers/tokenizers.pyd",
        ]
    files = dict.fromkeys(packaged_files, payload)
    model_sources = root / "model-sources"
    if not remote_only:
        for relative, expected_payload in TEST_MODEL_PAYLOADS.items():
            if relative in omitted_model_files:
                continue
            source = model_sources / relative
            source.parent.mkdir(parents=True, exist_ok=True)
            source.write_bytes((model_overrides or {}).get(relative, expected_payload))
            files[f"model-cache/{relative}"] = source
    manifest_path = CLIENT_ROOT / "assets" / "asset-manifest.json"
    files["assets/asset-manifest.json"] = manifest_path
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    paths = [record["webp"] for record in [*manifest["assets"], *manifest["alternates"]]]
    paths += [record["path"] for record in manifest.get("client_png", [])]
    for relative in paths:
        files[f"assets/{relative}"] = CLIENT_ROOT / "assets" / relative
    archive = root / "payload.pkg"
    CArchiveWriter(
        str(archive),
        [(name, str(source), True, "x") for name, source in files.items()]
        + [("PYZ.pyz", str(pyz), False, "z")],
        "python312.dll",
    )
    executable = root / "single-file.exe"
    executable.write_bytes(_minimal_pe() + archive.read_bytes())
    return executable


def _stub_single_file_build(root: Path, monkeypatch, after_build=None) -> Path:
    output = root / "IssueGate-Desktop-v1.0.0-windows-x64.exe"
    monkeypatch.setattr(build, "CLIENT_ROOT", root)
    monkeypatch.setattr(build, "BUILD_ROOT", root / ".build")
    monkeypatch.setattr(build, "audit_single_file", lambda executable: [])

    def run(command, **kwargs):
        dist = Path(command[command.index("--distpath") + 1])
        dist.mkdir(parents=True)
        (dist / f"{build.APP_NAME}.exe").write_bytes(b"new executable")
        if after_build is not None:
            after_build()

    monkeypatch.setattr(build.subprocess, "run", run)
    return output


def test_desktop_requirements_include_system_tray_runtime_dependencies() -> None:
    requirements = (CLIENT_ROOT / "requirements-desktop.txt").read_text(encoding="utf-8")
    packages = {
        line.partition("#")[0].partition(">")[0].partition("<")[0].strip().casefold()
        for line in requirements.splitlines()
        if line.strip() and not line.lstrip().startswith("#")
    }

    assert {"pystray", "pillow", "onnxruntime", "tokenizers"} <= packages


def test_client_lock_contains_the_desktop_onnx_runtime() -> None:
    requirements = (CLIENT_ROOT / "requirements-desktop.txt").read_text(encoding="utf-8")
    locked = (CLIENT_ROOT / "requirements-lock.txt").read_text(encoding="utf-8").casefold()

    assert "onnxruntime" in requirements.casefold()
    assert "onnxruntime==" in locked
    assert "tokenizers==" in locked


def test_release_audit_accepts_a_complete_portable_distribution(tmp_path: Path) -> None:
    release = _stage_valid_distribution(tmp_path)

    problems = build.audit_distribution(release, client_root=CLIENT_ROOT)

    assert problems == []


def test_portable_release_audit_rejects_missing_ssl_runtime_data_file(tmp_path: Path) -> None:
    ssl_runtime_data = build._ssl_companion_runtime_data()
    if ssl_runtime_data is None:
        pytest.skip("Python runtime does not require the additional SSL data file")
    release = _stage_valid_distribution(tmp_path)
    (release / "_internal" / ssl_runtime_data.name).unlink()

    problems = build.audit_distribution(release, client_root=CLIENT_ROOT)

    assert any(ssl_runtime_data.name in issue for issue in problems)


@pytest.mark.parametrize("module", ["issuegate.api", "issuegate.secrets", "launcher.key_store"])
def test_release_audit_rejects_server_credential_modules_in_desktop_executable(tmp_path: Path, module: str) -> None:
    release = _stage_valid_distribution(tmp_path)
    runtime_root = tmp_path / f"runtime-{module.replace('.', '-')}"
    runtime_root.mkdir()
    executable = _stage_single_file_archive(runtime_root, extra_modules=(module,))
    (release / "IssueGate Desktop.exe").write_bytes(executable.read_bytes())

    problems = build.audit_distribution(release, client_root=CLIENT_ROOT)

    assert any(module in issue for issue in problems)


@pytest.mark.parametrize("missing", [
    "model-cache/onnx/model_quantized.onnx",
    "model-cache/tokenizer.json",
])
def test_release_audit_rejects_missing_bundled_model(tmp_path: Path, missing: str) -> None:
    release = _stage_valid_distribution(tmp_path)
    (release / "_internal" / missing).unlink()

    problems = build.audit_distribution(release, client_root=CLIENT_ROOT)

    assert any("模型" in issue or "model-cache" in issue for issue in problems)


def test_release_audit_rejects_tampered_bundled_model(tmp_path: Path) -> None:
    release = _stage_valid_distribution(tmp_path)
    (release / "_internal" / "model-cache" / "tokenizer.json").write_bytes(b"tampered")

    problems = build.audit_distribution(release, client_root=CLIENT_ROOT)

    assert any("tokenizer.json" in issue or "model-cache" in issue or "模型" in issue for issue in problems)


def test_release_audit_rejects_user_data_secrets_and_heavy_model_payloads(tmp_path: Path) -> None:
    release = _stage_valid_distribution(tmp_path)
    internal = release / "_internal"
    (internal / ".env").write_text("DEEPSEEK_API_KEY=secret", encoding="utf-8")
    (internal / "issuegate.db").write_bytes(b"user data")
    (internal / "api-key.bin").write_bytes(b"secret")
    (internal / "torch/lib/weights.bin").parent.mkdir(parents=True, exist_ok=True)
    (internal / "torch/lib/weights.bin").write_bytes(b"large model")

    problems = build.audit_distribution(release, client_root=CLIENT_ROOT)

    assert any(".env" in issue for issue in problems)
    assert any("issuegate.db" in issue for issue in problems)
    assert any("api-key.bin" in issue for issue in problems)
    assert any("torch" in issue for issue in problems)


def test_release_audit_rejects_non_x64_executable(tmp_path: Path) -> None:
    release = _stage_valid_distribution(tmp_path)
    (release / "IssueGate Desktop.exe").write_bytes(_minimal_pe(machine=0x14C))

    problems = build.audit_distribution(release, client_root=CLIENT_ROOT)

    assert any("不是 x64" in issue for issue in problems)


def test_release_audit_rejects_temporary_visual_test_harness(tmp_path: Path) -> None:
    release = _stage_valid_distribution(tmp_path)
    (release / "_internal" / "ui" / "__qa_visual_harness.html").write_text(
        "<!doctype html><title>temporary QA</title>", encoding="utf-8"
    )

    problems = build.audit_distribution(release, client_root=CLIENT_ROOT)

    assert any("临时视觉测试页面" in issue for issue in problems)


def test_release_archive_contains_the_folder_and_launchable_exe(tmp_path: Path) -> None:
    release = _stage_valid_distribution(tmp_path)
    archive = tmp_path / "IssueGate Desktop.zip"

    build.create_release_archive(release, archive)

    with zipfile.ZipFile(archive) as bundle:
        entries = set(bundle.namelist())
    assert "IssueGate Desktop/IssueGate Desktop.exe" in entries
    assert "IssueGate Desktop/README.txt" in entries
    assert "IssueGate Desktop/_internal/ui/index.html" in entries
    assert build.audit_release_archive(archive, release) == []


def test_release_archive_audit_rejects_traversal_and_missing_runtime_files(tmp_path: Path) -> None:
    release = _stage_valid_distribution(tmp_path)
    archive = tmp_path / "incomplete.zip"
    with zipfile.ZipFile(archive, "w") as bundle:
        bundle.writestr("../outside.txt", "unsafe")
        bundle.writestr("IssueGate Desktop/IssueGate Desktop.exe", _minimal_pe())

    problems = build.audit_release_archive(archive, release)

    assert any("越界路径" in issue for issue in problems)
    assert any("缺少发行文件" in issue for issue in problems)


def test_packaged_runtime_defaults_to_onnx_bge(monkeypatch) -> None:
    monkeypatch.delenv("ISSUEGATE_EMBEDDING", raising=False)

    runpy.run_path(str(CLIENT_ROOT / "desktop" / "runtime_hook.py"))

    assert __import__("os").environ["ISSUEGATE_EMBEDDING"] == "onnx"


def test_packaged_runtime_without_bundled_model_forces_remote_only_embedding(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setattr(sys, "_MEIPASS", str(tmp_path), raising=False)
    monkeypatch.setenv("ISSUEGATE_EMBEDDING", "onnx")
    monkeypatch.setenv("ISSUEGATE_BGE_MODEL_DIR", str(tmp_path / "missing-model"))

    runpy.run_path(str(CLIENT_ROOT / "desktop" / "runtime_hook.py"))

    assert __import__("os").environ["ISSUEGATE_EMBEDDING"] == "none"
    assert "ISSUEGATE_BGE_MODEL_DIR" not in __import__("os").environ


@pytest.mark.parametrize("mode", ["none", "off", "local", "hash", "onnx"])
def test_packaged_runtime_preserves_user_embedding_configuration(monkeypatch, mode: str) -> None:
    monkeypatch.setenv("ISSUEGATE_EMBEDDING", mode)

    runpy.run_path(str(CLIENT_ROOT / "desktop" / "runtime_hook.py"))

    assert __import__("os").environ["ISSUEGATE_EMBEDDING"] == mode


def test_desktop_spec_uses_requested_source_tree_and_bundles_onnx_engine(tmp_path: Path, monkeypatch) -> None:
    import PyInstaller.utils.hooks as hooks

    source = tmp_path / "semantic-source"
    monkeypatch.setenv("ISSUEGATE_SOURCE_ROOT", str(source))
    for helper in ("collect_data_files", "collect_dynamic_libs", "collect_submodules", "copy_metadata"):
        monkeypatch.setattr(hooks, helper, lambda *args, **kwargs: [])
    captured = {}

    def analysis(*args, **kwargs):
        captured.update(kwargs)
        return SimpleNamespace(pure=[], scripts=[], binaries=[], datas=[])

    runpy.run_path(str(CLIENT_ROOT / "IssueGate Desktop.spec"), init_globals={
        "SPECPATH": str(CLIENT_ROOT), "Analysis": analysis,
        "PYZ": lambda *args, **kwargs: None, "EXE": lambda *args, **kwargs: None,
        "COLLECT": lambda *args, **kwargs: None,
    })

    assert str(source.resolve()) in captured["pathex"]
    assert (str(source / "issuegate" / "web"), "issuegate/web") in captured["datas"]
    assert (
        str(CLIENT_ROOT / "semantic-release" / "model-cache"),
        "model-cache",
    ) in captured["datas"]
    assert {"issuegate.embedding_onnx", "onnxruntime", "tokenizers"} <= set(captured["hiddenimports"])
    assert not {"onnxruntime", "tokenizers"} & set(captured["excludes"])
    assert {"torch", "sentence_transformers", "transformers"} <= set(captured["excludes"])


def test_desktop_spec_defaults_to_staged_semantic_source(monkeypatch) -> None:
    import PyInstaller.utils.hooks as hooks

    staged = CLIENT_ROOT / "semantic-release" / "source"
    monkeypatch.delenv("ISSUEGATE_SOURCE_ROOT", raising=False)
    for helper in ("collect_data_files", "collect_dynamic_libs", "collect_submodules", "copy_metadata"):
        monkeypatch.setattr(hooks, helper, lambda *args, **kwargs: [])
    captured = {}

    def analysis(*args, **kwargs):
        captured.update(kwargs)
        return SimpleNamespace(pure=[], scripts=[], binaries=[], datas=[])

    runpy.run_path(str(CLIENT_ROOT / "IssueGate Desktop.spec"), init_globals={
        "SPECPATH": str(CLIENT_ROOT), "Analysis": analysis,
        "PYZ": lambda *args, **kwargs: None, "EXE": lambda *args, **kwargs: None,
        "COLLECT": lambda *args, **kwargs: None,
    })

    assert str(staged.resolve()) in captured["pathex"]
    assert (str(staged / "issuegate" / "web"), "issuegate/web") in captured["datas"]
    assert (
        str(CLIENT_ROOT / "semantic-release" / "model-cache"),
        "model-cache",
    ) in captured["datas"]


def test_single_file_spec_omits_local_bge_model_and_runtime(monkeypatch) -> None:
    import PyInstaller.utils.hooks as hooks

    monkeypatch.setenv("ISSUEGATE_BUILD_SINGLE_FILE", "1")
    for helper in ("collect_data_files", "collect_dynamic_libs", "collect_submodules", "copy_metadata"):
        monkeypatch.setattr(hooks, helper, lambda *args, **kwargs: [])
    captured = {}

    def analysis(*args, **kwargs):
        captured.update(kwargs)
        return SimpleNamespace(pure=[], scripts=[], binaries=[], datas=[])

    runpy.run_path(str(CLIENT_ROOT / "IssueGate Desktop.spec"), init_globals={
        "SPECPATH": str(CLIENT_ROOT), "Analysis": analysis,
        "PYZ": lambda *args, **kwargs: None, "EXE": lambda *args, **kwargs: None,
        "COLLECT": lambda *args, **kwargs: None,
    })

    assert (str(CLIENT_ROOT / "semantic-release" / "model-cache"), "model-cache") not in captured["datas"]
    assert not {"issuegate.embedding_onnx", "onnxruntime", "tokenizers"} & set(captured["hiddenimports"])
    assert {"issuegate.embedding_onnx", "onnxruntime", "tokenizers"} <= set(captured["excludes"])
    assert not any("onnxruntime" in str(binary).casefold() for binary in captured["binaries"])


def test_single_file_spec_bundles_the_ssl_runtime_data_file(monkeypatch) -> None:
    import PyInstaller.utils.hooks as hooks

    ssl_runtime_data = build._ssl_companion_runtime_data()
    if ssl_runtime_data is None:
        pytest.skip("Python runtime does not require the additional SSL data file")

    monkeypatch.setenv("ISSUEGATE_BUILD_SINGLE_FILE", "1")
    for helper in ("collect_data_files", "collect_dynamic_libs", "collect_submodules", "copy_metadata"):
        monkeypatch.setattr(hooks, helper, lambda *args, **kwargs: [])
    captured = {}

    def analysis(*args, **kwargs):
        captured.update(kwargs)
        return SimpleNamespace(pure=[], scripts=[], binaries=[], datas=[])

    runpy.run_path(str(CLIENT_ROOT / "IssueGate Desktop.spec"), init_globals={
        "SPECPATH": str(CLIENT_ROOT), "Analysis": analysis,
        "PYZ": lambda *args, **kwargs: None, "EXE": lambda *args, **kwargs: None,
        "COLLECT": lambda *args, **kwargs: None,
    })

    assert (str(ssl_runtime_data), ".") in captured["datas"]


def test_build_defaults_to_staged_semantic_source_and_honors_explicit_source(monkeypatch) -> None:
    staged = CLIENT_ROOT / "semantic-release" / "source"
    assert (staged / "issuegate" / "embedding_onnx.py").is_file()

    monkeypatch.delenv("ISSUEGATE_SOURCE_ROOT", raising=False)
    assert build._source_root_for_build() == staged.resolve()

    monkeypatch.setenv("ISSUEGATE_SOURCE_ROOT", str(CLIENT_ROOT))
    assert build._source_root_for_build() == CLIENT_ROOT.resolve()


def test_release_readme_discloses_runtime_retrieval_and_server_managed_analysis() -> None:
    readme = build.RELEASE_README

    assert "WebView2 Runtime" in readme
    assert "BM25" in readme
    assert "BGE-M3" in readme
    assert "%LOCALAPPDATA%" in readme
    assert "应用程序控制策略" in readme
    assert "ONNX" in readme
    assert "587 MB" in readme
    assert "内置" in readme
    assert "不下载" in readme or "无需下载" in readme
    assert "issuegate.eu.cc" in readme
    assert "不会保存或携带服务端 API Key" in readme
    assert "本程序不内置或保存 API Key" in readme
    assert "自己的有效配置" not in readme


def test_client_readme_explains_server_managed_online_analysis() -> None:
    readme = (CLIENT_ROOT / "README.md").read_text(encoding="utf-8")

    assert "issuegate.eu.cc" in readme
    assert "客户端不保存或携带 API Key" in readme
    assert "填写自己的模型 API Key" not in readme
    assert "可用的模型 API Key 和 GitHub 访问权限" not in readme


def test_release_manifest_discloses_bundled_model(tmp_path: Path) -> None:
    release = _stage_valid_distribution(tmp_path)

    manifest = build.create_release_manifest(release)

    assert manifest["retrieval"] == build.RETRIEVAL_MODE
    assert "BGE-M3 ONNX" in manifest["retrieval"]
    assert manifest["model_weights_bundled"] is True
    assert manifest["model_download_required_on_first_run"] is False


def test_single_file_audit_rejects_missing_executable(tmp_path: Path) -> None:
    problems = build.audit_single_file(tmp_path / "missing.exe")

    assert problems and any("不存在" in problem for problem in problems)


def test_single_file_audit_rejects_exe_without_embedded_runtime(tmp_path: Path) -> None:
    executable = tmp_path / "incomplete.exe"
    executable.write_bytes(_minimal_pe())

    problems = build.audit_single_file(executable)

    assert problems and any("单文件" in problem for problem in problems)


def test_single_file_audit_accepts_complete_embedded_archive(tmp_path: Path) -> None:
    executable = _stage_single_file_archive(tmp_path, remote_only=True)

    assert build.audit_single_file(executable) == []


def test_single_file_audit_accepts_server_analysis_without_client_model(tmp_path: Path) -> None:
    executable = _stage_single_file_archive(
        tmp_path,
        remote_only=True,
    )

    assert build.audit_single_file(executable) == []


def test_single_file_audit_rejects_client_bge_model_payload(tmp_path: Path) -> None:
    executable = _stage_single_file_archive(tmp_path)

    problems = build.audit_single_file(executable)

    assert any("不应分发" in issue or "客户端模型" in issue for issue in problems)


def test_single_file_audit_rejects_server_api_and_local_key_store_modules(tmp_path: Path) -> None:
    executable = _stage_single_file_archive(
        tmp_path,
        extra_modules=("issuegate.api", "issuegate.secrets", "launcher.key_store"),
    )

    problems = build.audit_single_file(executable)

    assert any(
        module in issue
        for issue in problems
        for module in ("issuegate.api", "issuegate.secrets", "launcher.key_store")
    )


@pytest.mark.parametrize("missing", [
    "onnx/model_quantized.onnx",
    "tokenizer.json",
])
def test_single_file_audit_rejects_missing_bundled_model(tmp_path: Path, missing: str) -> None:
    executable = _stage_single_file_archive(tmp_path, omitted_model_files=(missing,))

    problems = build.audit_single_file(executable)

    assert any("model-cache" in issue or "模型" in issue for issue in problems)


def test_single_file_audit_rejects_tampered_bundled_model(tmp_path: Path) -> None:
    executable = _stage_single_file_archive(
        tmp_path,
        model_overrides={"tokenizer.json": b"tampered"},
    )

    problems = build.audit_single_file(executable)

    assert any("tokenizer.json" in issue or "model-cache" in issue or "模型" in issue for issue in problems)


def test_single_file_audit_rejects_missing_ssl_runtime_data_file(tmp_path: Path) -> None:
    ssl_runtime_data = build._ssl_companion_runtime_data()
    if ssl_runtime_data is None:
        pytest.skip("Python runtime does not require the additional SSL data file")
    executable = _stage_single_file_archive(tmp_path, omitted_runtime_files=(ssl_runtime_data.name,))

    problems = build.audit_single_file(executable)

    assert any(ssl_runtime_data.name in issue for issue in problems)


@pytest.mark.parametrize("module", ["issuegate.embedding_onnx", "onnxruntime", "tokenizers"])
def test_single_file_audit_rejects_local_semantic_runtime_modules(tmp_path: Path, module: str) -> None:
    executable = _stage_single_file_archive(tmp_path, remote_only=True, extra_modules=(module,))

    problems = build.audit_single_file(executable)

    assert any(module in problem or "不应分发" in problem for problem in problems)


@pytest.mark.parametrize("unexpected", [
    "ui/api-key.bin", "ui/.ENV", "ui/.ENV.local",
    "ui/__qa_visual_harness.html", "ui/visual_harness.html",
    "screenshots/preview.png", "portfolio/reference.png",
])
def test_single_file_audit_rejects_private_and_temporary_files(tmp_path: Path, unexpected: str) -> None:
    executable = _stage_single_file_archive(tmp_path, (unexpected,))

    problems = build.audit_single_file(executable)

    assert any(unexpected in problem for problem in problems)


@pytest.mark.parametrize("unexpected", ["assets/unlisted.png", "assets/notes.txt"])
def test_single_file_audit_rejects_assets_outside_manifest(tmp_path: Path, unexpected: str) -> None:
    executable = _stage_single_file_archive(tmp_path, (unexpected,))

    problems = build.audit_single_file(executable)

    assert any("清单之外" in problem for problem in problems)


def test_single_file_build_rejects_output_outside_client(tmp_path: Path, monkeypatch) -> None:
    client = tmp_path / "client"
    client.mkdir()
    monkeypatch.setattr(build, "CLIENT_ROOT", client)

    with pytest.raises(ValueError, match="客户端目录"):
        build.build_single_file(tmp_path / "outside.exe")


@pytest.mark.parametrize("existing_suffix", [".exe", ".json"])
def test_single_file_build_preserves_existing_release(tmp_path: Path, monkeypatch, existing_suffix: str) -> None:
    monkeypatch.setattr(build, "CLIENT_ROOT", tmp_path)
    executable = tmp_path / "IssueGate-Desktop-v1.0.0-windows-x64.exe"
    existing = executable.with_suffix(existing_suffix)
    existing.write_bytes(b"existing release")

    with pytest.raises(FileExistsError):
        build.build_single_file(executable)

    assert existing.read_bytes() == b"existing release"


@pytest.mark.parametrize("existing_suffix", [".exe", ".json"])
def test_single_file_build_preserves_release_created_during_build(tmp_path: Path, monkeypatch, existing_suffix: str) -> None:
    output = tmp_path / "IssueGate-Desktop-v1.0.0-windows-x64.exe"
    existing = output.with_suffix(existing_suffix)
    _stub_single_file_build(tmp_path, monkeypatch, lambda: existing.write_bytes(b"concurrent release"))

    with pytest.raises(FileExistsError):
        build.build_single_file(output)

    assert existing.read_bytes() == b"concurrent release"
    assert not output.with_suffix(".json" if existing_suffix == ".exe" else ".exe").exists()


@pytest.mark.parametrize("replace_executable", [False, True])
def test_single_file_build_rolls_back_only_its_own_executable_on_metadata_failure(
    tmp_path: Path, monkeypatch, replace_executable: bool,
) -> None:
    output = _stub_single_file_build(tmp_path, monkeypatch)
    sidecar = output.with_suffix(".json")
    replacement = tmp_path / "replacement.exe"
    replacement.write_bytes(b"another executable")
    rename = build.os.rename
    copyfile = build.shutil.copyfile

    def fail_metadata_rename(source, target, *args, **kwargs):
        if Path(target) == sidecar:
            if replace_executable:
                output.unlink()
                rename(replacement, output)
            raise PermissionError("metadata destination is unavailable")
        return rename(source, target, *args, **kwargs)

    def fail_metadata_copy(source, target, *args, **kwargs):
        if Path(target) == sidecar:
            raise PermissionError("metadata destination is unavailable")
        return copyfile(source, target, *args, **kwargs)

    monkeypatch.setattr(build.os, "rename", fail_metadata_rename)
    monkeypatch.setattr(Path, "rename", fail_metadata_rename)
    monkeypatch.setattr(build.shutil, "copyfile", fail_metadata_copy)

    with pytest.raises(PermissionError, match="metadata destination"):
        build.build_single_file(output)

    assert not sidecar.exists()
    if replace_executable:
        assert output.read_bytes() == b"another executable"
    else:
        assert not output.exists()

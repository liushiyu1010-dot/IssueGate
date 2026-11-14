"""Build and audit a portable Windows distribution of IssueGate Desktop."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import struct
import subprocess
import sysconfig
import sys
import tempfile
import zipfile


APP_NAME = "IssueGate Desktop"
APP_VERSION = "1.2.6"
RETRIEVAL_MODE = "BM25 + BGE-M3 ONNX (bundled weights)"
SINGLE_FILE_RETRIEVAL_MODE = "Server-side BM25 + BGE-M3 (online task API)"
REMOTE_ANALYSIS_API_BASE_URL = "https://issuegate.eu.cc"
REQUIRED_DESKTOP_MODULES = (
    "desktop.local_api",
    "issuegate.embedding_onnx",
    "onnxruntime",
    "tokenizers",
    "webview.platforms.edgechromium",
)
REQUIRED_SINGLE_FILE_MODULES = (
    "desktop.local_api",
    "webview.platforms.edgechromium",
)
FORBIDDEN_SINGLE_FILE_MODULES = (
    "issuegate.embedding_onnx",
    "onnxruntime",
    "tokenizers",
)
FORBIDDEN_DESKTOP_MODULES = (
    "issuegate.api",
    "issuegate.secrets",
    "launcher.key_store",
)
CLIENT_ROOT = Path(__file__).resolve().parent
PROJECT_ROOT = CLIENT_ROOT.parent
SPEC_PATH = CLIENT_ROOT / "IssueGate Desktop.spec"
DEFAULT_OUTPUT = CLIENT_ROOT / "dist" / APP_NAME
DEFAULT_SINGLE_FILE = CLIENT_ROOT / "dist" / f"IssueGate-Desktop-v{APP_VERSION}-windows-x64.exe"
BUILD_ROOT = CLIENT_ROOT / ".build"
ASSET_MANIFEST = CLIENT_ROOT / "assets" / "asset-manifest.json"
BUNDLED_MODEL_ROOT = CLIENT_ROOT / "semantic-release" / "model-cache"
BUNDLED_MODEL_FILES: dict[str, dict[str, object]] = {
    "onnx/model_quantized.onnx": {
        "size": 569_694_530,
        "sha256": "0826f8c1ab9edf1801db86c61919d4d108e8bfc0b809ec823ad366882ff0b77d",
    },
    "tokenizer.json": {
        "size": 17_082_821,
        "sha256": "6710678b12670bc442b99edc952c4d996ae309a7020c1fa0096dd245c2faf790",
    },
}
MODEL_CACHE_DIRNAME = "model-cache"
LAUNCHER_NAME = "启动 IssueGate 桌面版.cmd"
RELEASE_README = """IssueGate Windows 桌面版 1.2.6

1.2.6 更新
- 修复单文件客户端缺少 HTTPS 证书运行时数据的问题，避免 TLS 初始化失败导致在线服务接口返回 500。
- 最大化工作台使用全部可用宽度，普通窗口继续保留固定画布布局。
- 在线分析兼容 IssueGate 服务端后台任务接口，创建任务后持续读取真实任务状态和结果。
- 遇到短暂网络或服务端轮询错误时继续查询同一任务；服务端失败会明确显示失败原因，不会用规则分析伪装成模型成功。
- 本地分析请求取消或连接中断时，会请求服务端取消未完成任务；只有校验通过的完整结果才写入本机记录。
- 创建响应丢失时用同一标识恢复任务或请求取消，连续读取进度失败会停止等待。
- 成功结果必须包含所选 DeepSeek 模型两阶段调用与 BGE-M3 实际查询记录，本地保存与导出保留语义诊断数据。

运行
1. 将 ZIP 完整解压到一个普通文件夹。
2. 双击“IssueGate Desktop.exe”，或双击“启动 IssueGate 桌面版.cmd”。
3. 保留同一文件夹中的 _internal 目录和全部文件，不要只复制 EXE。

系统要求
- Windows 10 或 Windows 11，64 位。
- Microsoft Edge WebView2 Runtime。大多数较新的 Windows 设备已安装；若启动失败，请安装 Microsoft 官方 Evergreen Runtime 后重试。
- 在线分析需要互联网，并由 https://issuegate.eu.cc 提供服务端模型与 GitHub 配置。客户端不会保存或携带服务端 API Key。

隐私与数据
- 本程序不内置或保存 API Key。GitHub 令牌和 DeepSeek API Key 仅由 IssueGate 在线服务使用。
- 分析数据库、客户端偏好和日志保存在 %LOCALAPPDATA%\\IssueGate。
- 可在“设置 → 本地数据”查看或打开数据目录。

检索能力
- 本程序内置 ONNX Runtime CPU 引擎和约 587 MB 的 BGE-M3 int8 模型及分词器，使用 BM25 + BGE-M3 语义混合检索，不包含 PyTorch。
- BGE-M3 权重已经随发行包提供，首次运行无需下载模型；加载期间使用 BM25，语义资源就绪后用于新的分析。
- 若发行文件损坏，程序会显示语义资源错误，不会把大模型静默下载到用户电脑。
- 上游模型调用与 GitHub Issue 读取由 IssueGate 在线服务处理；费用以服务运营方的服务配置和账单为准。

限制
- 当前 API 未返回 token 用量/费率时，页面会显示“未返回 / 未核算”。
- 程序尚无自动更新器。更新需要下载新的完整发行 ZIP。
- 此 EXE 未使用 Authenticode 证书签名，Windows SmartScreen 可能显示未知发布者提示。
- 若设备或组织的应用程序控制策略禁止运行未批准的 EXE，请联系设备管理员；本发行包不会绕过该策略。
"""


def _source_root_for_build() -> Path:
    configured = os.environ.get("ISSUEGATE_SOURCE_ROOT", "").strip()
    if configured:
        return Path(configured).expanduser().resolve()
    staged = CLIENT_ROOT / "semantic-release" / "source"
    if (staged / "issuegate").is_dir():
        return staged.resolve()
    return PROJECT_ROOT.resolve()


def _pyinstaller_environment(staging: Path, *, single_file: bool) -> dict[str, str]:
    environment = os.environ.copy()
    if not environment.get("ISSUEGATE_SOURCE_ROOT", "").strip():
        environment["ISSUEGATE_SOURCE_ROOT"] = str(_source_root_for_build())
    environment["PYTHONDONTWRITEBYTECODE"] = "1"
    environment["PYINSTALLER_CONFIG_DIR"] = str(BUILD_ROOT / "pyinstaller-config")
    if single_file:
        environment["ISSUEGATE_BUILD_SINGLE_FILE"] = "1"
    else:
        environment.pop("ISSUEGATE_BUILD_SINGLE_FILE", None)
    for variable in ("TEMP", "TMP"):
        environment[variable] = str(staging)
    return environment


def _manifest_asset_paths(asset_root: Path) -> tuple[str, ...]:
    manifest_path = asset_root / "asset-manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    records = [*manifest.get("assets", []), *manifest.get("alternates", [])]
    paths: list[str] = []
    for record in records:
        relative = PurePosixPath(str(record.get("webp", "")))
        if relative.is_absolute() or ".." in relative.parts or relative.suffix.lower() != ".webp":
            raise ValueError(f"资源清单含有无效路径：{relative}")
        paths.append(relative.as_posix())
    return tuple(paths)


def _manifest_client_png_paths(asset_root: Path) -> tuple[str, ...]:
    manifest = json.loads((asset_root / "asset-manifest.json").read_text(encoding="utf-8"))
    paths: list[str] = []
    for record in manifest.get("client_png", []):
        relative = PurePosixPath(str(record.get("path", "")))
        if relative.is_absolute() or ".." in relative.parts or relative.suffix.lower() != ".png":
            raise ValueError(f"客户端 PNG 清单含有无效路径：{relative}")
        paths.append(relative.as_posix())
    return tuple(paths)


def _readable_text(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8")
    except (OSError, UnicodeError):
        return ""


def _ssl_companion_runtime_data() -> Path | None:
    """Find certificate data referenced beside ssl.py by this Python runtime."""

    stdlib = Path(sysconfig.get_path("stdlib"))
    ssl_module = stdlib / "ssl.py"
    source = _readable_text(ssl_module)
    pattern = r"os\.path\.join\(\s*os\.path\.dirname\(__file__\)\s*,\s*['\"]([^'\"]+\.(?:pem|crt))['\"]\s*\)"
    for filename in re.findall(pattern, source):
        candidate = (stdlib / filename).resolve()
        try:
            candidate.relative_to(stdlib.resolve())
        except ValueError:
            continue
        if candidate.is_file():
            return candidate
    return None


def _bundled_model_paths() -> tuple[PurePosixPath, ...]:
    """Return validated model paths that are allowed in a release package."""

    paths: list[PurePosixPath] = []
    for name in BUNDLED_MODEL_FILES:
        relative = PurePosixPath(str(name))
        if relative.is_absolute() or not relative.parts or ".." in relative.parts:
            raise ValueError(f"BGE-M3 模型清单含有无效路径：{relative}")
        if relative.suffix.lower() not in {".onnx", ".json"}:
            raise ValueError(f"BGE-M3 模型清单含有不支持的文件：{relative}")
        paths.append(relative)
    return tuple(paths)


def _verify_model_file(path: Path, spec: dict[str, object]) -> str | None:
    """Return an integrity error for a bundled model file, if any."""

    expected_size = int(spec["size"])
    expected_digest = str(spec["sha256"])
    if not path.is_file():
        return f"缺少 BGE-M3 模型文件：{path.as_posix()}"
    if path.stat().st_size != expected_size:
        return f"BGE-M3 模型文件大小或 SHA256 不匹配：{path.as_posix()}"
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    if digest.hexdigest() != expected_digest:
        return f"BGE-M3 模型文件 SHA256 不匹配：{path.as_posix()}"
    return None


def audit_distribution(release_dir: Path | str, *, client_root: Path = CLIENT_ROOT) -> list[str]:
    """Return release packaging problems without changing the distribution."""

    root = Path(release_dir)
    problems: list[str] = []
    if not root.is_dir():
        return [f"发行目录不存在：{root}"]

    exe = root / f"{APP_NAME}.exe"
    internal = root / "_internal"
    model_paths = _bundled_model_paths()
    required = [
        exe,
        root / LAUNCHER_NAME,
        root / "README.txt",
        root / "release-manifest.json",
        internal / "python312.dll",
        internal / "ui" / "index.html",
        internal / "ui" / "brand-assets.css",
        internal / "ui" / "styles.css",
        internal / "ui" / "app.js",
        internal / "assets" / "asset-manifest.json",
        internal / "desktop" / "issuegate.ico",
        internal / "issuegate" / "web" / "index.html",
        internal / "portfolio" / "index.html",
        internal / "webview" / "lib" / "Microsoft.Web.WebView2.Core.dll",
        internal / "webview" / "lib" / "Microsoft.Web.WebView2.WinForms.dll",
        internal / "webview" / "lib" / "runtimes" / "win-x64" / "native" / "WebView2Loader.dll",
        internal / "onnxruntime" / "capi" / "onnxruntime_pybind11_state.pyd",
        internal / "onnxruntime" / "capi" / "onnxruntime_providers_shared.dll",
        internal / "onnxruntime" / "capi" / "onnxruntime.dll",
        internal / "tokenizers" / "tokenizers.pyd",
        *(internal / MODEL_CACHE_DIRNAME / Path(*relative.parts) for relative in model_paths),
    ]
    ssl_runtime_data = _ssl_companion_runtime_data()
    if ssl_runtime_data is not None:
        required.append(internal / ssl_runtime_data.name)
    for path in required:
        if not path.is_file():
            problems.append(f"缺少发行文件：{path.relative_to(root).as_posix()}")
    if exe.is_file():
        image = exe.read_bytes()
        pe_offset = struct.unpack_from("<I", image, 0x3C)[0] if len(image) >= 0x40 and image[:2] == b"MZ" else -1
        if pe_offset < 0 or len(image) < pe_offset + 6 or image[pe_offset : pe_offset + 4] != b"PE\0\0":
            problems.append("IssueGate Desktop.exe 不是有效的 Windows PE 文件")
        elif struct.unpack_from("<H", image, pe_offset + 4)[0] != 0x8664:
            problems.append("IssueGate Desktop.exe 不是 x64 版本")
        else:
            try:
                from PyInstaller.archive.readers import CArchiveReader

                archive = CArchiveReader(str(exe))
                entries = {name.replace("\\", "/"): name for name in archive.toc}
                pyz_name = entries.get("PYZ.pyz")
                if pyz_name is None:
                    problems.append("目录发行 EXE 缺少 Python 模块归档")
                else:
                    modules = archive.open_embedded_archive(pyz_name).toc
                    for name in REQUIRED_DESKTOP_MODULES:
                        if name not in modules:
                            problems.append(f"目录发行 EXE 缺少 Python 模块：{name}")
                    for name in FORBIDDEN_DESKTOP_MODULES:
                        if name in modules:
                            problems.append(f"目录发行 EXE 包含不应分发的密钥或通用服务模块：{name}")
            except Exception:
                problems.append("目录发行 EXE 内的 Python 模块归档无法读取")

    manifest_path = internal / "assets" / "asset-manifest.json"
    expected_assets: set[str] = set()
    if manifest_path.is_file():
        try:
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            if manifest.get("page_count") != 13:
                problems.append("发行资源清单未覆盖 13 个页面")
            records = [*manifest.get("assets", []), *manifest.get("alternates", [])]
            if len(records) != 14:
                problems.append(f"预期 14 张运行时 WebP，清单实际为 {len(records)} 张")
            for record in records:
                relative = PurePosixPath(str(record.get("webp", "")))
                if relative.is_absolute() or ".." in relative.parts or relative.suffix.lower() != ".webp":
                    problems.append(f"资源清单路径不安全：{relative}")
                    continue
                expected_assets.add(relative.as_posix())
                image = internal / "assets" / Path(*relative.parts)
                if not image.is_file():
                    problems.append(f"缺少运行时图片：{relative.as_posix()}")
                    continue
                digest = hashlib.sha256(image.read_bytes()).hexdigest()
                if digest != record.get("sha256_webp"):
                    problems.append(f"运行时图片哈希不匹配：{relative.as_posix()}")
        except (OSError, json.JSONDecodeError, TypeError) as exc:
            problems.append(f"发行资源清单无法读取：{exc}")
    actual_assets = {
        path.relative_to(internal / "assets").as_posix()
        for path in (internal / "assets").rglob("*")
        if path.is_file() and path.suffix.lower() in {".webp", ".png"}
    } if (internal / "assets").is_dir() else set()
    expected_pngs = set()
    if manifest_path.is_file():
        try:
            expected_pngs = set(_manifest_client_png_paths(internal / "assets"))
            for relative in expected_pngs:
                image = internal / "assets" / Path(*PurePosixPath(relative).parts)
                if not image.is_file():
                    problems.append(f"缺少客户端 PNG：{relative}")
                elif hashlib.sha256(image.read_bytes()).hexdigest() != next(
                    (record.get("sha256") for record in json.loads(manifest_path.read_text(encoding="utf-8")).get("client_png", []) if record.get("path") == relative),
                    None,
                ):
                    problems.append(f"客户端 PNG 哈希不匹配：{relative}")
        except (OSError, ValueError, json.JSONDecodeError) as exc:
            problems.append(f"客户端 PNG 清单无法读取：{exc}")
    if actual_assets != expected_assets | expected_pngs:
        problems.append("发行目录中的图片与清单不一致")
    manifest_files = {
        path.relative_to(internal / "assets").as_posix()
        for path in (internal / "assets").rglob("*")
        if path.is_file()
    } if (internal / "assets").is_dir() else set()
    if manifest_files != expected_assets | expected_pngs | {"asset-manifest.json"}:
        problems.append("素材目录包含清单之外的文件")

    expected_source_manifest = client_root / "assets" / "asset-manifest.json"
    if manifest_path.is_file() and expected_source_manifest.is_file():
        if manifest_path.read_bytes() != expected_source_manifest.read_bytes():
            problems.append("发行资源清单与客户端源码不一致")

    forbidden_segments = {
        ".git", ".venv", "__pycache__", ".build", "screenshots", "reference_screenshots",
        "torch", "sentence_transformers", "transformers", "huggingface_hub", "models",
        "logs", "cache", "caches",
    }
    forbidden_suffixes = {".db", ".sqlite", ".sqlite3", ".safetensors", ".pth", ".pt", ".gguf"}
    expected_model_paths = {
        PurePosixPath("_internal") / MODEL_CACHE_DIRNAME / relative
        for relative in model_paths
    }
    actual_model_paths: set[PurePosixPath] = set()
    for path in root.rglob("*"):
        if not path.is_file():
            continue
        relative = path.relative_to(root)
        if path.name.casefold() in {"__qa_visual_harness.html", "visual_harness.html"}:
            problems.append(f"发行包包含临时视觉测试页面：{relative.as_posix()}")
        folded_parts = {part.casefold() for part in relative.parts}
        if folded_parts & forbidden_segments:
            problems.append(f"发行包包含不应分发的目录：{relative.as_posix()}")
        name = path.name.casefold()
        relative_posix = PurePosixPath(relative.as_posix())
        is_packaged_asset = len(relative.parts) >= 2 and relative.parts[0].casefold() == "_internal" and relative.parts[1].casefold() == "assets"
        is_packaged_model = relative_posix in expected_model_paths
        if len(relative.parts) >= 2 and relative.parts[0].casefold() == "_internal" and relative.parts[1].casefold() == MODEL_CACHE_DIRNAME:
            actual_model_paths.add(relative_posix)
        if name == ".env" or name.startswith(".env.") or name in {"pytorch_model.bin", "model.bin"} or ("api-key" in name and not is_packaged_asset) or path.suffix.casefold() in forbidden_suffixes or (path.suffix.casefold() == ".onnx" and not is_packaged_model):
            problems.append(f"发行包包含密钥、环境文件或用户数据库：{relative.as_posix()}")
        if "portfolio" in relative.parts and any(
            marker in name for marker in ("reference", "screenshot", "prompt", "提示词", "截图")
        ):
            problems.append(f"发行包包含参考图或提示词：{relative.as_posix()}")

        if path.suffix.casefold() in {".cmd", ".txt", ".md", ".json", ".html", ".css", ".js", ".xml"}:
            content = _readable_text(path).casefold()
            roots_to_check = (Path(client_root).resolve(), Path(client_root).resolve().parent)
            if any(str(source).casefold() in content for source in roots_to_check):
                problems.append(f"发行文本泄露开发机绝对路径：{relative.as_posix()}")

    if actual_model_paths != expected_model_paths:
        for missing in sorted(expected_model_paths - actual_model_paths):
            problems.append(f"缺少 BGE-M3 模型文件：{missing.as_posix()}")
        for extra in sorted(actual_model_paths - expected_model_paths):
            problems.append(f"BGE-M3 模型目录包含清单之外的文件：{extra.as_posix()}")
    for relative, spec in BUNDLED_MODEL_FILES.items():
        model_path = internal / MODEL_CACHE_DIRNAME / Path(*PurePosixPath(relative).parts)
        issue = _verify_model_file(model_path, spec)
        if issue:
            problems.append(issue)

    try:
        release_manifest = json.loads((root / "release-manifest.json").read_text(encoding="utf-8"))
        if release_manifest.get("app") != APP_NAME or release_manifest.get("version") != APP_VERSION:
            problems.append("发行清单中的程序身份或版本不正确")
        if release_manifest.get("bundled_api_key") is not False:
            problems.append("发行清单未确认没有内置 API Key")
        if release_manifest.get("retrieval") != RETRIEVAL_MODE:
            problems.append("发行清单未准确标示 BGE-M3 ONNX 混合检索及内置模型权重")
        if release_manifest.get("model_weights_bundled") is not True or release_manifest.get("model_download_required_on_first_run") is not False:
            problems.append("发行清单未准确说明模型权重已随包分发且首次运行无需下载")
    except (OSError, json.JSONDecodeError, AttributeError):
        problems.append("缺少有效的发行清单")

    return problems


def create_release_manifest(release_dir: Path | str) -> dict[str, object]:
    root = Path(release_dir)
    exe_path = root / f"{APP_NAME}.exe"
    return {
        "app": APP_NAME,
        "version": APP_VERSION,
        "platform": "Windows x64",
        "python": "3.12",
        "retrieval": RETRIEVAL_MODE,
        "embedding_model": "BAAI/bge-m3",
        "embedding_runtime": "ONNX Runtime CPU, int8",
        "model_weights_bundled": True,
        "model_download_required_on_first_run": False,
        "model_download_size": "bundled in the release package",
        "model_files": {
            name: {"size": int(spec["size"]), "sha256": str(spec["sha256"])}
            for name, spec in BUNDLED_MODEL_FILES.items()
        },
        "asset_count": len(_manifest_asset_paths(CLIENT_ROOT / "assets")) + len(_manifest_client_png_paths(CLIENT_ROOT / "assets")),
        "bundled_api_key": False,
        "user_data_directory": "%LOCALAPPDATA%\\IssueGate",
        "webview2_runtime": "Microsoft Edge WebView2 Runtime is required on the target machine",
        "exe_sha256": hashlib.sha256(exe_path.read_bytes()).hexdigest(),
        "built_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }


def create_release_archive(release_dir: Path | str, archive_path: Path | str) -> Path:
    root = Path(release_dir).resolve()
    archive = Path(archive_path).resolve()
    archive.parent.mkdir(parents=True, exist_ok=True)
    if archive == root or root in archive.parents:
        raise ValueError("发行 ZIP 必须放在发行目录之外")
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as bundle:
        for path in sorted(root.rglob("*")):
            if path.is_file():
                bundle.write(path, Path(root.name) / path.relative_to(root))
    return archive


def audit_release_archive(archive_path: Path | str, release_dir: Path | str) -> list[str]:
    """Verify that a ZIP is a complete, safe copy of its release directory."""

    archive = Path(archive_path)
    root = Path(release_dir)
    if not archive.is_file():
        return [f"发行 ZIP 不存在：{archive}"]
    if not root.is_dir():
        return [f"发行目录不存在：{root}"]
    expected = {
        (Path(root.name) / path.relative_to(root)).as_posix()
        for path in root.rglob("*")
        if path.is_file()
    }
    issues: list[str] = []
    try:
        with zipfile.ZipFile(archive) as bundle:
            bad_member = bundle.testzip()
            if bad_member:
                issues.append(f"ZIP CRC 校验失败：{bad_member}")
            actual: set[str] = set()
            for name in bundle.namelist():
                relative = PurePosixPath(name)
                if relative.is_absolute() or ".." in relative.parts:
                    issues.append(f"ZIP 含有越界路径：{name}")
                    continue
                if name.endswith("/"):
                    continue
                actual.add(relative.as_posix())
            missing = expected - actual
            extra = actual - expected
            if missing:
                issues.append(f"ZIP 缺少发行文件：{sorted(missing)[0]}")
            if extra:
                issues.append(f"ZIP 含有发行目录之外的文件：{sorted(extra)[0]}")
    except (OSError, zipfile.BadZipFile) as exc:
        issues.append(f"发行 ZIP 无法读取：{exc}")
    return issues


def _write_release_sidecars(release: Path) -> None:
    shutil.copy2(CLIENT_ROOT / LAUNCHER_NAME, release / LAUNCHER_NAME)
    (release / "README.txt").write_text(RELEASE_README, encoding="utf-8")
    manifest = create_release_manifest(release)
    (release / "release-manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def build_release(output_dir: Path | str = DEFAULT_OUTPUT) -> tuple[Path, Path]:
    if os.name != "nt":
        raise RuntimeError("Windows EXE 必须在 Windows x64 上构建。")
    output = Path(output_dir).expanduser().resolve()
    archive = output.parent / f"{output.name}.zip"
    if output.exists():
        raise FileExistsError(f"发行目录已存在，为保护其中的文件已停止构建：{output}")
    if archive.exists():
        raise FileExistsError(f"ZIP 文件已存在，为保护其中的文件已停止构建：{archive}")

    BUILD_ROOT.mkdir(parents=True, exist_ok=True)
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="issuegate-release-", dir=BUILD_ROOT) as temp:
        staging = Path(temp)
        staged_dist = staging / "dist"
        work = staging / "work"
        command = [
            sys.executable,
            "-m",
            "PyInstaller",
            "--noconfirm",
            "--clean",
            "--distpath",
            str(staged_dist),
            "--workpath",
            str(work),
            str(SPEC_PATH),
        ]
        subprocess.run(
            command,
            cwd=CLIENT_ROOT,
            env=_pyinstaller_environment(staging, single_file=False),
            check=True,
        )
        staged_release = staged_dist / APP_NAME
        if not staged_release.is_dir():
            raise RuntimeError("PyInstaller 没有生成预期的发行目录。")
        # PyInstaller always names its output after APP_NAME. Rename the
        # staged directory before auditing and archiving so a caller-provided
        # output name is also the ZIP's top-level folder name.
        staged_output = staging / output.name
        staged_release.rename(staged_output)
        _write_release_sidecars(staged_output)
        problems = audit_distribution(staged_output)
        if problems:
            raise RuntimeError("发行目录审计失败：\n- " + "\n- ".join(problems))
        staged_archive = create_release_archive(staged_output, staging / archive.name)
        archive_issues = audit_release_archive(staged_archive, staged_output)
        if archive_issues:
            raise RuntimeError("发行 ZIP 审计失败：\n- " + "\n- ".join(archive_issues))
        shutil.move(str(staged_output), str(output))
        shutil.move(str(staging / archive.name), str(archive))
    return output, archive


def audit_single_file(executable: Path | str) -> list[str]:
    """Check that an online desktop EXE embeds its runtime and UI without local model weights."""

    path = Path(executable)
    if not path.is_file():
        return [f"单文件 EXE 不存在：{path}"]
    with path.open("rb") as stream:
        header = stream.read(64)
        if len(header) < 64 or header[:2] != b"MZ":
            return ["单文件 EXE 不是有效的 Windows PE 文件"]
        stream.seek(struct.unpack_from("<I", header, 0x3C)[0])
        pe_header = stream.read(6)
    if len(pe_header) != 6 or pe_header[:4] != b"PE\0\0":
        return ["单文件 EXE 不是有效的 Windows PE 文件"]
    if struct.unpack_from("<H", pe_header, 4)[0] != 0x8664:
        return ["单文件 EXE 不是 x64 版本"]

    try:
        from PyInstaller.archive.readers import CArchiveReader

        archive = CArchiveReader(str(path))
    except Exception as exc:
        return [f"单文件归档无法读取：{exc}"]

    entries = {name.replace("\\", "/"): name for name in archive.toc}
    model_paths = _bundled_model_paths()
    required = {
        "entry", "runtime_hook", "PYZ.pyz", "python312.dll",
        "ui/index.html", "ui/styles.css", "ui/brand-assets.css", "ui/app.js",
        "assets/asset-manifest.json", "desktop/issuegate.ico",
        "issuegate/web/index.html", "portfolio/index.html",
        "webview/lib/Microsoft.Web.WebView2.Core.dll",
        "webview/lib/Microsoft.Web.WebView2.WinForms.dll",
        "webview/lib/runtimes/win-x64/native/WebView2Loader.dll",
    }
    ssl_runtime_data = _ssl_companion_runtime_data()
    if ssl_runtime_data is not None:
        required.add(ssl_runtime_data.name)
    problems = [f"单文件 EXE 缺少运行文件：{name}" for name in sorted(required - entries.keys())]
    if problems:
        return problems
    try:
        modules = archive.open_embedded_archive(entries["PYZ.pyz"]).toc
        for name in REQUIRED_SINGLE_FILE_MODULES:
            if name not in modules:
                problems.append(f"单文件 EXE 缺少 Python 模块：{name}")
        for name in FORBIDDEN_SINGLE_FILE_MODULES:
            if name in modules:
                problems.append(f"单文件 EXE 包含不应分发的本地语义模型模块：{name}")
        for name in FORBIDDEN_DESKTOP_MODULES:
            if name in modules:
                problems.append(f"单文件 EXE 包含不应分发的密钥或通用服务模块：{name}")
        manifest_bytes = archive.extract(entries["assets/asset-manifest.json"])
        if manifest_bytes != ASSET_MANIFEST.read_bytes():
            problems.append("单文件 EXE 资源清单与客户端源码不一致")
        manifest = json.loads(manifest_bytes)
        assets = [
            (record["webp"], record["sha256_webp"])
            for record in [*manifest["assets"], *manifest["alternates"]]
        ]
        assets += [(record["path"], record["sha256"]) for record in manifest.get("client_png", [])]
        expected_assets = {f"assets/{relative}" for relative, _ in assets} | {"assets/asset-manifest.json"}
        actual_assets = {
            name for name in entries
            if PurePosixPath(name).parts and PurePosixPath(name).parts[0].casefold() == "assets"
        }
        for name in sorted(actual_assets - expected_assets):
            problems.append(f"单文件 EXE 素材目录包含清单之外的文件：{name}")
        for relative, digest in assets:
            name = f"assets/{relative}"
            if name not in entries:
                problems.append(f"单文件 EXE 缺少图片：{relative}")
            elif hashlib.sha256(archive.extract(entries[name])).hexdigest() != digest:
                problems.append(f"单文件 EXE 图片哈希不匹配：{relative}")
        forbidden_segments = {
            ".git", ".venv", "__pycache__", ".build", "screenshots", "reference_screenshots",
            "torch", "sentence_transformers", "transformers", "huggingface_hub", "models",
            "logs", "cache", "caches",
        }
        forbidden_suffixes = {".db", ".sqlite", ".sqlite3", ".safetensors", ".pth", ".pt", ".gguf", ".onnx"}
        for name in entries:
            relative = PurePosixPath(name)
            if relative.is_absolute() or ".." in relative.parts:
                problems.append(f"单文件 EXE 包含越界路径：{name}")
            filename = relative.name.casefold()
            folded_parts = {part.casefold() for part in relative.parts}
            if filename in {"__qa_visual_harness.html", "visual_harness.html"}:
                problems.append(f"单文件 EXE 包含临时视觉测试页面：{name}")
            if folded_parts & forbidden_segments:
                problems.append(f"单文件 EXE 包含不应分发的目录：{name}")
            is_packaged_asset = len(relative.parts) >= 2 and relative.parts[0].casefold() == "assets"
            if (
                relative.suffix.casefold() in forbidden_suffixes
                or name.casefold().startswith((f"{MODEL_CACHE_DIRNAME.casefold()}/", "onnxruntime/", "tokenizers/"))
                or filename == ".env" or filename.startswith(".env.")
                or filename in {"pytorch_model.bin", "model.bin"}
                or ("api-key" in filename and not is_packaged_asset)
            ):
                problems.append(f"单文件 EXE 包含不应分发的模型、密钥或用户数据：{name}")
            if "portfolio" in folded_parts and any(
                marker in filename for marker in ("reference", "screenshot", "prompt", "提示词", "截图")
            ):
                problems.append(f"单文件 EXE 包含参考图或提示词：{name}")
        for name in modules:
            if name.split(".")[0] in {"torch", "transformers", "sentence_transformers", "huggingface_hub"}:
                problems.append(f"单文件 EXE 包含不应分发的模型依赖：{name}")
    except Exception as exc:
        problems.append(f"单文件 EXE 内容校验失败：{exc}")
    return problems


def build_single_file(output_path: Path | str = DEFAULT_SINGLE_FILE) -> tuple[Path, Path]:
    output = Path(output_path).expanduser().resolve()
    if not output.is_relative_to(CLIENT_ROOT.resolve()) or output.suffix.lower() != ".exe":
        raise ValueError("单文件 EXE 必须输出到客户端目录内的 .exe 文件")
    sidecar = output.with_suffix(".json")
    for target in (output, sidecar):
        if target.exists():
            raise FileExistsError(f"发行文件已存在，为保护其中的文件已停止构建：{target}")
    if os.name != "nt":
        raise RuntimeError("Windows EXE 必须在 Windows x64 上构建。")

    BUILD_ROOT.mkdir(parents=True, exist_ok=True)
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="issuegate-single-file-", dir=BUILD_ROOT) as temp:
        staging = Path(temp)
        environment = _pyinstaller_environment(staging, single_file=True)
        subprocess.run(
            [sys.executable, "-B", "-m", "PyInstaller", "--noconfirm", "--clean",
             "--distpath", str(staging / "dist"), "--workpath", str(staging / "work"), str(SPEC_PATH)],
            cwd=CLIENT_ROOT, env=environment, check=True,
        )
        staged_exe = staging / "dist" / f"{APP_NAME}.exe"
        problems = audit_single_file(staged_exe)
        if problems:
            raise RuntimeError("单文件 EXE 审计失败：\n- " + "\n- ".join(problems))
        metadata = {
            "app": APP_NAME,
            "version": APP_VERSION,
            "platform": "Windows",
            "architecture": "x64",
            "distribution": "single-file",
            "filename": output.name,
            "mime_type": "application/octet-stream",
            "size_bytes": staged_exe.stat().st_size,
            "sha256": hashlib.sha256(staged_exe.read_bytes()).hexdigest(),
            "bundled_api_key": False,
            "retrieval": SINGLE_FILE_RETRIEVAL_MODE,
            "embedding_model": "BAAI/bge-m3",
            "embedding_runtime": REMOTE_ANALYSIS_API_BASE_URL,
            "analysis_api_base_url": REMOTE_ANALYSIS_API_BASE_URL,
            "model_weights_bundled": False,
            "model_download_required_on_first_run": False,
            "model_download_size": "0 bytes; provided by the IssueGate server",
            "model_files": {},
            "webview2_required": True,
            "built_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        }
        staged_sidecar = staging / sidecar.name
        staged_sidecar.write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        published_stat = staged_exe.stat()
        staged_exe.rename(output)
        try:
            staged_sidecar.rename(sidecar)
        except OSError:
            try:
                # Preserve a replacement published by another process while rolling back our own file.
                if output.exists() and os.path.samestat(published_stat, output.stat()):
                    output.rename(staged_exe)
            except OSError as exc:
                raise RuntimeError(f"发行元数据发布失败，且无法回滚本次 EXE：{output}") from exc
            raise
    return output, sidecar


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, help="输出发行目录或单文件 EXE 路径")
    parser.add_argument("--single-file", action="store_true", help="生成下载后可直接运行的单文件 EXE")
    parser.add_argument("--verify", type=Path, help="只审计已生成的发行目录")
    args = parser.parse_args(argv)
    try:
        if args.single_file:
            if args.verify is not None:
                problems = audit_single_file(args.verify)
                if problems:
                    print("单文件 EXE 审计失败：\n- " + "\n- ".join(problems))
                    return 1
                print(f"单文件 EXE 审计通过：{args.verify}")
                return 0
            executable, sidecar = build_single_file(args.output or DEFAULT_SINGLE_FILE)
            print(f"单文件 EXE：{executable}")
            print(f"发行元数据：{sidecar}")
            return 0
        if args.verify is not None:
            problems = audit_distribution(args.verify)
            if problems:
                print("发行目录审计失败：")
                for issue in problems:
                    print(f"- {issue}")
                return 1
            print(f"发行目录审计通过：{args.verify}")
            archive_path = Path(args.verify).expanduser().resolve().parent / f"{Path(args.verify).name}.zip"
            if archive_path.exists():
                archive_problems = audit_release_archive(archive_path, Path(args.verify).expanduser().resolve())
                if archive_problems:
                    print("发行 ZIP 审计失败：")
                    for issue in archive_problems:
                        print(f"- {issue}")
                    return 1
                print(f"发行 ZIP 审计通过：{archive_path}")
            return 0
        output, archive = build_release(args.output or DEFAULT_OUTPUT)
    except (FileExistsError, RuntimeError, subprocess.CalledProcessError, ValueError) as exc:
        print(f"构建失败：{exc}", file=sys.stderr)
        return 1
    print(f"EXE 文件夹：{output}")
    print(f"可下载 ZIP：{archive}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

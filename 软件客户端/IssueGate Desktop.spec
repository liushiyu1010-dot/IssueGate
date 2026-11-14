# PyInstaller spec for portable 64-bit Windows folder and single-file builds.
import os
import re
from pathlib import Path
import sysconfig

from PyInstaller.utils.hooks import collect_data_files, collect_dynamic_libs, collect_submodules, copy_metadata


CLIENT_ROOT = Path(SPECPATH).resolve()
PROJECT_ROOT = CLIENT_ROOT.parent
configured_source_root = os.environ.get("ISSUEGATE_SOURCE_ROOT", "").strip()
staged_source_root = CLIENT_ROOT / "semantic-release" / "source"
default_source_root = staged_source_root if (staged_source_root / "issuegate").is_dir() else PROJECT_ROOT
SOURCE_ROOT = Path(configured_source_root or default_source_root).expanduser().resolve()
single_file = os.environ.get("ISSUEGATE_BUILD_SINGLE_FILE") == "1"

ui_root = CLIENT_ROOT / "ui"
ui_datas = [
    (str(path), str(Path("ui") / path.relative_to(ui_root).parent))
    for path in sorted(ui_root.rglob("*"))
    if path.is_file() and path.name not in {"__qa_visual_harness.html", "visual_harness.html"}
]

datas = [
    *ui_datas,
    (str(CLIENT_ROOT / "assets"), "assets"),
    (str(SOURCE_ROOT / "issuegate" / "web"), "issuegate/web"),
    (str(CLIENT_ROOT / "desktop" / "release_portfolio"), "portfolio"),
]
stdlib_root = Path(sysconfig.get_path("stdlib"))
ssl_module = stdlib_root / "ssl.py"
try:
    ssl_source = ssl_module.read_text(encoding="utf-8")
except (OSError, UnicodeError):
    ssl_source = ""
ssl_companions = re.findall(
    r"os\.path\.join\(\s*os\.path\.dirname\(__file__\)\s*,\s*['\"]([^'\"]+\.(?:pem|crt))['\"]\s*\)",
    ssl_source,
)
for filename in ssl_companions:
    companion = (stdlib_root / filename).resolve()
    try:
        companion.relative_to(stdlib_root.resolve())
    except ValueError:
        continue
    if companion.is_file():
        datas.append((str(companion), "."))
if not single_file:
    datas.append((str(CLIENT_ROOT / "semantic-release" / "model-cache"), "model-cache"))
datas += collect_data_files("webview", include_py_files=False)
datas += collect_data_files("pythonnet", include_py_files=False)
datas += collect_data_files("clr_loader", include_py_files=False)
datas += [(str(CLIENT_ROOT / "desktop" / "issuegate.ico"), "desktop")]

binaries = []
binaries += collect_dynamic_libs("sqlite_vec")
binaries += collect_dynamic_libs("clr_loader")
if not single_file:
    binaries += collect_dynamic_libs("onnxruntime")

hiddenimports = [
    "clr",
    "webview.platforms.edgechromium",
    "webview.platforms.winforms",
    "webview.platforms.win32",
    "pystray._win32",
    "sqlite_vec",
    "uvicorn.logging",
    "uvicorn.loops.auto",
    "uvicorn.protocols.http.auto",
    "uvicorn.lifespan.on",
]
if not single_file:
    hiddenimports += [
        "issuegate.embedding_onnx",
        "onnxruntime",
        "onnxruntime.capi._pybind_state",
        "onnxruntime.capi.onnxruntime_pybind11_state",
        "tokenizers",
        "tokenizers.tokenizers",
    ]
hiddenimports += collect_submodules("clr_loader")

metadata = [
    "pywebview",
    "pythonnet",
    "clr_loader",
    "fastapi",
    "uvicorn",
    "pydantic",
    "langgraph",
    "langchain-core",
    "httpx",
    "numpy",
    "Pillow",
    "pystray",
    "sqlite-vec",
]
if not single_file:
    metadata += ["onnxruntime", "tokenizers"]
for package in metadata:
    try:
        datas += copy_metadata(package)
    except Exception:
        # The subsequent PyInstaller analysis reports actual missing runtime
        # imports; optional distribution metadata is not needed by every build.
        pass

excludes = [
    "issuegate.api",
    "issuegate.secrets",
    "launcher.key_store",
    "sentence_transformers",
    "torch",
    "transformers",
    "huggingface_hub",
    "safetensors",
    "sentencepiece",
    "accelerate",
    "peft",
    "tensorflow",
    "keras",
]
if single_file:
    excludes += ["issuegate.embedding_onnx", "onnxruntime", "tokenizers"]

analysis = Analysis(
    [str(CLIENT_ROOT / "desktop" / "entry.py")],
    pathex=[str(CLIENT_ROOT), str(SOURCE_ROOT), str(PROJECT_ROOT)],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[str(CLIENT_ROOT / "desktop" / "runtime_hook.py")],
    excludes=excludes,
    noarchive=False,
)
pyz = PYZ(analysis.pure)
exe = EXE(
    pyz,
    analysis.scripts,
    analysis.binaries if single_file else [],
    analysis.datas if single_file else [],
    exclude_binaries=not single_file,
    name="IssueGate Desktop",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    icon=str(CLIENT_ROOT / "desktop" / "issuegate.ico"),
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)
if not single_file:
    collection = COLLECT(
        exe,
        analysis.binaries,
        analysis.datas,
        strip=False,
        upx=False,
        upx_exclude=[],
        name="IssueGate Desktop",
    )

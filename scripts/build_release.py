"""Build an auditable IssueGate Windows release directory and ZIP.

The release keeps the source-tree layout expected by ``启动 IssueGate.cmd``.
It includes a portable Python runtime assembled from ``.venv`` and a real
PyInstaller launcher executable. Local state, credentials, test data, caches,
and deployment-only files are never copied.

Examples (from the repository root)::

    python scripts/build_release.py
    python scripts/build_release.py --output dist/IssueGate --archive dist/IssueGate-Windows-x64.zip
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from typing import Iterable
import zipfile


class BuildError(RuntimeError):
    """Raised when a release cannot be built safely."""


REQUIRED_FILES = (
    "启动 IssueGate.cmd",
    "pyproject.toml",
    "requirements.txt",
    "README.md",
    ".env.example",
    "launcher/app.py",
    "launcher/service_manager.py",
    "launcher/key_store.py",
    "issuegate/__init__.py",
    "issuegate/api.py",
    "issuegate/web/index.html",
    "portfolio/index.html",
    "portfolio/app.js",
    "portfolio/config.js",
    "portfolio/styles.css",
    "portfolio/demo_cases.json",
)

# These files are useful for a recipient, but are not required for runtime.
OPTIONAL_FILES = (
    "start-deepseek.ps1",
    "docs/portfolio/LOCAL_START.md",
    "docs/portfolio/DEPLOYMENT.md",
)

EXCLUDED_DIRECTORIES = {
    ".git",
    ".venv",
    ".pytest_cache",
    "__pycache__",
    ".mypy_cache",
    ".ruff_cache",
    ".cache",
    ".codex",
    ".claude",
    ".idea",
    ".vscode",
    "node_modules",
    "artifacts",
    "tests",
    "dist",
    "build",
    "htmlcov",
    "logs",
}

EXCLUDED_SUFFIXES = (
    ".db",
    ".sqlite",
    ".sqlite3",
    ".db-wal",
    ".db-shm",
    ".log",
    ".pyc",
    ".pyo",
    ".tmp",
    ".secret",
)

# Evaluation snapshots can contain upstream issue/code text and local research
# metadata. They are not needed by the launcher or the live API.
EXCLUDED_FILES = {
    "issuegate/resources/eval_real_world.jsonl",
    "issuegate/resources/eval_final_test.jsonl",
    "issuegate/resources/eval_final_test_real_dup.jsonl",
    "issuegate/resources/eval_final_test.manifest.json",
    "issuegate/resources/eval_product_closure.jsonl",
    "issuegate/resources/eval_real_hardneg.jsonl",
    "issuegate/resources/eval_real_hardneg_v2.jsonl",
    "issuegate/resources/eval_semantic_challenge.jsonl",
    "issuegate/resources/real_hardneg_manifest.json",
    "issuegate/resources/real_world_manifest.json",
}


@dataclass(frozen=True)
class ReleaseReport:
    """Paths and file count produced by :func:`build_release`."""

    release_dir: Path
    archive: Path | None
    file_count: int


def _normalise_relative(path: Path) -> str:
    return path.as_posix()


def _is_excluded(relative: Path) -> bool:
    if _normalise_relative(relative) in EXCLUDED_FILES:
        return True
    parts = relative.parts
    if any(part in EXCLUDED_DIRECTORIES or part.startswith(".test-") for part in parts[:-1]):
        return True
    name = relative.name
    if name == ".env" or (name.startswith(".env.") and name != ".env.example"):
        return True
    if name == "secrets.env" or name.endswith(EXCLUDED_SUFFIXES):
        return True
    return False


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def _required_sources(root: Path) -> list[Path]:
    missing = [relative for relative in REQUIRED_FILES if not (root / relative).is_file()]
    if missing:
        raise BuildError("发布包缺少必需文件：" + ", ".join(missing))
    return [root / relative for relative in REQUIRED_FILES]


def _copy_file(source: Path, root: Path, output: Path) -> Path:
    try:
        relative = source.relative_to(root)
    except ValueError as exc:
        raise BuildError(f"文件不在项目目录内：{source}") from exc
    if source.is_symlink():
        raise BuildError(f"发布包不接受符号链接：{relative}")
    destination = output / relative
    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, destination)
    return relative


@dataclass(frozen=True)
class _VenvInfo:
    venv_dir: Path
    base_dir: Path
    version: str


def _read_venv_info(root: Path) -> _VenvInfo:
    venv_dir = root / ".venv"
    if venv_dir.is_symlink():
        raise BuildError("发布包不接受符号链接形式的 .venv")
    cfg_path = venv_dir / "pyvenv.cfg"
    if not cfg_path.is_file():
        raise BuildError("发布包需要开发机上的 .venv/pyvenv.cfg 才能复制 Python 运行时")
    values: dict[str, str] = {}
    for raw_line in cfg_path.read_text(encoding="utf-8", errors="replace").splitlines():
        if "=" in raw_line:
            key, value = raw_line.split("=", 1)
            values[key.strip().lower()] = value.strip()
    home = values.get("home")
    if not home:
        raise BuildError(".venv/pyvenv.cfg 缺少 home，无法定位基础 Python 运行时")
    base_dir = Path(home).expanduser()
    if not base_dir.is_absolute():
        base_dir = (venv_dir / base_dir).resolve()
    else:
        base_dir = base_dir.resolve()
    if base_dir == root or root in base_dir.parents:
        raise BuildError(".venv 的基础 Python 不能位于项目目录内")
    if not base_dir.is_dir():
        raise BuildError(f".venv/pyvenv.cfg 指向的基础 Python 不存在：{base_dir}")
    if not (base_dir / "python.exe").is_file():
        raise BuildError(f"基础 Python 缺少 python.exe：{base_dir}")
    return _VenvInfo(venv_dir=venv_dir, base_dir=base_dir, version=values.get("version", ""))


def _copy_tree_filtered(source: Path, destination: Path, *, skip) -> None:
    """Copy a tree while rejecting links and filtering non-portable files."""
    if source.is_symlink():
        raise BuildError(f"发布包不接受符号链接：{source}")
    if not source.is_dir():
        raise BuildError(f"运行时目录不存在：{source}")
    for path in sorted(source.rglob("*")):
        relative = path.relative_to(source)
        if path.is_symlink():
            raise BuildError(f"发布包不接受符号链接：{relative}")
        if skip(relative, path):
            continue
        target = destination / relative
        if path.is_dir():
            target.mkdir(parents=True, exist_ok=True)
        elif path.is_file():
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, target)


def _copy_portable_runtime(root: Path, output: Path) -> None:
    """Assemble runtime/python from the venv's base interpreter and packages."""
    info = _read_venv_info(root)
    runtime = output / "runtime" / "python"
    runtime.mkdir(parents=True, exist_ok=True)

    def skip_base(relative: Path, path: Path) -> bool:
        if relative.parts and relative.parts[0] == "Scripts":
            return True
        if len(relative.parts) >= 2 and relative.parts[0] == "Lib" and relative.parts[1] == "site-packages":
            return True
        return path.name == "__pycache__" or path.suffix.lower() in {".pyc", ".pyo"}

    _copy_tree_filtered(info.base_dir, runtime, skip=skip_base)

    source_site = info.venv_dir / "Lib" / "site-packages"
    if not source_site.is_dir():
        raise BuildError(f".venv 缺少 Lib/site-packages：{source_site}")

    def skip_site(relative: Path, path: Path) -> bool:
        if any(part.lower() in {"tests", "test"} for part in relative.parts):
            return True
        if path.name == "__pycache__" or path.suffix.lower() in {".pyc", ".pyo", ".pth"}:
            return True
        if path.name.startswith("__editable__") or "editable" in path.name.lower():
            return True
        if path.name.lower() == "direct_url.json":
            return True
        if path.is_file() and path.suffix.lower() in {".json", ".txt", ".cfg", ".ini"}:
            try:
                text = path.read_text(encoding="utf-8", errors="ignore")
            except OSError:
                return False
            if str(root).replace("\\", "/").lower() in text.replace("\\", "/").lower():
                return True
        return False

    _copy_tree_filtered(source_site, runtime / "Lib" / "site-packages", skip=skip_site)
    # A relative ``home`` keeps pyvenv.cfg portable, but CPython then derives
    # the venv prefix from the parent directory.  Add the adjacent package
    # directory explicitly so the copied dependencies are always importable.
    (runtime / "Lib" / "sitecustomize.py").write_text(
        "from pathlib import Path\n"
        "import sys\n"
        "_packages = Path(__file__).resolve().parent / 'site-packages'\n"
        "if _packages.is_dir() and str(_packages) not in sys.path:\n"
        "    sys.path.insert(0, str(_packages))\n",
        encoding="utf-8",
        newline="\n",
    )
    (runtime / "pyvenv.cfg").write_text(
        "home = .\n"
        "include-system-site-packages = false\n"
        f"version = {info.version or 'unknown'}\n"
        "executable = python.exe\n",
        encoding="utf-8",
        newline="\n",
    )


def _pyinstaller_command(root: Path) -> list[str] | None:
    """Return a PyInstaller invocation from the active or project environment."""
    if importlib.util.find_spec("PyInstaller") is not None:
        return [sys.executable, "-m", "PyInstaller"]
    venv_python = root / ".venv" / "Scripts" / "python.exe"
    if venv_python.is_file():
        probe = subprocess.run(
            [str(venv_python), "-c", "import PyInstaller"],
            cwd=root,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
        if probe.returncode == 0:
            return [str(venv_python), "-m", "PyInstaller"]
    executable = shutil.which("pyinstaller")
    return [executable] if executable else None


def _build_launcher_exe(*, project_root: Path, output: Path) -> None:
    """Build a windowed, one-file PE launcher at ``output/IssueGate.exe``."""
    command = _pyinstaller_command(project_root)
    if command is None:
        raise BuildError("当前 Python 环境不可用 PyInstaller，无法生成 IssueGate.exe")
    with tempfile.TemporaryDirectory(prefix=".issuegate-pyinstaller-", dir=str(output.parent)) as temp_dir:
        temp = Path(temp_dir)
        dist = temp / "dist"
        work = temp / "work"
        spec = temp / "spec"
        args = command + [
            "--noconfirm", "--clean", "--onefile", "--windowed", "--name", "IssueGate",
            "--paths", str(project_root), "--distpath", str(dist), "--workpath", str(work),
            "--specpath", str(spec), str(project_root / "launcher" / "app.py"),
        ]
        result = subprocess.run(args, cwd=project_root, capture_output=True, text=True, check=False)
        if result.returncode != 0:
            details = (result.stderr or result.stdout or "").strip()[-4000:]
            raise BuildError(f"PyInstaller 构建 IssueGate.exe 失败：{details}")
        built = dist / "IssueGate.exe"
        if not built.is_file():
            raise BuildError("PyInstaller 未生成 IssueGate.exe")
        output.mkdir(parents=True, exist_ok=True)
        shutil.copy2(built, output / "IssueGate.exe")


def _iter_directory_files(root: Path, directory: str) -> Iterable[Path]:
    base = root / directory
    if not base.is_dir():
        raise BuildError(f"发布包缺少必需目录：{directory}")
    for path in sorted(base.rglob("*")):
        if not path.is_file():
            continue
        relative = path.relative_to(root)
        if _is_excluded(relative):
            continue
        if path.is_symlink():
            raise BuildError(f"发布包不接受符号链接：{relative}")
        yield path


def _selected_files(root: Path) -> list[Path]:
    required = _required_sources(root)
    selected: dict[str, Path] = {_normalise_relative(path.relative_to(root)): path for path in required}

    for directory in ("launcher", "issuegate", "portfolio"):
        for path in _iter_directory_files(root, directory):
            selected[_normalise_relative(path.relative_to(root))] = path

    for optional in OPTIONAL_FILES:
        path = root / optional
        if path.is_file() and not _is_excluded(Path(optional)):
            if path.is_symlink():
                raise BuildError(f"发布包不接受符号链接：{optional}")
            selected[optional] = path

    return [selected[key] for key in sorted(selected)]


def _write_manifest(output: Path, root: Path, files: list[Path]) -> None:
    entries = []
    del root, files
    for destination in sorted(path for path in output.rglob("*") if path.is_file() and path.name != "manifest.json"):
        relative = destination.relative_to(output)
        entries.append({"path": _normalise_relative(relative), "size": destination.stat().st_size, "sha256": _sha256(destination)})
    payload = {
        "format": 1,
        "product": "IssueGate",
        "delivery": "portable-windows-release",
        "file_count": len(entries),
        "files": entries,
        "excluded": ["source .venv metadata, Git metadata, caches, tests, artifacts, databases, logs, and secret files"],
    }
    (output / "manifest.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )


def _write_archive(output: Path, archive: Path) -> None:
    archive.parent.mkdir(parents=True, exist_ok=True)
    if archive.exists():
        archive.unlink()
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as bundle:
        files = sorted(path for path in output.rglob("*") if path.is_file())
        for path in files:
            bundle.write(path, Path(output.name) / path.relative_to(output))


def build_release(
    project_root: str | Path,
    output_dir: str | Path,
    archive: str | Path | None = None,
    *,
    clean: bool = True,
) -> ReleaseReport:
    """Create a filtered release tree and optional ZIP archive.

    ``project_root`` is never modified except for the output path when it is
    located below the project root.  Existing output is removed only when
    ``clean`` is true; this prevents stale files from surviving a rebuild.
    """

    root = Path(project_root).expanduser().resolve()
    output = Path(output_dir).expanduser().resolve()
    if not root.is_dir():
        raise BuildError(f"项目目录不存在：{root}")
    if output == root or output in root.parents:
        raise BuildError("发布目录不能覆盖项目源目录")
    archive_path = Path(archive).expanduser().resolve() if archive is not None else None
    if archive_path is not None:
        if archive_path == output or output in archive_path.parents:
            raise BuildError("ZIP 文件不能放在发布目录内部")
        if archive_path.is_symlink():
            raise BuildError("ZIP 文件不能是符号链接")
    if output.exists() and output.is_symlink():
        raise BuildError("发布目录不能是符号链接")
    if output.exists() and clean:
        if output.is_symlink() or not output.is_dir():
            output.unlink()
        else:
            shutil.rmtree(output)
    output.mkdir(parents=True, exist_ok=True)

    selected = _selected_files(root)
    for source in selected:
        _copy_file(source, root, output)
    _copy_portable_runtime(root, output)
    _build_launcher_exe(project_root=root, output=output)
    _write_manifest(output, root, selected)

    if archive_path is not None:
        _write_archive(output, archive_path)
    manifest = json.loads((output / "manifest.json").read_text(encoding="utf-8"))
    return ReleaseReport(release_dir=output, archive=archive_path, file_count=manifest["file_count"])


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="构建 IssueGate 可审计本地发布包")
    parser.add_argument("--project-root", type=Path, default=Path(__file__).resolve().parents[1], help="项目根目录")
    parser.add_argument("--output", type=Path, default=None, help="发布目录，默认 project_root/dist/IssueGate")
    parser.add_argument("--archive", type=Path, default=None, help="ZIP 路径，默认 project_root/dist/IssueGate-Windows-x64.zip")
    parser.add_argument("--no-zip", action="store_true", help="只生成发布目录，不生成 ZIP")
    parser.add_argument("--keep-output", action="store_true", help="不清理已有发布目录（不建议）")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    root = args.project_root.expanduser().resolve()
    output = (args.output or root / "dist" / "IssueGate").expanduser().resolve()
    archive = None if args.no_zip else (args.archive or root / "dist" / "IssueGate-Windows-x64.zip")
    try:
        report = build_release(root, output, archive, clean=not args.keep_output)
    except BuildError as exc:
        print(f"发布包构建失败：{exc}", file=sys.stderr)
        return 2
    print(f"发布目录：{report.release_dir}")
    print(f"文件数量：{report.file_count}")
    if report.archive:
        print(f"ZIP：{report.archive}")
    print("已排除源码仓库、虚拟环境、缓存、数据库、日志和密钥文件。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

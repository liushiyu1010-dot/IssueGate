"""Create a portable, auditable IssueGate source backup.

The backup contains source and deployment inputs rather than this machine's
Python environment, databases, credentials, browser caches, or built release
files.  It is intentionally driven by an explicit allowlist so a future
``dist`` or model cache cannot silently enter a handoff archive.

Usage (from the repository root)::

    python scripts/create_source_backup.py
    python scripts/create_source_backup.py --force
    python scripts/create_source_backup.py --output artifacts/my-backup --archive artifacts/my-backup.zip
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import zipfile


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_NAME = f"IssueGate-source-backup-{datetime.now().date().isoformat()}"

# Runtime and maintainability sources.  The portfolio and backend are copied
# in full, including their JSON fixtures and binary/image assets.
SOURCE_DIRECTORIES = (
    "issuegate",
    "portfolio",
    "launcher",
    "scripts",
    "tests",
    "docs",
    ".github",
)

# The desktop client is optional for the web deployment but is source code for
# the same product and remains useful when maintaining a Windows client.
DESKTOP_DIRECTORIES = (
    "软件客户端/desktop",
    "软件客户端/ui",
    "软件客户端/assets",
    "软件客户端/docs",
    "软件客户端/tests",
)
ROOT_FILES = (
    ".dockerignore",
    ".env.example",
    ".gitignore",
    "Dockerfile",
    "README.md",
    "SOURCE_BACKUP_README.md",
    "pyproject.toml",
    "render.yaml",
    "requirements.txt",
    "start-deepseek.ps1",
    "启动 IssueGate.cmd",
)
DESKTOP_FILES = (
    "软件客户端/.gitignore",
    "软件客户端/AGENTS.md",
    "软件客户端/IssueGate Desktop.spec",
    "软件客户端/README.md",
    "软件客户端/build.py",
    "软件客户端/requirements-desktop.txt",
    "软件客户端/启动 IssueGate 桌面版.cmd",
)

REQUIRED_FILES = (
    ".env.example",
    "Dockerfile",
    "README.md",
    "pyproject.toml",
    "render.yaml",
    "requirements.txt",
    "issuegate/api.py",
    "issuegate/embedding.py",
    "issuegate/retrieval.py",
    "issuegate/vectorstore.py",
    "portfolio/index.html",
    "portfolio/brand.css",
    "portfolio/assets/issuegate-lockup.png",
    "tests/test_api.py",
    "tests/test_embedding.py",
    "tests/test_retrieval.py",
    "tests/test_vectorstore.py",
)

# Names that are never part of a source handoff.  This includes generated
# release trees in both the root and the optional desktop source tree.
EXCLUDED_DIR_NAMES = {
    ".git",
    ".venv",
    "__pycache__",
    ".pytest_cache",
    ".mypy_cache",
    ".ruff_cache",
    "node_modules",
    "dist",
    "build",
    "runtime",
    "updated-release",
    "模板图",
    "screenshots",
}
EXCLUDED_SUFFIXES = {
    ".db",
    ".db-shm",
    ".db-wal",
    ".sqlite",
    ".sqlite3",
    ".log",
    ".pyc",
    ".pyo",
    ".safetensors",
    ".tflite",
}
EXCLUDED_NAMES = {".env"}


def _relative(path: Path) -> str:
    return path.relative_to(ROOT).as_posix()


def _excluded(path: Path) -> bool:
    relative_parts = path.relative_to(ROOT).parts
    if any(part in EXCLUDED_DIR_NAMES for part in relative_parts[:-1]):
        return True
    if path.name in EXCLUDED_NAMES:
        return True
    if path.suffix.lower() in EXCLUDED_SUFFIXES:
        return True
    # A model cache may use no extension, but the known Hugging Face cache
    # locations are not allowlisted anyway.  Avoid copying accidental secrets
    # with common credential names when a user creates one locally.
    if path.name.lower() in {"credentials.json", "token", "token.txt"}:
        return True
    return False


def _iter_files(relative_directory: str) -> list[Path]:
    directory = ROOT / Path(relative_directory)
    if not directory.is_dir():
        return []
    return sorted(
        (path for path in directory.rglob("*") if path.is_file() and not _excluded(path)),
        key=lambda path: _relative(path),
    )


def _git_value(*args: str) -> str:
    try:
        completed = subprocess.run(
            ["git", *args],
            cwd=ROOT,
            check=True,
            capture_output=True,
            text=True,
            encoding="utf-8",
        )
    except (OSError, subprocess.CalledProcessError):
        return ""
    return completed.stdout.strip()


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _collect_sources() -> list[Path]:
    paths: dict[str, Path] = {}
    for directory in SOURCE_DIRECTORIES + DESKTOP_DIRECTORIES:
        for path in _iter_files(directory):
            paths[_relative(path)] = path
    for relative in ROOT_FILES + DESKTOP_FILES:
        path = ROOT / Path(relative)
        if path.is_file() and not _excluded(path):
            paths[_relative(path)] = path
    missing = [relative for relative in REQUIRED_FILES if not (ROOT / Path(relative)).is_file()]
    if missing:
        raise RuntimeError("Required source files are missing: " + ", ".join(missing))
    return [paths[key] for key in sorted(paths)]


def _copy_sources(paths: list[Path], output: Path) -> list[str]:
    copied: list[str] = []
    for source in paths:
        relative = _relative(source)
        target = output / Path(relative)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)
        copied.append(relative)
    return copied


def _write_metadata(output: Path, copied: list[str], archive: Path | None) -> None:
    manifest_lines = [
        "IssueGate complete source backup",
        f"Generated UTC: {datetime.now(timezone.utc).isoformat()}",
        "",
        "Included files (relative to this backup root):",
        *copied,
    ]
    (output / "MANIFEST.txt").write_text("\n".join(manifest_lines) + "\n", encoding="utf-8")

    checksum_lines = []
    for relative in copied:
        checksum_lines.append(f"{_sha256(output / Path(relative))}  {relative}")
    checksum_lines.extend(
        [
            f"{_sha256(output / 'MANIFEST.txt')}  MANIFEST.txt",
        ]
    )
    (output / "CHECKSUMS.sha256").write_text("\n".join(checksum_lines) + "\n", encoding="utf-8")

    metadata = {
        "product": "IssueGate",
        "backup_type": "complete-source",
        "generated_utc": datetime.now(timezone.utc).isoformat(),
        "source_root": str(ROOT),
        "git_remote": _git_value("remote", "get-url", "origin"),
        "git_branch": _git_value("branch", "--show-current"),
        "git_commit": _git_value("rev-parse", "HEAD"),
        "git_worktree_dirty": bool(_git_value("status", "--porcelain")),
        "file_count": len(copied),
        "semantic_retrieval": {
            "provider": "BAAI/bge-m3",
            "dimension": 1024,
            "dependency": "sentence-transformers>=3,<4",
            "weights_bundled": False,
            "download_on_first_run": True,
        },
        "archive": archive.name if archive else None,
    }
    (output / "BACKUP_METADATA.json").write_text(
        json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def _zip_directory(output: Path, archive: Path) -> None:
    archive.parent.mkdir(parents=True, exist_ok=True)
    if archive.exists():
        archive.unlink()
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as handle:
        for path in sorted(output.rglob("*")):
            if not path.is_file():
                continue
            relative = path.relative_to(output).as_posix()
            info = zipfile.ZipInfo(relative)
            info.date_time = (1980, 1, 1, 0, 0, 0)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            handle.writestr(info, path.read_bytes())


def create_backup(output: Path, archive: Path | None, *, force: bool) -> tuple[Path, Path | None, int]:
    output = output.resolve()
    archive = archive.resolve() if archive else None
    if output == ROOT or output == ROOT.parent or output == Path(output.anchor):
        raise RuntimeError(f"Refusing unsafe backup output: {output}")
    if output.exists():
        if not force:
            raise RuntimeError(f"Output already exists; pass --force to replace it: {output}")
        shutil.rmtree(output)
    output.mkdir(parents=True, exist_ok=True)
    paths = _collect_sources()
    copied = _copy_sources(paths, output)
    _write_metadata(output, copied, archive)
    if archive:
        _zip_directory(output, archive)
    return output, archive, len(copied)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "artifacts" / DEFAULT_NAME)
    parser.add_argument("--archive", type=Path, default=None)
    parser.add_argument("--force", action="store_true", help="replace an existing named output directory")
    args = parser.parse_args(argv)
    archive = args.archive
    if archive is None:
        archive = args.output.parent / f"{args.output.name}.zip"
    try:
        output, archive, count = create_backup(args.output, archive, force=args.force)
    except (OSError, RuntimeError) as exc:
        print(f"Backup failed: {exc}", file=sys.stderr)
        return 1
    print(f"Backup directory: {output}")
    print(f"Archive: {archive}")
    print(f"Source files: {count}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Build a repeatable, source-only IssueGate Desktop package."""

from __future__ import annotations

import argparse
import ast
import hashlib
import importlib.util
import json
import os
from pathlib import Path, PurePosixPath
import re
import tempfile
from typing import Iterable
import zipfile


APP_NAME = "IssueGate Desktop"
CLIENT_ROOT = Path(__file__).resolve().parent
PROJECT_ROOT = CLIENT_ROOT.parent
_configured_source = os.environ.get("ISSUEGATE_SOURCE_ROOT", "").strip()
_staged_source = CLIENT_ROOT / "semantic-release" / "source"
ISSUEGATE_SOURCE_ROOT = (
    Path(_configured_source).expanduser().resolve()
    if _configured_source
    else _staged_source.resolve() if (_staged_source / "issuegate").is_dir()
    else PROJECT_ROOT.resolve()
)
ISSUEGATE_ROOT = ISSUEGATE_SOURCE_ROOT / "issuegate"
RUNTIME_ENTRYPOINTS = ("issuegate.api", "issuegate.runtime")
FIXED_ZIP_TIME = (2020, 1, 1, 0, 0, 0)
SECRET_NAME = re.compile(r"(?:^|_)(?:API_)?(?:KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL)(?:_|$)", re.IGNORECASE)


def _inside(path: Path, root: Path) -> bool:
    try:
        path.relative_to(root)
        return True
    except ValueError:
        return False


def _member_name(value: str | Path) -> str:
    raw = str(value).replace("\\", "/")
    path = PurePosixPath(raw)
    if (
        not raw
        or path.is_absolute()
        or raw != path.as_posix()
        or any(part in {"", ".", ".."} for part in path.parts)
        or path.parts[0].endswith(":")
    ):
        raise ValueError("unsafe archive member path")
    return path.as_posix()


def validate_env_example(contents: str) -> None:
    """Reject populated credential-like values without including them in errors."""

    for line_number, line in enumerate(contents.splitlines(), start=1):
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        name, value = stripped.split("=", 1)
        name = name.removeprefix("export ").strip()
        if not SECRET_NAME.search(name):
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
            value = value[1:-1].strip()
        if value:
            raise ValueError(
                f".env.example contains a non-empty credential-like value on line {line_number}"
            )


def _module_files() -> dict[str, Path]:
    result: dict[str, Path] = {}
    for source in sorted(ISSUEGATE_ROOT.rglob("*.py")):
        if source.is_symlink() or "__pycache__" in source.parts:
            raise ValueError("issuegate source contains a symlink or cache path")
        relative = (Path("issuegate") / source.relative_to(ISSUEGATE_ROOT)).with_suffix("")
        if relative.name == "__init__":
            relative = relative.parent
        result[".".join(relative.parts)] = source
    return result


def _imported_issuegate_modules(module_name: str, source: Path) -> set[str]:
    tree = ast.parse(source.read_text(encoding="utf-8"), filename=str(source))
    imported: set[str] = set()
    package = module_name if source.name == "__init__.py" else module_name.rpartition(".")[0]

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            imported.update(alias.name for alias in node.names if alias.name == "issuegate" or alias.name.startswith("issuegate."))
        elif isinstance(node, ast.ImportFrom):
            if node.level:
                base = importlib.util.resolve_name("." * node.level + (node.module or ""), package)
            else:
                base = node.module or ""
            if base == "issuegate":
                imported.add(base)
                imported.update(f"issuegate.{alias.name}" for alias in node.names if alias.name != "*")
            elif base == "issuegate" or base.startswith("issuegate."):
                imported.add(base)
                imported.update(f"{base}.{alias.name}" for alias in node.names if alias.name != "*")
    return imported


def _runtime_python_sources() -> set[Path]:
    modules = _module_files()
    pending = list(RUNTIME_ENTRYPOINTS)
    selected: set[str] = set()
    while pending:
        module_name = pending.pop()
        if module_name in selected or module_name not in modules:
            continue
        selected.add(module_name)
        pending.extend(_imported_issuegate_modules(module_name, modules[module_name]) - selected)

    required = {"issuegate", "issuegate.resources"}
    missing = required - modules.keys()
    if missing:
        raise FileNotFoundError(f"required IssueGate modules are missing: {', '.join(sorted(missing))}")
    selected.update(required)
    return {modules[module_name] for module_name in selected}


def _add_file(
    files: dict[str, Path],
    source: Path,
    member: str | Path,
    allowed_root: Path,
) -> None:
    archive_name = _member_name(member)
    if source.is_symlink():
        raise ValueError(f"source file is a symlink: {archive_name}")
    resolved_root = allowed_root.resolve(strict=True)
    resolved_source = source.resolve(strict=True)
    if not _inside(resolved_source, resolved_root) or not resolved_source.is_file():
        raise ValueError(f"source file is outside its allowed tree: {archive_name}")
    if archive_name in files and files[archive_name] != resolved_source:
        raise ValueError(f"duplicate archive member: {archive_name}")
    files[archive_name] = resolved_source


def _add_tree(
    files: dict[str, Path],
    root: Path,
    member_prefix: str,
    allowed_root: Path,
    suffixes: set[str],
    excluded_names: set[str] | None = None,
) -> None:
    excluded_names = excluded_names or set()
    for source in sorted(root.rglob("*")):
        if source.is_symlink():
            raise ValueError(f"source tree contains a symlink: {source.name}")
        if not source.is_file() or source.name in excluded_names:
            continue
        if source.suffix.casefold() not in suffixes:
            continue
        relative = source.relative_to(root).as_posix()
        _add_file(files, source, f"{member_prefix}/{relative}", allowed_root)


def _asset_manifest_files(files: dict[str, Path]) -> None:
    asset_root = CLIENT_ROOT / "assets"
    manifest_path = asset_root / "asset-manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    records = [*manifest.get("assets", []), *manifest.get("alternates", [])]
    if not records or not manifest.get("client_png"):
        raise ValueError("client asset manifest has no runtime asset records")

    _add_file(files, manifest_path, "软件客户端/assets/asset-manifest.json", CLIENT_ROOT)
    for record in records:
        _add_file(
            files,
            asset_root / _member_name(record["webp"]),
            f"软件客户端/assets/{record['webp']}",
            asset_root,
        )
    for record in manifest["client_png"]:
        _add_file(
            files,
            asset_root / _member_name(record["path"]),
            f"软件客户端/assets/{record['path']}",
            asset_root,
        )


def collect_source_files() -> dict[str, Path]:
    """Select the copied project tree using explicit source and runtime inputs."""

    files: dict[str, Path] = {}
    for relative in ("pyproject.toml", "requirements.txt", ".gitignore", ".env.example"):
        _add_file(files, PROJECT_ROOT / relative, relative, PROJECT_ROOT)

    env_example = (PROJECT_ROOT / ".env.example").read_text(encoding="utf-8")
    validate_env_example(env_example)

    for relative in (
        "README.md",
        "AGENTS.md",
        ".gitignore",
        "build.py",
        "IssueGate Desktop.spec",
        "requirements-desktop.txt",
        "requirements-dev.txt",
        "requirements-lock.txt",
        "package_source.py",
        "启动 IssueGate 桌面版.cmd",
        "desktop/__init__.py",
        "desktop/app.py",
        "desktop/entry.py",
        "desktop/local_api.py",
        "desktop/runtime_hook.py",
        "desktop/window_manager.py",
        "desktop/issuegate.ico",
        "desktop/release_portfolio/index.html",
    ):
        _add_file(files, CLIENT_ROOT / relative, f"软件客户端/{relative}", CLIENT_ROOT)

    _add_tree(
        files,
        CLIENT_ROOT / "ui",
        "软件客户端/ui",
        CLIENT_ROOT,
        {".html", ".js", ".css"},
        {"__qa_visual_harness.html", "visual_harness.html"},
    )
    _asset_manifest_files(files)
    _add_tree(files, CLIENT_ROOT / "tests", "软件客户端/tests", CLIENT_ROOT, {".py", ".cjs"})
    _add_tree(files, CLIENT_ROOT / "docs", "软件客户端/docs", CLIENT_ROOT, {".md"})

    _add_tree(files, PROJECT_ROOT / "launcher", "launcher", PROJECT_ROOT, {".py"})

    for source in _runtime_python_sources():
        _add_file(
            files,
            source,
            Path("issuegate") / source.relative_to(ISSUEGATE_ROOT),
            ISSUEGATE_ROOT,
        )
    _add_file(
        files,
        ISSUEGATE_ROOT / "resources" / "demo_repository.json",
        "issuegate/resources/demo_repository.json",
        ISSUEGATE_ROOT,
    )
    _add_tree(files, ISSUEGATE_ROOT / "web", "issuegate/web", ISSUEGATE_ROOT, {".html", ".js", ".css"})

    staged_source_prefix = Path("软件客户端/semantic-release/source")
    for source in sorted(ISSUEGATE_ROOT.rglob("*.py")):
        if source.is_symlink() or "__pycache__" in source.parts:
            raise ValueError("IssueGate source contains a symlink or cache path")
        _add_file(
            files,
            source,
            staged_source_prefix / "issuegate" / source.relative_to(ISSUEGATE_ROOT),
            ISSUEGATE_SOURCE_ROOT,
        )
    _add_file(
        files,
        ISSUEGATE_ROOT / "resources" / "demo_repository.json",
        staged_source_prefix / "issuegate/resources/demo_repository.json",
        ISSUEGATE_ROOT,
    )
    _add_tree(
        files,
        ISSUEGATE_ROOT / "web",
        (staged_source_prefix / "issuegate/web").as_posix(),
        ISSUEGATE_ROOT,
        {".html", ".js", ".css"},
    )

    release_fallback = CLIENT_ROOT / "desktop" / "release_portfolio" / "index.html"
    _add_file(files, release_fallback, "portfolio/index.html", CLIENT_ROOT)
    _add_file(
        files,
        release_fallback,
        staged_source_prefix / "portfolio/index.html",
        CLIENT_ROOT,
    )
    return dict(sorted(files.items()))


def _validated_output_paths(output_path: str | Path | None) -> tuple[Path, Path]:
    client_root = CLIENT_ROOT.resolve(strict=True)
    candidate = (
        Path(output_path)
        if output_path is not None
        else CLIENT_ROOT / f"IssueGate-Client-Source-v{_desktop_version()}.zip"
    )
    if not candidate.is_absolute():
        candidate = CLIENT_ROOT / candidate
    archive_path = candidate.resolve(strict=False)
    sidecar_path = archive_path.with_suffix(".json").resolve(strict=False)
    if not _inside(archive_path, client_root) or not _inside(sidecar_path, client_root):
        raise ValueError("archive and metadata output paths must be inside the client directory")
    if archive_path.suffix.casefold() != ".zip" or archive_path == client_root:
        raise ValueError("archive output path must name a .zip file inside the client directory")
    if archive_path.exists() and archive_path.is_dir():
        raise ValueError("archive output path must be a file")
    return archive_path, sidecar_path


def _verify_archive(archive_path: Path, expected_names: list[str]) -> None:
    with zipfile.ZipFile(archive_path) as archive:
        names = archive.namelist()
        if names != expected_names:
            raise ValueError("source archive member list does not match selected files")
        for name in names:
            if _member_name(name) != name:
                raise ValueError("source archive contains an unsafe member path")
        bad_member = archive.testzip()
        if bad_member is not None:
            raise ValueError(f"source archive CRC check failed: {bad_member}")


def _write_metadata(sidecar_path: Path, metadata: dict[str, object]) -> None:
    temporary: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            newline="\n",
            prefix=f".{sidecar_path.stem}.",
            suffix=".tmp",
            dir=sidecar_path.parent,
            delete=False,
        ) as stream:
            temporary = Path(stream.name)
            stream.write(json.dumps(metadata, ensure_ascii=False, indent=2, sort_keys=True))
            stream.write("\n")
        if not _inside(temporary.resolve(strict=True), CLIENT_ROOT.resolve(strict=True)):
            raise ValueError("metadata temporary path escaped the client directory")
        os.replace(temporary, sidecar_path)
    finally:
        if temporary is not None and temporary.exists():
            resolved_temp = temporary.resolve(strict=False)
            if _inside(resolved_temp, CLIENT_ROOT.resolve(strict=True)):
                temporary.unlink()


def build_source_package(output_path: str | Path | None = None) -> dict[str, object]:
    archive_path, sidecar_path = _validated_output_paths(output_path)
    archive_path.parent.mkdir(parents=True, exist_ok=True)
    files = collect_source_files()
    selected_source_paths = {source.resolve(strict=False) for source in files.values()}
    if sidecar_path in selected_source_paths:
        raise ValueError("metadata sidecar would overwrite a selected source file")
    if archive_path in selected_source_paths:
        raise ValueError("archive output would overwrite a selected source file")
    names = list(files)
    temporary: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="wb",
            prefix=f".{archive_path.stem}.",
            suffix=".tmp",
            dir=archive_path.parent,
            delete=False,
        ) as stream:
            temporary = Path(stream.name)
        if not _inside(temporary.resolve(strict=True), CLIENT_ROOT.resolve(strict=True)):
            raise ValueError("archive temporary path escaped the client directory")

        with zipfile.ZipFile(temporary, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
            for archive_name, source in files.items():
                info = zipfile.ZipInfo(archive_name, date_time=FIXED_ZIP_TIME)
                info.compress_type = zipfile.ZIP_DEFLATED
                info.create_system = 0
                info.external_attr = 0
                archive.writestr(info, source.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)

        _verify_archive(temporary, names)
        os.replace(temporary, archive_path)
        temporary = None
    finally:
        if temporary is not None and temporary.exists():
            resolved_temp = temporary.resolve(strict=False)
            if _inside(resolved_temp, CLIENT_ROOT.resolve(strict=True)):
                temporary.unlink()

    digest = hashlib.sha256()
    with archive_path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    metadata: dict[str, object] = {
        "schema_version": 1,
        "app": APP_NAME,
        "version": _desktop_version(),
        "archive": archive_path.name,
        "size_bytes": archive_path.stat().st_size,
        "sha256": digest.hexdigest(),
        "file_count": len(names),
        "files": names,
    }
    _write_metadata(sidecar_path, metadata)
    return metadata


def _desktop_version() -> str:
    build_source = (CLIENT_ROOT / "build.py").read_text(encoding="utf-8")
    tree = ast.parse(build_source, filename=str(CLIENT_ROOT / "build.py"))
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(
            isinstance(target, ast.Name) and target.id == "APP_VERSION" for target in node.targets
        ):
            value = ast.literal_eval(node.value)
            if isinstance(value, str):
                return value
    raise ValueError("build.py does not define a string APP_VERSION")


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build the IssueGate Desktop source ZIP.")
    parser.add_argument("--output", type=Path, help="ZIP output path inside the software-client directory")
    args = parser.parse_args(argv)
    metadata = build_source_package(args.output)
    summary = {key: value for key, value in metadata.items() if key != "files"}
    print(json.dumps(summary, ensure_ascii=True, indent=2, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

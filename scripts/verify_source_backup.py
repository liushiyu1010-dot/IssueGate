"""Verify an IssueGate source backup using its recorded SHA-256 manifest.

Usage from an extracted backup directory::

    python scripts/verify_source_backup.py .

The checker intentionally validates only files listed by CHECKSUMS.sha256 and
refuses paths that escape the backup root. It does not require the original
workspace, Git, Python packages, model weights, or network access.
"""

from __future__ import annotations

import argparse
import hashlib
from pathlib import Path
import sys


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _safe_path(root: Path, relative: str) -> Path:
    candidate = (root / relative).resolve()
    try:
        candidate.relative_to(root)
    except ValueError as exc:
        raise ValueError(f"checksum path escapes backup root: {relative}") from exc
    return candidate


def verify(root: Path) -> int:
    root = root.resolve()
    checksums_path = root / "CHECKSUMS.sha256"
    manifest_path = root / "MANIFEST.txt"
    if not checksums_path.is_file():
        raise FileNotFoundError(checksums_path)
    if not manifest_path.is_file():
        raise FileNotFoundError(manifest_path)

    checksum_entries: list[tuple[str, str]] = []
    for line_number, raw_line in enumerate(
        checksums_path.read_text(encoding="utf-8").splitlines(), start=1
    ):
        if not raw_line.strip():
            continue
        try:
            expected, relative = raw_line.split("  ", 1)
        except ValueError as exc:
            raise ValueError(f"invalid checksum line {line_number}") from exc
        if len(expected) != 64 or any(character not in "0123456789abcdef" for character in expected):
            raise ValueError(f"invalid SHA-256 digest on line {line_number}")
        checksum_entries.append((expected, relative))

    failures: list[str] = []
    for expected, relative in checksum_entries:
        path = _safe_path(root, relative)
        if not path.is_file():
            failures.append(f"missing: {relative}")
            continue
        actual = _sha256(path)
        if actual != expected:
            failures.append(f"mismatch: {relative}")

    if failures:
        for failure in failures:
            print(failure, file=sys.stderr)
        return 1

    manifest_files = {
        line.strip()
        for line in manifest_path.read_text(encoding="utf-8").splitlines()
        if line.strip()
        and not line.startswith("IssueGate complete source backup")
        and not line.startswith("Generated UTC:")
        and not line.startswith("Included files")
    }
    recorded_files = {relative for _, relative in checksum_entries if relative != "MANIFEST.txt"}
    if manifest_files != recorded_files:
        missing = sorted(manifest_files - recorded_files)
        extra = sorted(recorded_files - manifest_files)
        if missing:
            print("manifest entries missing from checksums: " + ", ".join(missing), file=sys.stderr)
        if extra:
            print("checksum entries missing from manifest: " + ", ".join(extra), file=sys.stderr)
        return 1

    print(f"Verified {len(recorded_files)} source files and MANIFEST.txt under {root}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path, nargs="?", default=Path("."))
    args = parser.parse_args(argv)
    try:
        return verify(args.root)
    except (OSError, ValueError) as exc:
        print(f"Backup verification failed: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

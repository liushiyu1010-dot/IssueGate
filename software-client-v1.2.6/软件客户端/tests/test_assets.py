from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path, PurePosixPath


CLIENT_ROOT = Path(__file__).resolve().parents[1]
ASSET_ROOT = CLIENT_ROOT / "assets"
MANIFEST_PATH = ASSET_ROOT / "asset-manifest.json"


def _manifest_records(manifest: dict) -> list[dict]:
    return [*manifest["assets"], *manifest["alternates"]]


def test_runtime_asset_manifest_maps_all_14_local_webp_files() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))

    assert manifest["page_count"] == 13
    assert manifest["primary_asset_count"] == 13
    assert manifest["alternate_asset_count"] == 1

    records = _manifest_records(manifest)
    assert len(records) == 14

    referenced_paths: set[str] = set()
    for record in records:
        relative_path = PurePosixPath(record["webp"])
        assert not relative_path.is_absolute()
        assert ".." not in relative_path.parts
        assert relative_path.suffix == ".webp"

        asset_path = ASSET_ROOT.joinpath(*relative_path.parts)
        assert asset_path.is_file(), f"Missing runtime asset: {relative_path}"
        image = asset_path.read_bytes()
        assert image[:4] == b"RIFF" and image[8:12] == b"WEBP"
        assert hashlib.sha256(image).hexdigest() == record["sha256_webp"]
        referenced_paths.add(relative_path.as_posix())

    shipped_images = {
        path.relative_to(ASSET_ROOT).as_posix()
        for path in ASSET_ROOT.rglob("*")
        if path.is_file() and path.suffix.lower() in {".png", ".webp"}
    }
    png_paths = {record["path"] for record in manifest.get("client_png", [])}
    assert shipped_images == referenced_paths | png_paths
    assert len(referenced_paths) == 14


def test_ui_shell_uses_manifest_bound_runtime_assets_and_approved_theme_tokens() -> None:
    html = (CLIENT_ROOT / "ui" / "index.html").read_text(encoding="utf-8")
    css = (CLIENT_ROOT / "ui" / "styles.css").read_text(encoding="utf-8")
    ui_files = list((CLIENT_ROOT / "ui").rglob("*.js"))
    ui_sources = {path.relative_to(CLIENT_ROOT / "ui").as_posix(): path.read_text(encoding="utf-8") for path in ui_files}
    app = ui_sources["app.js"]
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))

    assert 'href="./styles.css"' in html
    assert 'src="./app.js"' in html
    scripts = re.findall(r"<script\b[^>]*\bsrc=[\"']([^\"']+)[\"']", html)
    assert "./pages/settings.js" in scripts
    assert "./pages/help.js" in scripts
    assert "./pages/assistant.js" in scripts

    manifest_pairs = {(item["page"], item["slot"]) for item in manifest["assets"]}
    referenced_pairs: set[tuple[str, str]] = set()
    for source in ui_sources.values():
        referenced_pairs.update(
            (page, slot)
            for page, slot in re.findall(
                r"(?:C\.)?(?:assetMarkup|emptyState)\(\s*[\"']([^\"']+)[\"']\s*,\s*[\"']([^\"']+)[\"']",
                source,
            )
        )
    settings_source = ui_sources["pages/settings.js"]
    referenced_pairs.update(re.findall(r'page:\s*\"([^\"]+)\"\s*,\s*slot:\s*\"([^\"]+)\"', settings_source))
    assert referenced_pairs, "Page components should bind decorative art to explicit manifest slots"
    assert referenced_pairs <= manifest_pairs, f"Runtime page references without manifest entries: {sorted(referenced_pairs - manifest_pairs)}"

    assert 'fetch("/assets/asset-manifest.json"' in app
    assert 'image.dataset.assetPage' in app and 'image.dataset.assetSlot' in app
    assert "image.src = `/assets/${asset.webp.split(\"/\").map(encodeURIComponent).join(\"/\")}`" in app
    assert "../assets/asset-manifest.json" not in app
    assert not re.search(r"[A-Za-z]:\\", "\n".join(ui_sources.values()))

    for token in ("#F6F5F2", "#FFFFFF", "#202432", "#626A7C", "#655B91", "#F0EDF8", "#E3E5EB"):
        assert token in css
    assert "Segoe UI" in css and "Microsoft YaHei" in css


def test_shipped_asset_tree_excludes_reference_screenshots_and_prompts() -> None:
    files = {
        path.relative_to(ASSET_ROOT).as_posix()
        for path in ASSET_ROOT.rglob("*")
        if path.is_file()
    }
    expected = {
        "asset-manifest.json",
        *[record["webp"] for record in _manifest_records(json.loads(MANIFEST_PATH.read_text(encoding="utf-8")))],
        *[record["path"] for record in json.loads(MANIFEST_PATH.read_text(encoding="utf-8")).get("client_png", [])],
    }

    reference_markers = {"images", "screenshots", "references", "reference_screenshots"}
    reference_material = {
        path
        for path in files
        if any(part.casefold() in reference_markers for part in PurePosixPath(path).parts)
        or any(marker in PurePosixPath(path).name.casefold() for marker in ("reference", "screenshot", "整页", "截图"))
    }
    prompt_material = {
        path
        for path in files
        if "prompt" in path.casefold()
        or "提示词" in path
        or PurePosixPath(path).suffix.casefold() in {".md", ".txt"}
    }

    assert not reference_material, f"Reference screenshots must not ship: {sorted(reference_material)}"
    assert not prompt_material, f"Prompt documents must not ship: {sorted(prompt_material)}"
    assert files == expected


def test_workbench_png_kit_is_shipped_with_alpha_and_manifest_roles() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    png_records = manifest.get("client_png", [])
    expected = {
        "favorites/favorites-hero.png",
        "favorites/group-folder.png",
        "favorites/group-review.png",
        "favorites/favorite-issue.png",
        "favorites/favorite-source.png",
        "favorites/favorite-document.png",
        "workbench/evidence-dossier.png",
        "workbench/archive-empty.png",
        "workbench/github-mark.png",
        *(f"icons/sidebar/0{index}-{name}.png" for index, name in enumerate(
            ("workbench", "history", "favorites", "replay", "billing", "assistant", "settings", "help"), 1
        )),
        "icons/sidebar/09-local.png",
        *(f"icons/detail/{name}.png" for name in (
            "01-link", "02-quick-analysis", "03-deep-analysis", "04-api-key",
            "05-info", "06-guide", "07-arrow-right", "08-chevron-down",
        )),
        "evidence-issue.png",
        "evidence-comments.png",
        "evidence-source.png",
        "evidence-docs.png",
        "replay-hero.png",
        "reasoning-evidence.png",
        "review-checklist.png",
        "reply-draft.png",
        "settings-control-console.png",
        "security-vault.png",
        "icon-model.png",
        "icon-search-resources.png",
        "icon-key.png",
        "icon-link.png",
        "icon-local-data.png",
        "icon-appearance.png",
        "icon-diagnostics.png",
        "icon-security.png",
        "icon-document.png",
        "icon-remove.png",
        "assistant/assistant-window.png",
        "assistant/assistant-chat.png",
        "assistant/snapshot.png",
        "assistant/window-pin.png",
        "assistant/local-shield.png",
    }
    assert expected <= {record["path"] for record in png_records}
    for record in png_records:
        relative = PurePosixPath(record["path"])
        assert not relative.is_absolute() and ".." not in relative.parts
        image_path = ASSET_ROOT.joinpath(*relative.parts)
        assert image_path.is_file(), f"Missing client PNG: {relative}"
        image = image_path.read_bytes()
        assert image[:8] == b"\x89PNG\r\n\x1a\n"
        assert image[25] == 6, "Supplied PNGs must keep RGBA color type"


def test_settings_ui_kit_registers_all_twelve_supplied_rgba_assets() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    settings = {
        record["path"]: record
        for record in manifest["client_png"]
        if record.get("slot", "").startswith("settings-")
    }
    expected = {
        "settings-control-console.png": (2172, 724),
        "security-vault.png": (1536, 1024),
        "icon-model.png": (1254, 1254),
        "icon-search-resources.png": (1254, 1254),
        "icon-key.png": (1254, 1254),
        "icon-link.png": (1254, 1254),
        "icon-local-data.png": (1254, 1254),
        "icon-appearance.png": (1254, 1254),
        "icon-diagnostics.png": (1254, 1254),
        "icon-security.png": (1254, 1254),
        "icon-document.png": (1254, 1254),
        "icon-remove.png": (1254, 1254),
    }

    assert {PurePosixPath(path).name for path in settings} == set(expected)
    for filename, dimensions in expected.items():
        record = next(item for item in settings.values() if PurePosixPath(item["path"]).name == filename)
        image = (ASSET_ROOT / record["path"]).read_bytes()
        assert image[:8] == b"\x89PNG\r\n\x1a\n"
        assert image[16:24] == dimensions[0].to_bytes(4, "big") + dimensions[1].to_bytes(4, "big")
        assert image[25] == 6
        assert record["width"] == dimensions[0]
        assert record["height"] == dimensions[1]
        assert record["alpha"] is True
        assert hashlib.sha256(image).hexdigest() == record["sha256"]


def test_favorites_ui_kit_keeps_all_six_supplied_transparent_assets() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    favorites = {
        record["path"]: record
        for record in manifest["client_png"]
        if record.get("slot", "").startswith("favorites-")
    }
    expected = {
        "favorites/favorites-hero.png",
        "favorites/group-folder.png",
        "favorites/group-review.png",
        "favorites/favorite-issue.png",
        "favorites/favorite-source.png",
        "favorites/favorite-document.png",
    }

    assert set(favorites) == expected
    for relative, record in favorites.items():
        image_path = ASSET_ROOT / relative
        assert image_path.is_file()
        image = image_path.read_bytes()
        assert image[:8] == b"\x89PNG\r\n\x1a\n"
        assert image[25] == 6
        assert hashlib.sha256(image).hexdigest() == record["sha256"]


def test_replay_ui_kit_registers_all_six_supplied_transparent_assets() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    replay = {
        record["slot"]: record
        for record in manifest["client_png"]
        if record.get("slot", "").startswith("replay-")
    }
    expected = {
        "replay-hero": "replay-hero.png",
        "replay-reasoning-evidence": "reasoning-evidence.png",
        "replay-evidence-issue": "evidence-issue.png",
        "replay-evidence-source": "evidence-source.png",
        "replay-review-checklist": "review-checklist.png",
        "replay-reply-draft": "reply-draft.png",
    }

    assert set(replay) == set(expected)
    for slot, filename in expected.items():
        record = replay[slot]
        assert record["path"] == filename
        image = (ASSET_ROOT / filename).read_bytes()
        assert image[:8] == b"\x89PNG\r\n\x1a\n"
        assert image[16:24] == (1254).to_bytes(4, "big") * 2
        assert image[25] == 6
        assert record["width"] == record["height"] == 1254
        assert record["alpha"] is True
        assert hashlib.sha256(image).hexdigest() == record["sha256"]


def test_usage_ui_kit_registers_all_five_supplied_transparent_assets() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    usage = {
        record["path"]: record
        for record in manifest["client_png"]
        if record.get("slot", "").startswith("usage-")
    }
    expected = {
        "usage/cost-estimate.png",
        "usage/empty-ledger.png",
        "usage/input-usage.png",
        "usage/output-usage.png",
        "usage/usage-hero.png",
    }

    assert set(usage) == expected
    for relative, record in usage.items():
        image = (ASSET_ROOT / relative).read_bytes()
        assert image[:8] == b"\x89PNG\r\n\x1a\n"
        assert image[16:24] == (1254).to_bytes(4, "big") * 2
        assert image[25] == 6
        assert record["width"] == record["height"] == 1254
        assert record["alpha"] is True
        assert hashlib.sha256(image).hexdigest() == record["sha256"]

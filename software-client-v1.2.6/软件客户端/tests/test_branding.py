from __future__ import annotations

import hashlib
import json
from pathlib import Path

from PIL import Image


CLIENT_ROOT = Path(__file__).resolve().parents[1]
ASSETS = CLIENT_ROOT / "assets"


def test_client_headers_use_the_supplied_issuegate_wordmark() -> None:
    manifest = json.loads((ASSETS / "asset-manifest.json").read_text(encoding="utf-8"))
    brand_records = {
        record["path"]: record
        for record in manifest.get("client_png", [])
        if record.get("slot", "").startswith("brand-")
    }
    expected = {
        "brand/assets/issuegate-logo-transparent.png": "brand-logo",
        "brand/assets/issuegate-symbol-transparent.png": "brand-symbol",
    }

    assert {path: record["slot"] for path, record in brand_records.items()} == expected
    for relative_path, slot in expected.items():
        shipped = ASSETS / relative_path
        record = brand_records[relative_path]
        assert record["slot"] == slot
        assert shipped.is_file()
        image = shipped.read_bytes()
        assert image[:8] == b"\x89PNG\r\n\x1a\n"
        assert hashlib.sha256(image).hexdigest() == record["sha256"]

    html = (CLIENT_ROOT / "ui" / "index.html").read_text(encoding="utf-8")
    app = (CLIENT_ROOT / "ui" / "app.js").read_text(encoding="utf-8")
    assistant = (CLIENT_ROOT / "ui" / "pages" / "assistant.js").read_text(encoding="utf-8")
    brand_css = (CLIENT_ROOT / "ui" / "brand-assets.css").read_text(encoding="utf-8")
    assert 'href="./brand-assets.css"' in html
    assert 'url("/assets/brand/assets/issuegate-logo-transparent.png")' in brand_css
    assert 'url("/assets/brand/assets/issuegate-symbol-transparent.png")' in brand_css
    assert 'class="ig-brand-logo ig-brand-mask" role="img" aria-label="IssueGate"' in app
    assert assistant.count('class="ig-brand-logo ig-brand-mask" role="img" aria-label="IssueGate"') == 2


def test_windows_and_tray_icons_use_the_supplied_door_mark() -> None:
    spec = (CLIENT_ROOT / "IssueGate Desktop.spec").read_text(encoding="utf-8")
    window_manager = (CLIENT_ROOT / "desktop" / "window_manager.py").read_text(encoding="utf-8")
    icon_path = CLIENT_ROOT / "desktop" / "issuegate.ico"

    assert 'icon=str(CLIENT_ROOT / "desktop" / "issuegate.ico")' in spec
    assert '"issuegate.ico"' in spec
    assert 'Image.open(Path(__file__).resolve().with_name("issuegate.ico"))' in window_manager
    assert icon_path.is_file()
    with Image.open(icon_path) as icon:
        assert {(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)} <= icon.ico.sizes()
        icon_rgba = icon.convert("RGBA")
        assert icon_rgba.getbbox() is not None
        assert icon_rgba.getpixel((0, 0))[3] == 0

"""Build the Windows multi-resolution icon from the approved IssueGate symbol."""

from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageOps


CLIENT_ROOT = Path(__file__).resolve().parents[1]
BRAND_PACKAGE = CLIENT_ROOT / "模板图" / "IssueGate-Brand-Assets" / "IssueGate-Brand-Assets"
MANIFEST = BRAND_PACKAGE / "brand-assets.json"
SYMBOL = BRAND_PACKAGE / "assets" / "issuegate-symbol-transparent.png"
OUTPUT = Path(__file__).resolve().with_name("issuegate.ico")
ICON_SIZES = (16, 24, 32, 48, 64, 128, 256)


def build_icon() -> Path:
    metadata = json.loads(MANIFEST.read_text(encoding="utf-8"))
    viewport = metadata["images"]["assets/issuegate-symbol-transparent.png"]["viewport_box"]
    resampling = getattr(getattr(Image, "Resampling", Image), "LANCZOS")

    with Image.open(SYMBOL) as source:
        symbol = source.crop(tuple(viewport)).convert("RGBA")

    canvas_size = ICON_SIZES[-1]
    visible_size = round(canvas_size * 0.8)
    symbol = ImageOps.contain(symbol, (visible_size, visible_size), method=resampling)
    canvas = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    canvas.alpha_composite(
        symbol,
        ((canvas_size - symbol.width) // 2, (canvas_size - symbol.height) // 2),
    )
    canvas.save(OUTPUT, format="ICO", sizes=[(size, size) for size in ICON_SIZES])
    return OUTPUT


if __name__ == "__main__":
    print(build_icon())

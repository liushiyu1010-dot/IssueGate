from __future__ import annotations

import re
from pathlib import Path


CLIENT_ROOT = Path(__file__).resolve().parents[1]
CSS_PATH = CLIENT_ROOT / "ui" / "styles.css"
WORKBENCH_PATH = CLIENT_ROOT / "ui" / "pages" / "workbench.js"


def _css() -> str:
    return CSS_PATH.read_text(encoding="utf-8")


def test_long_lived_stable_canvas_rules_cover_all_six_window_checks() -> None:
    rules = (CLIENT_ROOT / "AGENTS.md").read_text(encoding="utf-8")
    assert "固定 CSS px 画布" in rules
    assert "普通窗口" in rules
    assert "最大化时" in rules
    for state in ("默认普通窗口", "仅缩小高度", "仅缩小宽度", "同时缩小宽高", "最大化窗口", "恢复默认尺寸"):
        assert state in rules


def test_main_content_remains_a_two_axis_scroll_viewport() -> None:
    css = _css()
    assert re.search(r"\.application \.main-content\s*\{[^}]*overflow:\s*auto", css)
    assert re.search(r"\.application \.main-content\s*\{[^}]*overflow-x:\s*auto", css)
    assert re.search(r"\.application \.main-content\s*\{[^}]*overflow-y:\s*auto", css)


def test_workbench_canvas_fills_maximized_layout_and_stays_fixed_when_windowed() -> None:
    css = _css()
    stable_block = css.split("/* Stable canvas contract:", 1)[1].split("/* Assistant launcher", 1)[0]
    assert re.search(
        r"\.application \.workbench-page\[data-layout\]\s*\{[^}]*width:\s*1624px;[^}]*min-width:\s*1624px;[^}]*max-width:\s*none",
        stable_block,
    )
    assert re.search(
        r"\.application \.workbench-page\[data-layout\] \.workbench-grid\s*\{[^}]*grid-template-columns:\s*940px\s+660px;[^}]*gap:\s*24px",
        stable_block,
    )
    assert re.search(
        r"\.application \.workbench-page\[data-layout\] \.workbench-grid\s*\{[^}]*grid-template-rows:\s*minmax\(660px,\s*auto\)",
        stable_block,
    )
    assert re.search(r"\.application \.workbench-page\[data-layout\] \.mode-picker\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)", stable_block)
    assert re.search(r"\.application \.workbench-page\[data-layout\] \.wb-analysis-flow\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)", stable_block)
    assert re.search(r"\.application \.workbench-page\[data-layout\] \.wb-example-art\s*\{[^}]*width:\s*220px;[^}]*height:\s*136px", stable_block)
    assert re.search(
        r'\.application \.workbench-page\[data-layout="maximized"\]\s*\{[^}]*width:\s*100%;[^}]*min-width:\s*1624px',
        stable_block,
    )
    assert re.search(
        r'\.application \.workbench-page\[data-layout="maximized"\] \.workbench-grid\s*\{[^}]*grid-template-columns:\s*minmax\(940px,\s*940fr\)\s+minmax\(660px,\s*660fr\)',
        stable_block,
    )
    assert re.search(
        r'\.application \.workbench-page\[data-layout="maximized"\] \.recent-panel\s*\{[^}]*grid-template-columns:\s*197px\s+minmax\(1302px,\s*1fr\)',
        stable_block,
    )


def test_stable_canvas_block_has_no_scaling_or_viewport_sizing() -> None:
    css = _css()
    marker = "/* Stable canvas contract:"
    assert marker in css
    stable_block = css.split(marker, 1)[1]
    assert not re.search(r"\bzoom\s*:", stable_block, re.I)
    assert not re.search(r"transform\s*:\s*scale\s*\(", stable_block, re.I)
    assert not re.search(r"\b\d+(?:\.\d+)?(?:vw|vh)\b", stable_block, re.I)
    assert "@media" not in stable_block


def test_workbench_uses_dedicated_art_and_separates_advice_from_final_gate() -> None:
    source = WORKBENCH_PATH.read_text(encoding="utf-8")
    for asset in (
        "/assets/workbench/workbench-evidence-hero.png",
        "/assets/workbench/mode-quick.png",
        "/assets/workbench/mode-deep.png",
        "/assets/workbench/recent-empty.png",
    ):
        assert asset in source
    assert "模型建议" in source
    assert "最终准入" in source
    assert "wb-recent-row" in source
    assert "data-layout=" in source


def test_settings_keeps_its_canvas_and_three_columns_when_the_window_changes() -> None:
    css = _css()
    marker = "/* Stable settings canvas:"
    assert marker in css
    stable_settings = css.split(marker, 1)[1]
    assert re.search(r"\.application \.settings-page\s*\{[^}]*width:\s*1500px;[^}]*min-width:\s*1500px", stable_settings)
    assert re.search(
        r"\.application \.settings-page \.settings-workspace\s*\{[^}]*grid-template-columns:\s*224px\s+minmax\(760px,\s*1fr\)\s+340px;",
        stable_settings,
    )
    assert "grid-template-columns: minmax(0, 1fr);" not in stable_settings
    assert not re.search(r"\bzoom\s*:|transform\s*:\s*scale\s*\(|\b\d+(?:\.\d+)?(?:vw|vh)\b|@media", stable_settings, re.I)

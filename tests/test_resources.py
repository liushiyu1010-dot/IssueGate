from pathlib import Path

from issuegate.resources import load_demo_payload, load_evaluation_cases


def test_packaged_resources_load_independently_of_working_directory(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)

    demo = load_demo_payload()
    cases = load_evaluation_cases()

    assert demo["issue"]["title"]
    assert all(case["cutoff"] and case["gold"]["route"] for case in cases)


def test_deepseek_launcher_and_docs_use_current_default_model():
    root = Path(__file__).resolve().parents[1]
    launcher = (root / "start-deepseek.ps1").read_text(encoding="utf-8-sig")
    env_example = (root / ".env.example").read_text(encoding="utf-8")
    readme = (root / "README.md").read_text(encoding="utf-8")

    assert '$env:OPENAI_MODEL = "deepseek-flash"' in launcher
    assert 'Invoke-RestMethod' in launcher
    assert '/chat/completions' in launcher
    assert 'DeepSeek 模型连接验证成功' in launcher
    assert 'ISSUEGATE_AVAILABLE_MODELS' in launcher
    assert 'response_format' in launcher
    assert 'ConvertFrom-Json' in launcher
    assert "DEEPSEEK_MODEL=deepseek-flash" in env_example
    assert "GET /api/models" in readme
    assert "账号实际可用模型" in readme

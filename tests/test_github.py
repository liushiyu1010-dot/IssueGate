import asyncio

import httpx
import pytest

from issuegate.github import (
    GitHubClient,
    GitHubError,
    GitHubIssueNotFoundError,
    GitHubPullRequestError,
    parse_issue_url,
    validate_repo_path,
)


def test_parse_issue_url():
    assert parse_issue_url("https://github.com/langchain-ai/langgraph/issues/123") == ("langchain-ai", "langgraph", 123)


def test_parse_issue_url_rejects_documentation_placeholder():
    with pytest.raises(ValueError, match="占位示例"):
        parse_issue_url("https://github.com/owner/repo/issues/123")


@pytest.mark.parametrize("url", ["https://example.com/a/b/issues/1", "https://github.com/a/b", "not-a-url"])
def test_parse_issue_url_rejects_invalid_input(url):
    with pytest.raises(ValueError):
        parse_issue_url(url)


@pytest.mark.asyncio
async def test_fetch_issue_maps_github_response():
    def handler(request):
        return httpx.Response(200, json={"number": 3, "title": "Broken", "body": "details", "html_url": "https://github.com/a/b/issues/3", "state": "open", "labels": [{"name": "bug"}], "created_at": "2026-01-02T00:00:00Z"})
    client = GitHubClient(transport=httpx.MockTransport(handler))
    issue = await client.fetch_issue("a", "b", 3)
    assert issue.labels == ["bug"]
    assert issue.owner == "a"


@pytest.mark.asyncio
async def test_fetch_issue_translates_rate_limit():
    client = GitHubClient(transport=httpx.MockTransport(lambda request: httpx.Response(403, headers={"x-ratelimit-remaining": "0"})))
    with pytest.raises(GitHubError, match="限流"):
        await client.fetch_issue("a", "b", 3)


@pytest.mark.asyncio
async def test_fetch_issue_reports_missing_public_issue_as_not_found():
    client = GitHubClient(transport=httpx.MockTransport(lambda request: httpx.Response(404)))

    with pytest.raises(GitHubIssueNotFoundError, match="公开 Issue"):
        await client.fetch_issue("a", "b", 8866)


@pytest.mark.asyncio
async def test_fetch_issue_reports_pull_request_as_wrong_target_type():
    client = GitHubClient(transport=httpx.MockTransport(lambda request: httpx.Response(200, json={
        "number": 8865,
        "title": "PR instead of issue",
        "pull_request": {"url": "https://api.github.com/repos/a/b/pulls/8865"},
    })))

    with pytest.raises(GitHubPullRequestError, match="不是 Issue"):
        await client.fetch_issue("a", "b", 8865)


@pytest.mark.asyncio
async def test_retries_public_request_without_rejected_github_token():
    authorization_headers = []

    def handler(request):
        authorization_headers.append(request.headers.get("authorization"))
        if request.headers.get("authorization"):
            return httpx.Response(401)
        return httpx.Response(200, json={"number": 3, "title": "Broken", "body": "details", "html_url": "https://github.com/a/b/issues/3", "state": "open", "labels": [], "created_at": "2026-01-02T00:00:00Z"})

    client = GitHubClient(token="rejected-token", transport=httpx.MockTransport(handler))
    issue = await client.fetch_issue("a", "b", 3)
    await client.fetch_issue("a", "b", 3)
    await client.close()

    assert issue.title == "Broken"
    assert authorization_headers == ["Bearer rejected-token", None, None]


@pytest.mark.asyncio
async def test_fetch_repository_rejects_private_repository():
    client = GitHubClient(transport=httpx.MockTransport(lambda request: httpx.Response(200, json={"private": True, "default_branch": "main"})))
    with pytest.raises(GitHubError, match="公开仓库"):
        await client.fetch_repository("a", "b")


@pytest.mark.asyncio
async def test_fetch_repository_returns_public_metadata():
    client = GitHubClient(transport=httpx.MockTransport(lambda request: httpx.Response(200, json={"private": False, "default_branch": "main", "html_url": "https://github.com/a/b"})))
    metadata = await client.fetch_repository("a", "b")
    assert metadata["default_branch"] == "main"


@pytest.mark.asyncio
async def test_fetch_markdown_docs_never_sends_token_to_raw_host():
    seen_headers = {}

    def api_handler(request):
        assert request.headers["authorization"] == "Bearer secret-token"
        return httpx.Response(200, json={"tree": [{"type": "blob", "path": "README.md"}]})

    def raw_handler(request):
        seen_headers.update(dict(request.headers))
        return httpx.Response(200, text="# Setup\nRun the installer.")

    client = GitHubClient(
        token="secret-token",
        transport=httpx.MockTransport(api_handler),
        raw_transport=httpx.MockTransport(raw_handler),
    )
    docs = await client.fetch_markdown_docs("acme", "demo")
    await client.close()

    assert len(docs) == 1
    assert "authorization" not in seen_headers


@pytest.mark.asyncio
async def test_fetch_markdown_docs_uses_bounded_concurrency():
    active = 0
    peak = 0

    def api_handler(request):
        return httpx.Response(200, json={"tree": [{"type": "blob", "path": f"docs/{index}.md"} for index in range(10)]})

    async def raw_handler(request):
        nonlocal active, peak
        active += 1
        peak = max(peak, active)
        await asyncio.sleep(0.01)
        active -= 1
        return httpx.Response(200, text="# Guide")

    client = GitHubClient(transport=httpx.MockTransport(api_handler), raw_transport=httpx.MockTransport(raw_handler), raw_concurrency=3)
    docs = await client.fetch_markdown_docs("acme", "demo", limit=10)
    await client.close()

    assert len(docs) == 10
    assert peak == 3


@pytest.mark.parametrize("path", ["../secret", "/etc/passwd", "https://evil.test/x.py", "src/../../x.py", "C:/secret.py"])
def test_rejects_non_repository_paths(path):
    with pytest.raises(ValueError, match="repository-relative"):
        validate_repo_path(path)


@pytest.mark.asyncio
async def test_resolve_sha_and_fetch_code_evidence():
    def api_handler(request):
        if "/commits/" in str(request.url):
            return httpx.Response(200, json={"sha": "abc123"})
        raise AssertionError(str(request.url))

    def raw_handler(request):
        assert str(request.url).endswith("/a/b/abc123/src/store.py")
        return httpx.Response(200, text="def save():\n    return True\n")

    client = GitHubClient(transport=httpx.MockTransport(api_handler), raw_transport=httpx.MockTransport(raw_handler))
    sha = await client.resolve_commit_sha("a", "b", "main")
    item = await client.fetch_code_file("a", "b", "src/store.py", sha)
    await client.close()

    assert sha == "abc123"
    assert item.kind == "code"
    assert item.path == "src/store.py"
    assert item.commit_sha == "abc123"


@pytest.mark.asyncio
async def test_discussion_excludes_comments_after_cutoff():
    payload = [
        {"id": 1, "body": "before", "html_url": "https://github.com/a/b/issues/1#issuecomment-1", "created_at": "2026-01-01T00:00:00Z"},
        {"id": 2, "body": "after", "html_url": "https://github.com/a/b/issues/1#issuecomment-2", "created_at": "2026-03-01T00:00:00Z"},
    ]
    client = GitHubClient(transport=httpx.MockTransport(lambda request: httpx.Response(200, json=payload)))
    items = await client.fetch_issue_discussion("a", "b", 1, cutoff="2026-02-01T00:00:00Z")
    await client.close()
    assert [item.excerpt for item in items] == ["before"]


@pytest.mark.asyncio
async def test_class_name_search_prefers_store_implementation_over_checkpoint_tests():
    paths = ["libs/checkpoint/tests/test_memory.py", "libs/checkpoint/langgraph/store/memory/__init__.py", "libs/langgraph/langgraph/graph/state.py"]
    client = GitHubClient(transport=httpx.MockTransport(lambda r: httpx.Response(200, json={"tree": [{"type": "blob", "path": p} for p in paths]})))
    try:
        found = await client.search_code_paths("langchain-ai", "langgraph", "repo:langchain-ai/langgraph InMemoryStore search offset unindexed", "abc")
        assert found[0] == paths[1]
    finally:
        await client.close()


@pytest.mark.asyncio
async def test_source_excerpt_can_reach_pagination_after_long_preamble():
    content = '"""' + "InMemoryStore search offset example\n" * 400 + '"""\n' + "# header\n" * 1500 + "def paginate():\n    remaining_offset = offset - scored_item_count\n    return items[remaining_offset:]\n"
    client = GitHubClient(raw_transport=httpx.MockTransport(lambda r: httpx.Response(200, text=content)))
    try:
        item = await client.fetch_code_file("a", "b", "store.py", "abc", max_chars=8000, query="offset scored_item_count")
        assert "remaining_offset = offset" in item.excerpt
        assert len(item.excerpt) <= 8000
        assert item.line_start > 1
        assert f"#L{item.line_start}" in str(item.url)
    finally:
        await client.close()


@pytest.mark.asyncio
async def test_source_excerpt_includes_sync_async_callers_of_target():
    prefix = '"""' + 'search offset example\n' * 500 + '"""\n'
    body = "class Store:\n    def batch(self, ops):\n        return self._batch_search(ops)\n    async def abatch(self, ops):\n        return self._batch_search(ops)\n" + "    # filler\n" * 240 + "    def _batch_search(self, op):\n        return op.items[op.offset:op.offset + op.limit]\n"
    client = GitHubClient(raw_transport=httpx.MockTransport(lambda r: httpx.Response(200, text=prefix + body)))
    try:
        item = await client.fetch_code_file("a", "b", "memory.py", "abc", query="search offset")
        assert "async def abatch" in item.excerpt
        assert "def _batch_search" in item.excerpt
        assert len(item.excerpt) <= 8000
    finally:
        await client.close()


@pytest.mark.asyncio
async def test_explicit_method_name_retrieves_async_definition():
    text = "# intro\n" * 1500 + "class Store:\n    def search(self):\n        return self.batch([])\n" + "    # gap\n" * 1500 + "    async def asearch(self):\n        return await self.abatch([])\n"
    client = GitHubClient(raw_transport=httpx.MockTransport(lambda r: httpx.Response(200, text=text)))
    try:
        evidence = await client.fetch_code_file("a", "b", "base.py", "abc", query="asearch")
        assert "async def asearch" in evidence.excerpt
    finally:
        await client.close()

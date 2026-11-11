from __future__ import annotations

import re
import os
from typing import Any

from issuegate.agent import IssueGateAgent
from issuegate.clues import TechnicalClues
from issuegate.deepseek import DeepSeekClient
from issuegate.domain import AnalysisResult, Evidence, Issue
from issuegate.embedding import get_embedding_provider
from issuegate.github import GitHubClient, GitHubError, parse_issue_url
from issuegate.retrieval import HybridRetriever
from issuegate.secrets import deepseek_api_key, github_token
from issuegate.store import EvidenceStore
from issuegate.vectorstore import get_vector_store


def deepseek_settings() -> tuple[str | None, str, str]:
    return (
        deepseek_api_key(),
        os.getenv("DEEPSEEK_MODEL") or os.getenv("OPENAI_MODEL", "deepseek-flash"),
        os.getenv("DEEPSEEK_BASE_URL") or os.getenv("OPENAI_BASE_URL", "https://api.deepseek.com"),
    )


def build_hybrid_retriever(store: EvidenceStore | None = None) -> HybridRetriever:
    store = store or EvidenceStore()
    vector = get_vector_store(store.path)
    embedder = get_embedding_provider()
    if embedder is not None and hasattr(embedder, "start_background_warmup"):
        embedder.start_background_warmup()
    return HybridRetriever(store, vector, embedder)


class GitHubTools:
    def __init__(self, client: GitHubClient, store: EvidenceStore | None = None, retriever: HybridRetriever | None = None):
        self.client = client
        self.store = store or EvidenceStore()
        self.retriever = retriever
        self.repository_metadata: dict[str, Any] = {}

    async def fetch_issue(self, url: str) -> Issue:
        owner, repo, number = parse_issue_url(url)
        self.repository_metadata = await self.client.fetch_repository(owner, repo)
        return await self.client.fetch_issue(owner, repo, number)

    async def search_issues(self, issue: Issue, query: str, methods: tuple[str, ...] = ("hybrid",)) -> list[Evidence]:
        clean = " ".join(re.findall(r"[\w\-]+", query, flags=re.UNICODE)[:8])
        fresh = await self.client.search_issues(issue, clean or issue.title, 5)
        if self.retriever:
            if any(method in {"hybrid", "vector"} for method in methods):
                await self.retriever.index_evidence(fresh)
            else:
                for item in fresh:
                    self.store.upsert(item)
            return await self.retriever.search(issue=issue, query=clean or issue.title, kind="issue", methods=methods, k=5)
        for item in fresh:
            self.store.upsert(item)
        return self.store.search(issue.repository, clean or issue.title, kind="issue", cutoff=issue.created_at, limit=5)

    async def search_docs(self, issue: Issue, query: str, methods: tuple[str, ...] = ("hybrid",)) -> list[Evidence]:
        docs = await self.client.fetch_markdown_docs(issue.owner, issue.repo)
        if self.retriever:
            if any(method in {"hybrid", "vector"} for method in methods):
                await self.retriever.index_evidence(docs)
            else:
                for item in docs:
                    self.store.upsert(item)
            return await self.retriever.search(issue=issue, query=query, kind="document", methods=methods, k=5)
        for item in docs:
            self.store.upsert(item)
        return self.store.search(issue.repository, query, kind="document", cutoff=issue.created_at, limit=5)

    async def search_discussion(self, issue: Issue) -> list[Evidence]:
        return await self.client.fetch_issue_discussion(issue.owner, issue.repo, issue.number, cutoff=issue.created_at, comment_limit=20)

    async def search_code(self, issue: Issue, clues: TechnicalClues, query: str, methods: tuple[str, ...] = ("hybrid",)) -> list[Evidence]:
        default_branch = self.repository_metadata.get("default_branch", "HEAD")
        sha = await self.client.resolve_commit_sha(issue.owner, issue.repo, default_branch)
        modules = re.findall(r"from\s+([a-zA-Z_][\w.]*)\s+import", issue.body)
        search_query = " ".join([query, issue.title, *clues.symbols, *(module.replace(".", "/") for module in modules)])
        # Reserve candidate slots when an explicit path is absent or stale.
        paths = list(dict.fromkeys(clues.paths))[:2]
        candidates = await self.client.search_code_paths(issue.owner, issue.repo, search_query, sha, limit=5)
        paths = list(dict.fromkeys([*paths, *candidates]))[:5]
        result: list[Evidence] = []
        remaining = 30000
        for path in paths[:5]:
            if remaining <= 0:
                break
            try:
                item = await self.client.fetch_code_file(issue.owner, issue.repo, path, sha, max_chars=min(8000, remaining), query=search_query)
            except (GitHubError, ValueError):
                continue
            remaining -= len(item.excerpt)
            self.store.upsert(item)
            result.append(item)
        return result


class DemoTools:
    def __init__(self, payload: dict[str, Any]):
        self.payload = payload

    async def fetch_issue(self, url: str) -> Issue:
        return Issue.model_validate(self.payload["issue"])

    async def search_issues(self, issue: Issue, query: str, methods: tuple[str, ...] = ("hybrid",)) -> list[Evidence]:
        return [Evidence.model_validate(item) for item in self.payload.get("historical_issues", [])]

    async def search_docs(self, issue: Issue, query: str, methods: tuple[str, ...] = ("hybrid",)) -> list[Evidence]:
        return [Evidence.model_validate(item) for item in self.payload.get("documents", [])]


async def analyze_github_issue(
    issue_url: str,
    token: str | None = None,
    *,
    model: str | None = None,
    allowed_models: set[str] | None = None,
) -> AnalysisResult:
    if model is not None and allowed_models is not None and model not in allowed_models:
        raise ValueError("所选模型不在服务端当前可用模型列表中")
    api_key, configured_model, base_url = deepseek_settings()
    deepseek = None
    if api_key:
        deepseek = DeepSeekClient(
            api_key=api_key,
            model=model or configured_model,
            base_url=base_url,
        )
    store = EvidenceStore()
    retriever = build_hybrid_retriever(store)
    # Live 分析走真实 GitHub 抓取 + BGE-M3 + DeepSeek，单 case 常超过 Agent 默认 180s 预算。
    # 这里只调大执行时间预算（可配置），不动 Agent 决策逻辑 / RAG / Guardrail。
    max_elapsed_seconds = float(os.getenv("ISSUEGATE_MAX_ELAPSED_SECONDS", "600"))
    async with GitHubClient(token=token or github_token()) as client:
        return await IssueGateAgent(
            GitHubTools(client, store=store, retriever=retriever),
            deepseek=deepseek,
            max_elapsed_seconds=max_elapsed_seconds,
        ).analyze(issue_url)

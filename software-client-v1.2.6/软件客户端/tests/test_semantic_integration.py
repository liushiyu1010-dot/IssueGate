from __future__ import annotations

import asyncio
from pathlib import Path
import sys

import pytest

CLIENT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(CLIENT / "semantic-release" / "source"))
sys.path.insert(0, str(CLIENT))

from issuegate import embedding, service
from issuegate.domain import Evidence, Issue
from issuegate.retrieval import HybridRetriever
from issuegate.store import EvidenceStore
from issuegate.vectorstore import NumpyVectorStore


def test_hash_ready_does_not_advertise_real_semantics():
    state = embedding.embedding_diagnostics(embedding.HashEmbeddingProvider())
    assert state["semantic_ready"] is False
    assert state["retrieval"] != "BM25 + BGE-M3 (RRF)"


def test_bge_diagnostics_require_encode_readiness():
    class Provider:
        name = "bge-m3"
        is_ready = False
        status = "loading"
        status_details = {"downloaded_bytes": 40, "total_bytes": 100}

    provider = Provider()
    assert embedding.embedding_diagnostics(provider)["semantic_ready"] is False
    provider.status = "ready"
    provider.is_ready = True
    state = embedding.embedding_diagnostics(provider)
    assert state["semantic_ready"] is True
    assert state["downloaded_bytes"] == 40


def test_model_identity_selects_separate_vector_database(tmp_path, monkeypatch):
    class Provider:
        name = "bge-m3"
        index_key = "BAAI/bge-m3:onnx-int8:v1"
        is_ready = True

    opened = []
    provider = Provider()
    monkeypatch.setattr(service, "get_embedding_provider", lambda: provider)
    monkeypatch.setattr(service, "get_vector_store", lambda path: opened.append(path) or NumpyVectorStore())
    store = EvidenceStore(str(tmp_path / "history.db"))
    service.build_hybrid_retriever(store)
    first = opened[-1]
    assert first != store.path
    assert Path(first).parent == tmp_path
    service.build_hybrid_retriever(store)
    assert opened[-1] == first
    provider.index_key = "hash-lexical:v1"
    service.build_hybrid_retriever(store)
    assert opened[-1] != first


@pytest.mark.asyncio
async def test_semantic_failure_keeps_keyword_results_available(tmp_path):
    class BrokenProvider:
        name = "bge-m3"
        is_ready = True

        async def embed(self, texts):
            raise RuntimeError("inference unavailable")

    store = EvidenceStore(str(tmp_path / "fallback.db"))
    item = Evidence(id="doc-1", kind="document", repository="acme/demo", title="Authorization",
                    excerpt="authorization fails after token refresh", url="https://github.com/acme/demo/blob/main/README.md")
    store.upsert(item)
    retriever = HybridRetriever(store, NumpyVectorStore(), BrokenProvider())
    issue = Issue(url="https://github.com/acme/demo/issues/1", repository="acme/demo", owner="acme", repo="demo",
                  number=1, title="authorization", body="authorization fails", state="open")
    hits = await retriever.search(issue=issue, query="authorization", methods=("hybrid",))
    assert [hit.id for hit in hits] == ["doc-1"]
    assert hits[0].retrieval_method == "bm25"


def test_prepare_api_can_retry_without_blocking_model_load(monkeypatch):
    from fastapi.testclient import TestClient
    import issuegate.api as api

    class Provider:
        name = "bge-m3"
        is_ready = False
        status = "failed"
        supports_retry = True
        calls = []

        def start_background_warmup(self, retry=False):
            self.calls.append(retry)
            self.status = "loading"

    provider = Provider()
    monkeypatch.setattr(api, "get_embedding_provider", lambda: provider)
    monkeypatch.setattr(api, "PRODUCTION", False)
    client = TestClient(api.app)
    response = client.post("/api/embedding/prepare", headers={"Origin": "http://testserver"})
    assert response.status_code == 200
    assert provider.calls == [True]
    assert response.json()["status"] == "loading"
    response = client.post("/api/embedding/prepare", headers={"Origin": "https://unrelated.invalid"})
    assert response.status_code == 403


def test_prepare_api_does_not_expose_server_model_controls(monkeypatch):
    from fastapi.testclient import TestClient
    import issuegate.api as api

    monkeypatch.setattr(api, "PRODUCTION", True)
    response = TestClient(api.app).post("/api/embedding/prepare")
    assert response.status_code == 403

import math

import pytest

from issuegate.embedding import EMBEDDING_DIM, BgeM3EmbeddingProvider

pytest.importorskip("sentence_transformers")


def _load():
    provider = BgeM3EmbeddingProvider()
    try:
        provider._load()
    except Exception as exc:  # noqa: BLE001
        pytest.skip(f"BAAI/bge-m3 unavailable: {exc}")
    return provider


@pytest.fixture(scope="session")
def provider():
    return _load()


def _cos(a, b):
    return sum(x * y for x, y in zip(a, b))


async def test_provider_metadata(provider):
    assert provider.name == "bge-m3"
    assert provider.dim == EMBEDDING_DIM == 1024


async def test_embedding_is_unit_normalized(provider):
    vectors = await provider.embed(["导出 CSV 时程序崩溃", "spreadsheet export throws an exception"])
    assert len(vectors) == 2
    for vector in vectors:
        assert len(vector) == 1024
        assert abs(math.sqrt(sum(x * x for x in vector)) - 1.0) < 1e-4


async def test_cross_lingual_semantics(provider):
    a, b, c = await provider.embed([
        "导出 CSV 时程序崩溃",
        "spreadsheet export throws an exception",
        "修改登录页面颜色",
    ])
    assert _cos(a, b) > _cos(a, c)


async def test_code_semantic_retrieval(provider):
    query = (await provider.embed(["登录请求经常超时"]))[0]
    auth = (await provider.embed(["auth_timeout_handler"]))[0]
    image = (await provider.embed(["image_resize"]))[0]
    csv = (await provider.embed(["csv_export"]))[0]
    assert _cos(query, auth) > _cos(query, image)
    assert _cos(query, auth) > _cos(query, csv)


async def test_batch_embedding_shape(provider):
    vectors = await provider.embed(["hello", "world", "hello world"])
    assert len(vectors) == 3
    assert all(len(vector) == 1024 for vector in vectors)

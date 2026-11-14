from __future__ import annotations

import asyncio
import hashlib
import importlib.util
import sys
import tempfile
import threading
import time
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest


CLIENT_ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = CLIENT_ROOT / "semantic-release/source/issuegate/embedding_onnx.py"


@pytest.fixture
def module(monkeypatch):
    assert MODULE_PATH.is_file(), "The ONNX embedding provider has not been implemented"
    monkeypatch.syspath_prepend(str(CLIENT_ROOT / "semantic-release/source"))
    spec = importlib.util.spec_from_file_location("issuegate.embedding_onnx_test", MODULE_PATH)
    loaded = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(loaded)
    return loaded


@pytest.fixture
def workdir(monkeypatch):
    base = CLIENT_ROOT / ".tmp-tests"
    base.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="onnx-provider-", dir=base) as directory:
        path = Path(directory).resolve()
        assert path.is_relative_to(CLIENT_ROOT)
        monkeypatch.setenv("ISSUEGATE_DATA_DIR", str(path / "data"))
        monkeypatch.delenv("ISSUEGATE_BGE_MODEL_DIR", raising=False)
        yield path


@pytest.fixture
def payloads(module, monkeypatch):
    payloads = {
        "onnx/model_quantized.onnx": b"verified-model-fixture",
        "tokenizer.json": b"verified-tokenizer-fixture",
    }
    monkeypatch.setattr(module, "MODEL_FILES", {
        name: {"size": len(data), "sha256": hashlib.sha256(data).hexdigest()}
        for name, data in payloads.items()
    })
    return payloads


def prepare_files(path, payloads):
    for name, data in payloads.items():
        target = path / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)


@pytest.fixture
def backend(monkeypatch):
    state = SimpleNamespace(
        sessions=[], session_paths=[], calls=[], tokenizers=[], active=0, max_active=0,
    )

    class Tokenizer:
        @classmethod
        def from_file(cls, path):
            instance = cls()
            state.tokenizers.append(instance)
            return instance

        def enable_truncation(self, **kwargs):
            self.truncation = kwargs

        def enable_padding(self, **kwargs):
            self.padding = kwargs

        def encode_batch(self, texts):
            return [SimpleNamespace(ids=[0, len(text), 2], attention_mask=[1, 1, 1], type_ids=[0, 0, 0]) for text in texts]

    class Session:
        def __init__(self, path, sess_options=None, providers=None):
            assert providers == ["CPUExecutionProvider"]
            assert Path(path).is_file()
            state.session_paths.append(Path(path))
            state.sessions.append(self)

        def get_inputs(self):
            return [SimpleNamespace(name=name) for name in ("input_ids", "attention_mask")]

        def get_outputs(self):
            return [SimpleNamespace(name="last_hidden_state", shape=["batch", "sequence", 1024])]

        def run(self, output_names, inputs):
            assert output_names == ["last_hidden_state"]
            assert inputs["input_ids"].dtype == np.int64
            assert inputs["attention_mask"].dtype == np.int64
            state.active += 1
            state.max_active = max(state.max_active, state.active)
            try:
                time.sleep(0.005)
                state.calls.append(inputs["input_ids"].copy())
                output = np.full((*inputs["input_ids"].shape, 1024), 99, dtype=np.float32)
                output[:, 0, :] = 0
                output[:, 0, :2] = [3, 4]
                return [output]
            finally:
                state.active -= 1

    runtime = SimpleNamespace(
        InferenceSession=Session,
        SessionOptions=SimpleNamespace,
        GraphOptimizationLevel=SimpleNamespace(ORT_ENABLE_ALL=99),
        ExecutionMode=SimpleNamespace(ORT_SEQUENTIAL=0),
    )
    monkeypatch.setitem(sys.modules, "onnxruntime", runtime)
    monkeypatch.setitem(sys.modules, "tokenizers", SimpleNamespace(Tokenizer=Tokenizer))
    return state


def install_http(monkeypatch, module, payloads, *, corrupt=False, delay=0, on_chunk=None):
    calls = []
    progress = []
    guard = threading.Lock()

    class Response:
        status_code = 200

        def __init__(self, url):
            self.name = next(name for name in payloads if url.endswith("/" + name))

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def iter_bytes(self, chunk_size):
            data = payloads[self.name]
            if corrupt:
                data = b"x" * len(data)
            if delay:
                time.sleep(delay)
            yield data[:3]
            if on_chunk:
                on_chunk()
            progress.append(True)
            yield data[3:]

    class Client:
        def __init__(self, **kwargs):
            assert kwargs["follow_redirects"] is True
            assert kwargs["timeout"].connect <= 15
            assert kwargs["timeout"].read <= 30

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def stream(self, method, url):
            assert method == "GET"
            assert f"/{module.MODEL_REVISION}/" in url
            with guard:
                calls.append(url)
            return Response(url)

    monkeypatch.setattr(module.httpx, "Client", Client)
    return calls, progress


def test_model_manifest_is_pinned(module):
    assert module.MODEL_REPO == "Xenova/bge-m3"
    assert module.MODEL_REVISION == "4de13258303883538bd53b696b452bf8099f0858"
    assert module.MODEL_FILES == {
        "onnx/model_quantized.onnx": {
            "size": 569694530,
            "sha256": "0826f8c1ab9edf1801db86c61919d4d108e8bfc0b809ec823ad366882ff0b77d",
        },
        "tokenizer.json": {
            "size": 17082821,
            "sha256": "6710678b12670bc442b99edc952c4d996ae309a7020c1fa0096dd245c2faf790",
        },
    }
    provider = module.BgeM3OnnxEmbeddingProvider()
    assert provider.supports_retry is True
    assert provider.name == "bge-m3"
    assert provider.dim == 1024
    assert module.MODEL_REVISION in provider.index_key
    assert "int8" in provider.index_key and "cls" in provider.index_key
    assert provider.status_details["total_bytes"] == 586777351


def test_embedding_factory_resolves_onnx_provider(module, workdir, monkeypatch):
    source = CLIENT_ROOT / "semantic-release/source/issuegate/embedding.py"
    monkeypatch.syspath_prepend(str(source.parent.parent))
    monkeypatch.setenv("ISSUEGATE_EMBEDDING", "onnx")
    monkeypatch.setitem(sys.modules, "issuegate.embedding_onnx", module)
    spec = importlib.util.spec_from_file_location("issuegate.embedding_factory_test", source)
    factory = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(factory)
    monkeypatch.setattr(factory, "_PROVIDER_CACHE", {})

    provider = factory.get_embedding_provider()

    assert isinstance(provider, module.OnnxBgeM3EmbeddingProvider)
    assert provider.status == "not_ready"
    assert factory.get_embedding_provider() is provider
    assert factory.embedding_diagnostics(provider)["provider"] == "bge-m3"


def test_empty_embed_is_lazy(module, workdir):
    provider = module.BgeM3OnnxEmbeddingProvider()
    assert asyncio.run(provider.embed([])) == []
    assert provider.status == "not_ready"
    assert not provider.is_ready
    assert not (workdir / "data").exists()


def test_prepared_directory_is_read_only_and_uses_cls_pooling(module, workdir, payloads, backend, monkeypatch):
    root = workdir / "prepared"
    prepare_files(root, payloads)
    before = {path.relative_to(root): path.read_bytes() for path in root.rglob("*") if path.is_file()}
    monkeypatch.setenv("ISSUEGATE_BGE_MODEL_DIR", str(root))
    provider = module.BgeM3OnnxEmbeddingProvider(batch_size=2)
    result = asyncio.run(provider.embed(["one", "two", "three"]))
    assert len(result) == 3 and all(len(row) == 1024 for row in result)
    assert np.allclose(result[0][:2], [0.6, 0.8])
    assert np.allclose(result[0][2:], 0)
    assert len(backend.sessions) == 1
    assert [len(call) for call in backend.calls] == [2, 1]
    assert backend.tokenizers[0].truncation["max_length"] == 512
    assert backend.tokenizers[0].padding["pad_id"] == 1
    assert backend.tokenizers[0].padding["pad_token"] == "<pad>"
    assert provider.is_ready and provider.status == "ready"
    assert provider.status_details["error"] is None
    assert provider.status_details["downloaded_bytes"] == sum(map(len, payloads.values()))
    after = {path.relative_to(root): path.read_bytes() for path in root.rglob("*") if path.is_file()}
    assert after == before
    assert not (workdir / "data").exists()


def test_packaged_model_cache_precedes_download_and_is_read_only(
    module, workdir, payloads, backend, monkeypatch,
):
    bundle_root = workdir / "bundle"
    model_root = bundle_root / "model-cache"
    prepare_files(model_root, payloads)
    before = {
        path.relative_to(model_root): path.read_bytes()
        for path in model_root.rglob("*")
        if path.is_file()
    }
    monkeypatch.delenv("ISSUEGATE_BGE_MODEL_DIR", raising=False)
    monkeypatch.setattr(sys, "_MEIPASS", str(bundle_root), raising=False)
    calls, _ = install_http(monkeypatch, module, payloads)

    provider = module.BgeM3OnnxEmbeddingProvider()
    result = asyncio.run(provider.embed(["packaged model"]))

    assert len(result) == 1 and len(result[0]) == 1024
    assert calls == []
    assert backend.session_paths == [model_root / "onnx/model_quantized.onnx"]
    after = {
        path.relative_to(model_root): path.read_bytes()
        for path in model_root.rglob("*")
        if path.is_file()
    }
    assert after == before
    assert not (workdir / "data").exists()


@pytest.mark.parametrize("broken_file", ["onnx/model_quantized.onnx", "tokenizer.json"])
def test_missing_or_corrupt_packaged_model_fails_without_network(
    module, workdir, payloads, backend, monkeypatch, broken_file,
):
    bundle_root = workdir / "bundle"
    model_root = bundle_root / "model-cache"
    prepare_files(model_root, payloads)
    if broken_file == "tokenizer.json":
        (model_root / broken_file).write_bytes(b"tampered")
    else:
        (model_root / broken_file).unlink()
    monkeypatch.delenv("ISSUEGATE_BGE_MODEL_DIR", raising=False)
    monkeypatch.setattr(sys, "_MEIPASS", str(bundle_root), raising=False)
    calls, _ = install_http(monkeypatch, module, payloads)

    provider = module.BgeM3OnnxEmbeddingProvider()
    asyncio.run(provider.warmup())

    assert provider.status == "failed" and not provider.is_ready
    assert calls == []
    assert not list(model_root.rglob("*.part"))
    assert not (workdir / "data").exists()


def test_download_is_pinned_atomic_and_cache_is_reused(module, workdir, payloads, backend, monkeypatch):
    calls, progress = install_http(monkeypatch, module, payloads)
    provider = module.BgeM3OnnxEmbeddingProvider()
    asyncio.run(provider.warmup())
    assert provider.is_ready
    assert len(calls) == 2 and len(progress) == 2
    root = workdir / "data/models/bge-m3-onnx-int8" / module.MODEL_REVISION
    assert {name: (root / name).read_bytes() for name in payloads} == payloads
    assert not list(root.rglob("*.part"))
    second = module.BgeM3OnnxEmbeddingProvider()
    asyncio.run(second.warmup())
    assert second.is_ready and len(calls) == 2


def test_download_progress_updates_for_each_received_chunk(module, workdir, payloads, backend, monkeypatch):
    provider = module.BgeM3OnnxEmbeddingProvider()
    samples = []
    calls, _ = install_http(
        monkeypatch,
        module,
        payloads,
        on_chunk=lambda: samples.append((provider.status, provider.status_details["downloaded_bytes"])),
    )

    asyncio.run(provider.warmup())

    assert len(calls) == 2
    assert samples == [
        ("downloading", 3),
        ("downloading", len(payloads["onnx/model_quantized.onnx"]) + 3),
    ]
    assert provider.status_details["downloaded_bytes"] == provider.status_details["total_bytes"]


def test_failed_integrity_can_be_retried_explicitly(module, workdir, payloads, backend, monkeypatch):
    calls, _ = install_http(monkeypatch, module, payloads, corrupt=True)
    provider = module.BgeM3OnnxEmbeddingProvider()

    async def exercise():
        await provider.start_background_warmup()
        assert provider.status == "failed" and not provider.is_ready
        assert "SHA256" in provider.status_details["error"]
        await provider.start_background_warmup()
        assert len(calls) == 1
        retry_calls, _ = install_http(monkeypatch, module, payloads)
        await provider.start_background_warmup(retry=True)
        assert len(retry_calls) == 2

    asyncio.run(exercise())
    assert provider.is_ready
    assert provider.status_details["error"] is None
    assert not list((workdir / "data").rglob("*.part"))


def test_bad_prepared_files_fail_without_network_or_writes(module, workdir, payloads, backend, monkeypatch):
    root = workdir / "prepared"
    prepare_files(root, payloads)
    (root / "tokenizer.json").write_bytes(b"broken")
    monkeypatch.setenv("ISSUEGATE_BGE_MODEL_DIR", str(root))
    calls, _ = install_http(monkeypatch, module, payloads)
    provider = module.BgeM3OnnxEmbeddingProvider()
    asyncio.run(provider.warmup())
    assert provider.status == "failed" and not provider.is_ready
    assert provider.status_details["error"]
    assert calls == []
    assert (root / "tokenizer.json").read_bytes() == b"broken"
    assert not list(root.rglob("*.part"))
    assert not (root / ".download.lock").exists()
    assert not (workdir / "data").exists()


def test_missing_runtime_fails_before_downloading(module, workdir, payloads, backend, monkeypatch):
    monkeypatch.setitem(sys.modules, "onnxruntime", None)
    calls, _ = install_http(monkeypatch, module, payloads)
    provider = module.BgeM3OnnxEmbeddingProvider()
    asyncio.run(provider.warmup())
    assert provider.status == "failed" and not provider.is_ready
    assert calls == []


def test_two_providers_share_the_download_lock(module, workdir, payloads, backend, monkeypatch):
    calls, _ = install_http(monkeypatch, module, payloads, delay=0.04)
    first = module.BgeM3OnnxEmbeddingProvider()
    second = module.BgeM3OnnxEmbeddingProvider()

    async def exercise():
        await asyncio.gather(first.warmup(), second.warmup())

    asyncio.run(exercise())
    assert first.is_ready and second.is_ready
    assert len(calls) == 2


def test_concurrent_embeds_load_once_and_serialize_inference(module, workdir, payloads, backend, monkeypatch):
    root = workdir / "prepared"
    prepare_files(root, payloads)
    monkeypatch.setenv("ISSUEGATE_BGE_MODEL_DIR", str(root))
    provider = module.BgeM3OnnxEmbeddingProvider()

    async def exercise():
        return await asyncio.gather(*(provider.embed([str(index)]) for index in range(4)))

    results = asyncio.run(exercise())
    assert len(results) == 4
    assert len(backend.sessions) == 1
    assert backend.max_active == 1


def test_nonfinite_output_never_becomes_ready(module, workdir, payloads, backend, monkeypatch):
    root = workdir / "prepared"
    prepare_files(root, payloads)
    monkeypatch.setenv("ISSUEGATE_BGE_MODEL_DIR", str(root))
    provider = module.BgeM3OnnxEmbeddingProvider()
    real_session = sys.modules["onnxruntime"].InferenceSession

    class BrokenSession(real_session):
        def run(self, *args):
            return [np.full((1, 3, 1024), np.nan, dtype=np.float32)]

    monkeypatch.setattr(sys.modules["onnxruntime"], "InferenceSession", BrokenSession)
    asyncio.run(provider.warmup())
    assert not provider.is_ready
    assert provider.status == "failed"


def test_truncation_configuration_changes_index_space(module):
    normal = module.BgeM3OnnxEmbeddingProvider(max_length=512)
    shorter = module.BgeM3OnnxEmbeddingProvider(max_length=256)
    assert normal.index_key != shorter.index_key

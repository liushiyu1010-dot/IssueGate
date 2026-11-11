import os

import pytest

from launcher import key_store


@pytest.mark.skipif(os.name != "nt", reason="IssueGate launcher stores keys with Windows DPAPI")
def test_remembered_key_is_encrypted_and_can_be_forgotten(tmp_path, monkeypatch):
    path = tmp_path / "api-key.bin"
    monkeypatch.setattr(key_store, "_key_path", lambda: path)
    test_key = "safe-fixture-key-123"

    key_store.save_key(test_key)

    assert test_key.encode() not in path.read_bytes()
    assert key_store.load_key() == test_key
    key_store.clear_saved_key()
    assert key_store.load_key() is None

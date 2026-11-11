"""Optional API-key persistence protected with the current Windows account."""

from __future__ import annotations

import ctypes
from ctypes import wintypes
import os
from pathlib import Path


def _key_path() -> Path:
    root = Path(os.getenv("LOCALAPPDATA", Path.home() / "AppData" / "Local"))
    return root / "IssueGate" / "api-key.bin"


class _DataBlob(ctypes.Structure):
    _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_ubyte))]


def _crypt(data: bytes, protect: bool) -> bytes:
    if os.name != "nt":
        raise OSError("Encrypted key storage is available on Windows only.")

    input_buffer = ctypes.create_string_buffer(data)
    input_blob = _DataBlob(len(data), ctypes.cast(input_buffer, ctypes.POINTER(ctypes.c_ubyte)))
    output_blob = _DataBlob()
    library = ctypes.WinDLL("crypt32", use_last_error=True)
    local_free = ctypes.WinDLL("kernel32", use_last_error=True).LocalFree
    local_free.argtypes = [ctypes.c_void_p]
    if protect:
        operation = library.CryptProtectData
        operation.argtypes = [ctypes.POINTER(_DataBlob), wintypes.LPCWSTR, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(_DataBlob)]
        operation.restype = wintypes.BOOL
        succeeded = operation(ctypes.byref(input_blob), "IssueGate", None, None, None, 1, ctypes.byref(output_blob))
    else:
        operation = library.CryptUnprotectData
        operation.argtypes = [ctypes.POINTER(_DataBlob), ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(_DataBlob)]
        operation.restype = wintypes.BOOL
        succeeded = operation(ctypes.byref(input_blob), None, None, None, None, 1, ctypes.byref(output_blob))
    if not succeeded:
        raise OSError("Windows could not access the encrypted local key.")
    try:
        return ctypes.string_at(output_blob.pbData, output_blob.cbData)
    finally:
        local_free(output_blob.pbData)


def has_saved_key() -> bool:
    return _key_path().is_file()


def load_key() -> str | None:
    path = _key_path()
    if not path.is_file():
        return None
    try:
        return _crypt(path.read_bytes(), protect=False).decode("utf-8")
    except (OSError, UnicodeError):
        return None


def save_key(api_key: str) -> None:
    if not api_key:
        return
    path = _key_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_bytes(_crypt(api_key.encode("utf-8"), protect=True))
    os.replace(temporary, path)


def clear_saved_key() -> None:
    try:
        _key_path().unlink()
    except FileNotFoundError:
        pass

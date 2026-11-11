"""Start or reuse the local IssueGate website without taking over other apps."""

from __future__ import annotations

from dataclasses import dataclass
import json
import os
from pathlib import Path
import socket
import subprocess
import time
from urllib.error import URLError
from urllib.request import urlopen


FIRST_PORT = 8000
LAST_PORT = 8015


@dataclass
class SiteSession:
    url: str
    process: subprocess.Popen | None
    reused: bool


def is_compatible_site(port: int) -> bool:
    """Only reuse a server that positively identifies the current portfolio."""
    try:
        with urlopen(f"http://127.0.0.1:{port}/api/launcher-info", timeout=0.35) as response:
            identity = json.loads(response.read().decode("utf-8"))
        if not isinstance(identity, dict):
            return False
        return (
            identity.get("service") == "IssueGate"
            and identity.get("interface") == "portfolio"
            and identity.get("version") == "1"
            and identity.get("key_policy") == "launcher_explicit_only"
        )
    except (OSError, URLError, ValueError, json.JSONDecodeError):
        return False


def is_port_available(port: int) -> bool:
    with socket.socket() as listener:
        try:
            listener.bind(("127.0.0.1", port))
        except OSError:
            return False
        return True


def find_site_port(
    *, first_port: int, last_port: int, is_compatible, is_available
) -> tuple[int, bool]:
    ports = range(first_port, last_port + 1)
    for port in ports:
        if is_compatible(port):
            return port, True
    for port in ports:
        if is_available(port):
            return port, False
    raise RuntimeError("本机可用端口已满，请关闭不使用的本地服务后再试。")


def start_site(
    *,
    project_root: Path,
    python_exe: Path,
    log_path: Path,
    api_key: str = "",
    first_port: int = FIRST_PORT,
    last_port: int = LAST_PORT,
    timeout: float = 35,
) -> SiteSession:
    """Run the combined FastAPI + portfolio app, or reuse this app if present."""
    port, reused = find_site_port(
        first_port=first_port,
        last_port=last_port,
        is_compatible=is_compatible_site,
        is_available=is_port_available,
    )
    url = f"http://127.0.0.1:{port}/"
    if reused:
        return SiteSession(url=url, process=None, reused=True)

    child_env = os.environ.copy()
    child_env.pop("DEEPSEEK_API_KEY", None)
    child_env.pop("OPENAI_API_KEY", None)
    child_env["ISSUEGATE_DISABLE_DEEPSEEK_SECRET_FILE"] = "1"
    if api_key:
        child_env["DEEPSEEK_API_KEY"] = api_key
        child_env["OPENAI_API_KEY"] = api_key
    child_env.setdefault("DEEPSEEK_MODEL", "deepseek-flash")
    child_env.setdefault("OPENAI_MODEL", "deepseek-flash")
    child_env.setdefault("DEEPSEEK_BASE_URL", "https://api.deepseek.com")
    child_env.setdefault("OPENAI_BASE_URL", "https://api.deepseek.com")
    log_path.parent.mkdir(parents=True, exist_ok=True)

    try:
        with log_path.open("ab") as log:
            process = subprocess.Popen(
                [str(python_exe), "-m", "uvicorn", "issuegate.api:app", "--host", "127.0.0.1", "--port", str(port)],
                cwd=project_root,
                env=child_env,
                stdin=subprocess.DEVNULL,
                stdout=log,
                stderr=subprocess.STDOUT,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
    except OSError as exc:
        raise RuntimeError("IssueGate 无法启动。请检查 Python 是否可用，然后重新打开启动器。") from exc

    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if is_compatible_site(port):
            return SiteSession(url=url, process=process, reused=False)
        if process.poll() is not None:
            break
        time.sleep(0.25)

    stop_owned_site(process)
    raise RuntimeError("IssueGate 启动超时或服务未就绪。请关闭并重试；如果仍失败，请联系维护者并提供本机诊断日志。")


def stop_owned_site(process: subprocess.Popen | None, timeout: float = 5) -> None:
    """Stop only the exact child process created by this launcher."""
    if process is None or process.poll() is not None:
        return
    process.terminate()
    try:
        process.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait(timeout=timeout)

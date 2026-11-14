# GitHub Release v1.2.6 source snapshot

This ZIP is an auditable snapshot of the latest IssueGate website and API worktree at publication time. It includes the Python runtime source, website assets, tests, Docker and Render configuration, and `.env.example` with blank secret placeholders.

## Locked environment

The root `requirements-lock.txt` pins the complete Python 3.12 dependency set compiled from `requirements.txt`, `软件客户端/requirements-desktop.txt`, and `软件客户端/requirements-dev.txt`. Create an environment with `python -m venv .venv`, then run `.venv\Scripts\python.exe -m pip install -r requirements-lock.txt` on Windows or `.venv/bin/python -m pip install -r requirements-lock.txt` on Linux/macOS. The production Dockerfile uses the runtime-only `requirements.txt` manifest.

Copy `.env.example` to `.env` and enter credentials only in your private local or server environment. The archive contains no populated credentials, user database, model weights, Python cache, or local virtual environment. BGE-M3 weights are provided by the IssueGate server at runtime.

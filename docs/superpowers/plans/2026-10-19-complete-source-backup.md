# IssueGate Complete Source Backup Implementation Plan

**Goal:** Produce a self-contained, maintainable source backup of the latest IssueGate web and analysis service so another PC can run, update, test, and deploy the full feature set, including semantic analysis and BGE-M3 support.

**Architecture:** Build a reproducible backup from the current workspace using an explicit source manifest. Include the latest `portfolio/` web app, the complete `issuegate/` FastAPI and retrieval/embedding implementation, desktop/launcher and maintenance scripts, deployment configuration, tests, documentation, and source assets. Exclude machine-local environments, secrets, databases, caches, generated releases, logs, model weights, and visual QA scratch files. Generate a manifest and SHA-256 checksums alongside a ZIP.

**Tech Stack:** Python 3.11+, FastAPI/Uvicorn, SentenceTransformers BGE-M3, SQLite/SQLite-vec, BM25/hybrid retrieval, vanilla HTML/CSS/JavaScript portfolio, Docker/Render, pytest and Node contract tests.

---

### Task 1: Define the backup contract

**Files:**
- Create: `docs/superpowers/plans/2026-10-19-complete-source-backup.md`
- Create: `docs/SOURCE_BACKUP.md`
- Create: `docs/MAINTENANCE.md`
- Create: `docs/DEPLOYMENT_CHECKLIST.md`

- [ ] Record included runtime directories and top-level deployment files.
- [ ] Record excluded machine-local/generated/sensitive paths and why they are excluded.
- [ ] Document Windows, Linux/macOS, Docker, Git update, BGE-M3 model download, secrets, persistence, and production health checks.

### Task 2: Add a reproducible source packager

**Files:**
- Create: `scripts/create_source_backup.py`

- [ ] Copy the explicit allowlist of web, backend, launcher, scripts, tests, docs, desktop source, assets, and deployment files into a dated output directory.
- [ ] Apply exclusions for `.venv`, caches, databases, logs, generated distributions, secrets, and model weights.
- [ ] Generate `MANIFEST.txt`, `CHECKSUMS.sha256`, `BACKUP_METADATA.json`, and a ZIP with deterministic relative paths.
- [ ] Fail when required files such as the new logo, embedding provider, retrieval code, Dockerfile, or tests are absent.

### Task 3: Write portable maintenance/deployment documentation

**Files:**
- Modify: `README.md`
- Create: `docs/SOURCE_BACKUP.md`
- Create: `docs/MAINTENANCE.md`
- Create: `docs/DEPLOYMENT_CHECKLIST.md`

- [ ] Explain fresh checkout/ZIP setup, `.env` creation, API/UI startup, tests, Git pull workflow, Docker deployment, Render deployment, data persistence, and BGE-M3 first-run download.
- [ ] Make clear that tokens are supplied through environment variables and are never bundled.

### Task 4: Build and verify the backup

**Files:**
- Create: `artifacts/IssueGate-source-backup-2026-10-19/`
- Create: `artifacts/IssueGate-source-backup-2026-10-19.zip`

- [ ] Run the packager without mutating source files.
- [ ] Verify ZIP extraction, manifest/checksum integrity, required files, exclusion rules, Python compile, focused pytest, Node portfolio checks, FastAPI health/embedding/home routes, and latest-logo references.
- [ ] Report the exact local links, GitHub link, commands for another PC, and validation results.

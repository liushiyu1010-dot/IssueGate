# Signed Desktop Release Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use $superpower-executing-plans to implement this plan task-by-task with verification checkpoints.

**Goal:** Produce a new Windows desktop release whose executable payload is trusted by Windows Smart App Control for public users, then publish the verified package without changing the client UI.

**Architecture:** Keep the existing V1.2.5 client source and task API behavior. Add a release-only signing step after PyInstaller produces the directory distribution and before the ZIP is created; sign every executable payload, verify each signature, then package the signed directory. A trusted CA certificate or Microsoft Artifact Signing identity is required; a self-signed certificate is explicitly rejected because it will not be trusted on other users' computers.

**Tech Stack:** Existing PyInstaller/portable directory build, Windows Authenticode, SHA-256, RFC 3161 timestamp, PowerShell verification, ZIP release audit.

---

### Task 1: Obtain a public signing identity

**Files:**
- Read-only input: Windows certificate store or a Microsoft Artifact Signing configuration supplied by the owner.
- No certificate or private key is written into the client source tree or release archive.

- [ ] Select one supported identity: Microsoft Artifact Signing, or a CA-issued OV/EV Authenticode certificate available through a secure certificate store/PFX process.
- [ ] Confirm the identity can sign PE files with SHA-256 and a trusted timestamp.
- [ ] Do not use a self-signed certificate for the public release.

### Task 2: Add a release signing gate inside the client directory

**Files:**
- Create: `tools/sign_release.ps1`
- Create: `tools/verify_release_signatures.ps1`
- Modify: `build.py` only where needed to call signing before `create_release_archive`.

- [ ] Make the signing script enumerate `.exe`, `.dll`, `.ocx`, and `.pyd` files under the staged release directory.
- [ ] Sign each file with SHA-256 and a trusted RFC 3161 timestamp, failing if the signing command or certificate is unavailable.
- [ ] Make the verification script fail unless every executable payload has `Status = Valid` and a non-empty signer subject.
- [ ] Keep credentials out of command-line logs, source files, ZIP files, and manifests.

### Task 3: Build a new version without changing the UI

**Files:**
- Modify: `build.py` version/release metadata only.
- Create: `dist/IssueGate Desktop v1.2.6/` and `dist/IssueGate Desktop v1.2.6.zip`.

- [ ] Build from the existing V1.2.5-compatible source and preserve the task API proxy and all existing UI assets.
- [ ] Sign the staged release before creating the ZIP.
- [ ] Regenerate the release manifest and SHA-256 sidecar after signing.
- [ ] Preserve `dist/IssueGate Desktop v1.2.2/` and all prior releases.

### Task 4: Verify and publish

**Files:**
- Create only within the client directory: final ZIP, SHA-256 sidecar, and release audit record.

- [ ] Run the client release audit, archive CRC check, executable signature audit, and model-file hash audit.
- [ ] Confirm the public ZIP hash and byte count after upload.
- [ ] Confirm `/api/health` and `/api/models` remain healthy.
- [ ] Publish the signed ZIP as a new versioned artifact. Keep the existing webpage unchanged unless separately authorized to change its download metadata.

**Blocking prerequisite:** The current machine has no trusted code-signing certificate, no PFX, no Microsoft Artifact Signing configuration, and no `signtool.exe`. The signed public release cannot be honestly produced until one supported signing identity is supplied or configured.

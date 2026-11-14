# Public Release Preparation Implementation Plan

**Goal:** Prepare the existing release candidate for later public publication, without changing product or agent behavior.

**Architecture:** Read-only code/data audit followed by documentation and Git ignore changes. Publish a minimal exact-copy metric evidence bundle; keep raw caches and privacy-sensitive traces local.

**Tech Stack:** Existing Python, Git and static HTML/CSS/JS; no new dependency.

## Tasks

- [x] Audit working tree, index, remote, readable text, credential patterns and known credentials; inventory large files and unreadable local cache paths. Save local audit evidence under ignored artifacts/public-release/.
- [x] Establish public/local artifact policy before edits. No data deletion, Git index changes, commit, remote creation, push or deployment.
- [x] Extend .gitignore for test caches, model files, local tools and exact artifact allowlist. Verify git check-ignore preserves source, tests, scripts, docs and portfolio.
- [x] Correct README and DEPLOYMENT.md against actual APIs, frozen metrics and existing local Live QA. Keep public backend deferred and GitHub URL empty.
- [x] Proofread DEMO_VIDEO_SCRIPT.md for current layout, reply segment and 120-second narration. Preserve product claims and numbers.
- [x] Write RELEASE_CHECKLIST.md and Public Release Readiness Report with pending user-owned URLs.
- [x] Verify public candidates plus staged contents, file sizes, links, metrics and unchanged hashes. Report and stop.

## Verification

Compare SHA-256 for issuegate/, portfolio/ and the four public frozen artifacts. Validate metric totals from existing JSON without invoking an agent. Review Git candidate paths and ensure excluded files are not tracked. No benchmark or paid runtime execution is needed because product files are unchanged.

User instructions override skill defaults about commits or execution handoff: execute preparation in this task and stop before publication.

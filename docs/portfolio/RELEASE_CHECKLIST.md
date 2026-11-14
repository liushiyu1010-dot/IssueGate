# IssueGate Release Checklist

Preparation date: 2026-09-18. This checklist does not authorize commit, push or deployment.

- [x] Secret Scan — public candidates and existing index checked; no actual credentials found. Local-only unreadable caches excluded, not certified safe.
- [x] Gitignore — test/model/DB/tool caches excluded; final metric evidence uses an explicit four-file allowlist.
- [x] Large File Scan — no public candidate above 10 MB; large runtime/model files remain local.
- [x] README — current product, exact frozen metrics, local Live and deferred public backend documented.
- [x] Portfolio — existing Release Candidate QA retained; product files unchanged.
- [x] Replay — five frozen cases already browser-verified; bundled data unchanged.
- [x] Local Live — previous real HTTP 200 verification retained (46.164s, 11 evidence); no new paid call this round.
- [x] Evaluation Metrics — checked against existing result/gold/sentinel files; no benchmark rerun.
- [x] Architecture — prior desktop QA retained; unchanged.
- [x] Project Story — prior desktop QA retained; unchanged.
- [ ] GitHub Link — HIDDEN UNTIL PUBLISH; waiting for real repository URL.
- [ ] Public URL — static hosting not deployed; verify actual HTTPS behavior after authorization.
- [ ] Demo Video — script proofread; recording and upload pending.
- [ ] Resume Link — GitHub Repository URL / Portfolio URL / Demo Video URL pending; resume content unchanged.

原始 `issuegate/resources/eval_real_world.jsonl`、完整 evidence snapshots 和历史 artifacts 原样保留在本地；没有删除或改写冻结材料。

## Owner's next steps

1. Create a GitHub repository and provide its exact URL. Prefer an empty repository to avoid introducing an unrelated initial history.
2. Separately authorize staging/commit/push. Existing index contains an older snapshot: do not commit it as-is; review and stage the prepared working tree only after authorization.
3. Authorize the static Portfolio deployment and choose Vercel or Cloudflare Pages. Public backend stays deferred.
4. Record and upload the demo, then provide the three real URLs for the resume link positions.

## Link positions

| Destination | Status |
| --- | --- |
| GitHub Repository URL | Waiting for owner |
| Portfolio URL | Waiting for authorized static deployment |
| Demo Video URL | Waiting for recording/upload |

No fake URLs, remote creation, commit, push or deployment performed.

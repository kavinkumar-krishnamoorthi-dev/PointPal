# PointPal v0.2.0 GitHub publication

17 December 2026 · Authentication and account management · Development milestone only

**Merged 18 December 2026 IST.** The [regular merge commit](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/commit/c28e6c884cbd36a472fe6f252c4c4ee04e58819d) passed initial main CI. Further publication requires successful validation of the documentation commit and any tag-triggered checks. Public production deployment remains blocked.

## Published references

[PointPal](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal) remains public. The authenticated preflight verified write and administration access, main as default, zero remote branches or tags, no pull requests and no workflow runs. All five [remediation approvals and development risk decisions](RELEASE-ACCEPTANCE-v0.2.0.md) were recorded before publication.

| Ref | Verified commit |
| --- | --- |
| Initial main and unchanged foundation | [598525d72b70335c2bc5e0f706a10e78f4df1cbb](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/commit/598525d72b70335c2bc5e0f706a10e78f4df1cbb) |
| Retained feature/authentication and origin/feature/authentication | [20fd1338d82d3c92ede8c3be0c0f5e96a67e43a1](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/commit/20fd1338d82d3c92ede8c3be0c0f5e96a67e43a1) |

The sole parent of the authentication commit is the approved foundation. The subject is `feat(auth): complete PointPal authentication and account management for v0.2.0`. [PR #1](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/pull/1) was opened in draft from feature/authentication to main. The two named branches were the only remote branches at publication.

## Candidate and publication checks

The [validated inventory](FINAL-RESUME-REPORT.md#publication-boundary) matched the saved 181-file manifest before staging. A separate recovery directory outside the repository holds verified copies, status, manifest and a verified Git bundle for the foundation. The [committed tree](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/tree/20fd1338d82d3c92ede8c3be0c0f5e96a67e43a1) contains exactly the [original inventory](FINAL-VALIDATION-UNBLOCK-REPORT.md#proposed-inventory) plus FINAL-RESUME-REPORT.md, excluding the deleted placeholder.

| Inventory | Count |
| --- | ---: |
| Backend | 84 |
| Frontend | 55 |
| Documentation under docs | 32 |
| Repository root | 5 |
| GitHub workflow and scripts | 3 |
| Shared test support | 2 |

Of the 181 files, 131 were added, 39 modified and 11 unchanged. Removing the previous auth page gives 171 changed paths, 29,752 insertions and 5,142 deletions. No files were staged initially. The complete staged and committed diffs matched. Git normalized CRLF to LF in 106 files. Every blob matched the corresponding candidate after that normalization. The post-commit comparison initially misread the extra blob type column in git ls-tree. Correcting the verification parser confirmed the original commit without changing it.

Whitespace and sensitive-data scans passed on the candidate, foundation and published history. The foundation had 86 reachable objects and the published refs had 296, including two commits, 73 trees and 221 blobs. The checks covered live environment secret values, key and token patterns, database credentials, recovery links, personal contact indicators, GSTIN literals and excluded artifacts. Version strings and upstream glob package deprecation notices accounted for email-like matches. backend/.env remains ignored and untracked. No local environment, logs, archives, dumps, build outputs or dependencies were staged. Pattern scans have finite coverage.

## Actions safety

| UTC on 17 December | Evidence |
| --- | --- |
| 17:42:17 | Repository identity and empty refs reconfirmed. Actions enabled, all actions allowed, SHA pinning requirement off, workflow permissions read and workflow PR approval disabled. |
| 17:42:18 | Disabled Actions and independently read back disabled before pushing. |
| 17:42:25 | Verified only main existed at the approved SHA. Actions still disabled. |
| 17:42:31 | Verified both SHAs by Git and GitHub API, the corrected feature workflow blob and upstream. Actions still disabled. |
| 17:42:32–36 | Restored Actions and read back the original settings. Zero runs before opening the draft. |

The only run before merge was [PointPal validation, attempt 1](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/50117140350) from the pull_request event for PR #1. It reported the exact published feature SHA. The workflow explicitly checks out the PR head with credential persistence off and contents-read permission. The legacy foundation workflow never ran. The candidate workflow is now on main.

## Hosted execution on PR #1

**Both jobs passed on the first attempt.** GitHub recorded completion at 17:48:12 UTC. [Backend job](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/50117140350/job/154529274522) and [frontend job](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/50117140350/job/154529273984) logs confirmed checkout of the feature SHA. Both ran Node 22.23.5, npm 10.9.9 and npm-bundled tar 7.5.22.

The backend runner used `/opt/hostedtoolcache/node/22.23.5/x64`. The frontend runner downloaded and cached Node. Its absolute install prefix was not printed. All three gates verified the launcher on PATH against the selected executable and resolved npm from `<Node prefix>/lib/node_modules/npm`, using its own `bin/npm-cli.js` and `node_modules/tar`. The [gate](../../.github/scripts/npm-preflight.cjs) invoked that same CLI for npm ci after validation. Each gate reported accepted-vulnerable for the restricted development exception to [GHSA-7c32-79xj-j3jp](https://github.com/advisories/GHSA-7c32-79xj-j3jp). The high-severity issue is fixed in tar 8.0.2. No exception was extended.

Both reviewed lockfile SHA-256 fingerprints were enforced after newline normalization, along with registry and SHA-512 package integrity checks.

- Backend `9d13df302da35a3e81cc1f5e9de742178c33b8bdc50615309514c6f1d718927a`
- Frontend `0c0baca772651d13753a2a9d0d43f03435e180b5c59fb2ce4422cc142f70eff8`

The backend job installed 684 packages. The frontend job installed 455 and repeated the backend gate before installing 684 for browser testing. Both jobs built and typechecked their own project. The frontend job also built the browser backend. Both jobs started isolated Compose services and passed the local replica-set primary and Mailpit wait. Hosted tests used no Atlas credentials. Backend OpenAPI 3.0.3 and traceability validation passed with 83 operations, 66 paths, 109 schemas and 96 distinct local references.

| Hosted coverage | Backend job | Frontend job |
| --- | ---: | ---: |
| npm preflight tests | 7 | 7 |
| Backend unit | 131 | — |
| Replica-set integration | 96 | — |
| Angular unit | — | 35 |
| Chromium | — | 25 |
| Firefox | — | 25 |
| WebKit | — | 25 |
| **Passed** | **234** | **117** |

Hosted total **351/351** across 294 distinct cases. This includes 337 application executions and 14 tooling executions because both jobs ran the seven preflight cases. PP-CI-001 is verified on this feature SHA. No configured suite failed. Only matrix conditions excluded steps belonging to the other job. The log client initially declined terminal escape sequences. Parsing the logs in memory with formatting stripped allowed verification without emitting raw logs.

## Scope and remaining risks

The prior [local regression](FINAL-RESUME-REPORT.md) passed 369/369 executions across 294 distinct cases, including Edge. The seven preflight cases passed again immediately before publication. These repeats are excluded from the baseline. Owner UAT remains 19/19. Local production audits had zero findings. Hosted CI does not run Edge, separate Jasmine or browser TypeScript checks, npm audit, a migration dry run, Atlas checks or manual UAT.

A final separate read-only check verified scoped runtime authentication, TLS 1.3 and hostnames on three members, a writable primary and a matching private business projection. Both verified owners, active tenants, memberships, outlets, settings records and completion events remained linked. One GST and one non-GST business were preserved. All 19 audit entries remained present by count. There were 28 application collections, one ledger, 86 indexes, nine validators, five applied migrations, zero pending initialization operations and no pending or processing email jobs. No data was written by the check.

The owner accepted five frontend and 18 backend moderate development findings, the restricted npm tooling exception and the 360.2 ms profile read p95 against a 300 ms target for development. Mailpit storage is temporary. Nineteen collection validators remain deferred until their module writes are introduced. Local physical memory limits favor serial validation. The original Atlas interruption causes remain unconfirmed. Public production remains blocked by the [production requirements](RELEASE-ACCEPTANCE-v0.2.0.md).

## Owner authorization and merge · 18 December 2026 IST

The owner authorized seven actions for this development milestone.

1. Mark PR #1 ready for review.
2. Merge it with a regular merge commit.
3. Run and verify post-merge GitHub Actions.
4. Commit and publish the final publication report and related release status.
5. Synchronize local main.
6. After successful final main validation, create the annotated v0.2.0 tag.
7. After validating the tag and its checks, publish a GitHub pre-release.

**Retain feature/authentication locally and remotely.** The owner expressly withheld permission to delete it. Visibility and repository settings stay unchanged. No production deployment, stable release or package publication is authorized.

The ready-for-review event had already occurred at 18:24:03 UTC on 17 December. No second transition was needed. The expected head, foundation base and original successful workflow were unchanged. GitHub showed a clean merge state, successful checks, no unresolved threads, no required review outstanding, regular merges allowed and automatic branch deletion disabled. The report was the only untracked file. A separate recovery snapshot and Git bundle verified before merge.

GitHub merged PR #1 at 18:30:13 UTC on 17 December (00:00:13 IST on 18 December) with the exact head SHA condition. Commit `c28e6c884cbd36a472fe6f252c4c4ee04e58819d` has the approved foundation first and the authentication commit second. The tree `b555af466556adcac38826adefcd1b4c0a54b173` is identical to the published authentication tree. Both feature refs were retained. Local main was synchronized by fast-forward and tracks origin/main.

## Initial main verification

The [initial main run](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/50126774676) passed on that exact merge SHA. Both jobs used the reviewed workflow and tooling above. Three gated npm ci installations passed. Builds, application typechecks, OpenAPI validation, traceability, isolated replica-set and Mailpit readiness passed. Backend unit 131, integration 96, Angular unit 35, three browsers at 25 each and two preflight sets at seven each give **351/351**. The earlier PR run and the initial main run are separate executions of the same matrix. The original local and PR baseline totals 720/720 across 294 distinct cases. Owner UAT remains 19/19.

All ten tracked blockers are closed for the development milestone.

| Findings | Closure evidence |
| --- | --- |
| PP-AUTH-001, PP-AUTH-002 | Manual recovery, restoration and multi-tab retesting passed. Ambiguous refresh still fails closed. |
| PP-INFRA-001 | Connectivity recovered and both Sandbox businesses were verified. The historical cause remains unknown. |
| PP-INFRA-002, PP-INFRA-003, PP-DIAG-001, PP-DIAG-002 | [Connection and diagnostic remediation](ATLAS-RECOVERY-REMEDIATION.md) passed isolated interruption and recovery testing. |
| PP-ENV-001, PP-SEC-001 | [Final local verification](FINAL-RESUME-REPORT.md) demonstrated stable sequential execution and fixture coverage. Publication scans passed. |
| PP-CI-001 | Hosted logs confirmed the reviewed gates on the PR and merge revisions. The restricted tar risk remains accepted for development only. |

This record covers the verified merge and initial main run. The final documentation commit, its separate hosted checks, the annotated tag and the GitHub pre-release must be verified independently. The completion report carries those references to avoid a self-referential commit.

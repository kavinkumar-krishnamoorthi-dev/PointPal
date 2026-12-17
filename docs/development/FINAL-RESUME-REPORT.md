# PointPal v0.2.0 final resume report

17 December 2026 · feature/authentication · Foundation `598525d72b70335c2bc5e0f706a10e78f4df1cbb`

**Validated locally.** Ready for the separate GitHub publication prompt. Nothing has been published. Public production deployment remains blocked.

| Finding | Decision | Evidence |
| --- | --- | --- |
| PP-ENV-001 | Closed for this validation | Both affected tests and every suite passed under observation. No standby or resource exhaustion occurred. |
| PP-CI-001 | Locally validated, hosted verification pending | Seven gate tests, both reviewed locks and static workflow checks passed. Require actual runner evidence at the candidate SHA. |
| PP-SEC-001 | Closed for this candidate | Four fixture consumers passed, and both the final tree and reachable history passed the literal exclusion scan. |

## Candidate and isolation

The [initial validation](FINAL-RELEASE-VALIDATION-v0.2.0.md) and [unblock investigation](FINAL-VALIDATION-UNBLOCK-REPORT.md) remain historical. The 174-file earlier snapshot and 175-file recovery snapshot verified. The private 180-file proposed manifest in `%TEMP%\PointPal-unblock-020-1797524601` matched both the isolated candidate and worktree before this run. Its SHA-256 was `6e507ff2770b92420c1ea9519aead122d46ef5c7b942a2a02a5c06795a84fdce`. The recovery copies and original manifests remain intact. Subsequent verification logs, samples and final hashes are separate under `resume-2238`.

There were no installed trees in this isolated candidate. The older installations lacked an installed-tree integrity baseline. Both check-only gates passed and the restricted npm ci installations ran sequentially, backend 684 packages then frontend 455. The backend monitor initially missed the process exit code. npm's own exit record confirmed zero. Capturing the process handle fixed subsequent monitoring. No project manifest, lockfile or dependency version changed.

The candidate excluded active environment files and inherited database overrides. The local writable primary and Mailpit health probe ran between suites. No application watchers or competing test processes were present. The serial runs used guarded synthetic local databases and browser ports 3319 and 4319. Angular used one build worker, Jest ran in band and Playwright used one worker. Process-local Node heap limits were 512 MiB during compilation and 320 MiB for browser runs. There was no change to system configuration or test deadlines.

## Windows measurements

Windows booted at 22:24:35 IST. Installed RAM was 8,192 MiB and usable RAM 7,903 MiB. The memory performance counters gave the following readings in MiB. Headroom equals commit limit minus committed bytes.

| Sample | Available RAM | Committed | Limit | Headroom |
| --- | ---: | ---: | ---: | ---: |
| Initial | 779 | 15,647 | 35,338 | 19,691 |
| Docker and both existing containers running at 22:39:53 | 672 | 17,809 | 35,338 | 17,529 |

Global automatic page-file management was off. C was system-managed (0/0) with 11,051 MiB allocated and 889 MiB current and peak usage. P had **16,384 MiB fixed** for initial, maximum and allocation, with 702 MiB current and peak usage. The proposed 24,576/32,768 MiB was absent. Free disk space was 34.4 GiB on C and 129.8 GiB on P. The additional commit capacity leaves physical RAM unchanged.

Docker Desktop was initially offline. Starting the existing engine and MongoDB and Mailpit containers preserved their volumes. Docker processes used about 1,953 MiB private memory. No separate WSL or Vmmem process was visible. Container readings were 391.3 and 36.63 MiB in a 1.916 GiB environment. These measures overlap. Initial process counts were one Node process of about 54 MiB, 11 Chrome and seven Edge processes, with no listeners on 3000, 4200, 3319 or 4319.

The active Balanced plan still showed 300 seconds plugged in and 180 seconds on battery. The system recorded exhaustion at 21:20:02 and standby at 21:30:00–21:30:08 before restart. During the serial regression and builds the monitor signaled active work to Windows while processes ran. No power setting was changed. The old timeouts may have involved Modern Standby. The exact operation or cause remains unknown.

Across 31 monitored steps, starting headroom exceeded 4 GiB and sampled free commit stayed at or above **15,081 MiB** (WebKit), well above 2 GiB. Available physical memory fell to **245 MiB** during integration. The preferred 2 GiB of physical availability was unmet. Paging peaked at 6,858 page reads/s in the samples. Roughly four-second sampling plus start and end readings cannot exclude shorter spikes. All processes completed, health checks responded between runs, and the System log showed no standby or resource exhaustion during validation. Keep future runs sequential on this host. Final free space was 33.8 GiB on C and 129.8 GiB on P.

## Fresh test evidence

All times are IST. Memory figures are MiB. Durations include process startup. The focused runs used the original 30 s and 5 s case deadlines. Jest reported 9.632 s and 4.708 s for the corresponding filtered suites including setup. Neither replay encountered an infrastructure failure.

| Run | Start | Seconds | Passed | Starting commit free | Minimum commit free | Minimum RAM |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Migration 005 focused | 22:42:35 | 10.78 | 1 | 17,543 | 17,338 | 749 |
| GST isolation focused | 22:42:49 | 5.76 | 1 | 17,633 | 17,434 | 757 |
| Backend unit | 22:45:02 | 17.38 | 131 | 17,329 | 17,074 | 788 |
| Replica-set integration | 22:45:26 | 108.81 | 96 | 17,438 | 16,882 | 245 |
| Angular unit | 22:47:17 | 15.30 | 35 | 17,399 | 16,659 | 460 |
| Chromium | 22:47:48 | 76.81 | 25 | 17,529 | 16,520 | 384 |
| Firefox | 22:49:07 | 112.75 | 25 | 17,331 | 16,023 | 483 |
| WebKit | 22:51:04 | 93.43 | 25 | 17,438 | 15,081 | 591 |
| Edge | 22:52:40 | 119.75 | 25 | 17,463 | 16,379 | 560 |
| CI preflight | 22:54:42 | 0.26 | 7 | 17,559 | 17,557 | 1,311 |

The full matrix passed **362/362 application executions** across 287 distinct cases, plus **7/7 preflight cases**. That gives **369/369 executions and 294 distinct cases**. The 25 browser cases ran in four browsers. Filtered checks and verification repeats contribute zero additional executions. Owner UAT remains [19/19](MANUAL-UAT.md) from the prior manual round.

All four consumers of the [synthetic GSTIN generator](../../test-support/gstin.cjs) ran in the matrix. They are the backend registration unit and integration suites, Angular onboarding form spec and browser auth spec. The local connection integration test exercised a failed first open, two interruptions, HTTP 503 on readiness and signup, recovery without replay and outbox lease recovery. Atlas connectivity was never interrupted for tests.

The owner separately approved removal of extra EOF blank lines identified by extending the whitespace check to untracked files. The original manifest was checked before trimming both copies. Only trailing newline bytes changed in `backend/src/common/http.ts`, `backend/src/database/migrations/migrate.ts`, `backend/src/modules/auth/recovery.service.ts`, `backend/test/registration-fixture.cjs` and `frontend/src/app/features/auth/auth-form.spec.ts`. All 58 emitted backend JavaScript files were byte-identical after recompilation. The browser client and harness inputs were unchanged. The affected suites passed again with 131 backend unit, 96 integration and 35 Angular unit cases.

## Builds, contracts and migration state

The backend type check and production build passed in 9.73 s and 8.66 s. Angular app, Jasmine and browser-test type checks passed in 1.98 s, 2.58 s and 1.95 s. The production build passed in 9.45 s. The initial bundle matched the previous 355.35 kB raw and 96.53 kB estimated transfer. No budget warnings appeared.

The repository validator passed OpenAPI 3.0.3 syntax, schema, local references and exact API traceability with 83 operations, 66 paths, 109 schemas and 96 distinct references. A supplemental YAML reader initially hit its default alias limit. A bounded parse of the reviewed document confirmed 14 implemented auth and audit operations reference DatabaseUnavailable for 503, plus the separate readiness 503. The guarded local pointpal_dev dry run found migrations 001–005 applied, no blockers, no missing collections and no indexes to create. No migration was applied to development or Atlas.

## Dependency and CI review

Both fresh production audits returned zero. Development-inclusive audits returned the accepted five frontend and 18 backend moderate entries. The audit commands returned one for these known findings. Both complete npm ls trees returned zero with no dependency problems and no project tar. No new finding or acceptance was introduced.

| Path | Moderate advisory |
| --- | --- |
| Karma directly and through rimraf → glob 7.2.3 | GHSA-c6wh-w8c3-cv3g |
| Jest reporters, config and runtime → glob 10.5.0 | GHSA-3g3m-2fjr-6pw4 and GHSA-c6wh-w8c3-cv3g |
| babel-plugin-istanbul → test-exclude → glob 7.2.3 | GHSA-c6wh-w8c3-cv3g |
| Jest tooling → glob 10.5.0 → minimatch 9.0.9 | GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4 |

The default Windows wrapper selected npm 11.14.1 and tar 7.5.13. The selected Node 22.23.5 installation used its own npm 10.9.9 CLI and tar 7.5.22. Both remain affected by high-severity [GHSA-7c32-79xj-j3jp](https://github.com/advisories/GHSA-7c32-79xj-j3jp), fixed in tar 8.0.2. Only the approved restricted distribution and reviewed registry inputs were used for installation. No bundled dependency was replaced.

The [workflow](../../.github/workflows/ci.yml) runs the seven [tests](../../.github/scripts/npm-preflight.test.cjs) and the [gate](../../.github/scripts/npm-preflight.cjs) before installing each matrix project. The secondary backend install in the frontend job uses the same gate. Unknown versions, unapproved distributions including patched replacements, missing metadata or a changed lock stop installation. The gate checks reviewed lockfile hashes, registry and SHA-512 integrity before invoking the inspected CLI. Checkout selects the PR head and disables credential persistence. Permissions are contents-read. Local containers need no Atlas secrets. No deployment or package publication step exists. The gate protects npm installations. Browser binaries and OS dependencies use the installed Playwright CLI.

## Atlas and running development services

DNS SRV and TXT discovery, authenticated primary selection and TLS 1.3 certificate and hostname checks passed across all three members. The pinned Sandbox runtime identity passed scoped role and grant checks for pointpal_sandbox. The read-only metadata comparison found 28 application collections, one ledger, 29 automatic and 57 secondary indexes (86 total), nine validators, ordered migrations 001–005 and zero pending operations.

The private fingerprint of the same projected records matched the unblock baseline. The aborted read-only snapshot confirmed two verified users, two active completed tenants, two active owner memberships, two active outlets, two settings records and two linked completion events. Regular GST wholesale and unregistered retail configuration, addresses, PINs, state consistency and INR validated. There were 19 audit entries and zero pending or processing jobs. This comparison covers the selected fields and counts. It is not a full database digest.

One backend and one Angular server were started after heavy testing. A readiness GET returned 503 at 23:00:16 IST during initial connection. The connection succeeded in the same second. Subsequent [liveness](http://localhost:3000/api/v1/health), [readiness](http://localhost:3000/api/v1/health/ready), [proxy](http://localhost:4200/api/v1/health/ready), [login shell](http://localhost:4200/auth/login), [Mailpit](http://localhost:8025) and Mailpit readiness returned 200. SMTP greeted with 220. The API held remote database sockets only. No recurring connectivity or outbox polling error appeared during observation. Services remain running.

Node watch mode logged restarts during startup and again before a successful connection at 23:03:19 IST. The trigger was not identified. The API passed subsequent readiness probes. All 58 runtime JavaScript files matched the isolated build. A second read-only Atlas check after startup returned the same fingerprint, metadata, 19 audit entries and zero queued or processing jobs. Scans of 66 private output files found no matches for the checked runtime secrets, Atlas URI scheme, JWT or complete GSTIN patterns.

## Publication boundary

Authenticated read-only checks confirmed the [public repository](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal), write and administrative access, main as default, and zero branches and tags. Actions remains enabled with all actions allowed, default read permissions and workflow PR approval disabled. The single approved root commit remains unchanged on local main, develop and feature/authentication. No refs, settings, index or history were changed.

The exact 181-file inventory is the [180-file proposed list](FINAL-VALIDATION-UNBLOCK-REPORT.md#proposed-inventory) plus `docs/development/FINAL-RESUME-REPORT.md`. There are 84 backend, 55 frontend, 32 docs, five root, three .github and two test-support files. Relative to the foundation there are 39 modified files, one deleted auth placeholder, 131 additions and 11 unchanged files. Only the five approved EOF trims and ten requested document revisions differ among the original 180. The final path and SHA-256 manifest and Git status are private, outside the repository.

Git whitespace checks covered tracked, staged and untracked paths. Relative Markdown destinations resolved. The final inventory and 86 reachable objects (one commit, 34 trees and 51 blobs) passed the credential and complete GSTIN pattern scans. The active backend environment is ignored and untracked. Logs, dumps, archives, generated builds, dependencies, credentials and private hashes are excluded. These checks cannot detect every possible secret format.

Wait for the publication prompt. Follow the [approved sequence](GITHUB-RELEASE-PREPARATION.md) including independent verification of disabled Actions before initializing main and feature/authentication, restoring the original settings and checking actual hosted preflight at the exact draft PR head against main. No hosted validation ran here.

The [owner decisions](RELEASE-ACCEPTANCE-v0.2.0.md) remain limited to development. Profile p95 of 360.2 ms exceeds 300 ms. Temporary Mailpit storage, the unidentified historical TLS interruption and HTTP 500, lack of Sandbox backups, restricted tooling and 19 deferred validators remain risks. Public production still requires separate infrastructure and security review, restore and rollback evidence, operational controls, legal and privacy work, device and capacity validation, and versioned validators before each deferred module writes.

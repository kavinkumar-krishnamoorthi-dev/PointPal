# Angular integration and local verification

## Source and recovery

Prompt 012B integrated the approved Angular 22 patch in `P:\projects\PointPal` on `feature/authentication` at `598525d72b70335c2bc5e0f706a10e78f4df1cbb`. Before writing source, all 152 original SHA-256 values and all 153 candidate file hashes matched their respective Prompt 012A manifests. The original index had no staged changes. The 28 modified tracked files, one deleted placeholder, 102 untracked files and stash inventory matched. All four package manifests/lockfiles were included. The existing local environment file was fingerprinted privately immediately before integration. Prompt 012A excluded secrets from its snapshot, so the environment comparison covers this integration only.

The reviewed patch SHA-256 was `a7ad189071f5c7f686b072d5c2c2c8352d726ab17d3c16ee27f3c8c2c2eda10e`. Its 33 paths, 4,127 insertions and 3,655 deletions matched the review manifest. It added the upgrade report. It contained no binary changes, deletions, environment files, dependency directories, database files or browser artifacts. With the existing Windows `core.autocrlf=true` setting, `git apply --check --whitespace=error` passed. The patch applied directly to the working files. All 33 matched the candidate after line-ending normalization, including one byte-identical path. Branch, HEAD and index were preserved.

The external recovery folder is `P:/projects/PointPal-recovery/prompt-012b-1797017341090`. Its `before.zip` was created from the original working files and independently reopened. All 152 archive entries matched the recorded SHA-256 values byte for byte. The manifest records prior absences, the index and working inventories, and the environment fingerprint. The archive excludes local secrets and generated artifacts. The detached worktree, both prior archives and the reviewed patch remain available.

## Dependency verification

Both integrated projects passed clean npm ci installations. Frontend framework, compiler, Material and CDK resolve 22.3.3. CLI and build tools resolve 22.3.1, TypeScript 6.0.3, Zone.js 0.15.1, Karma 6.4.4 and Playwright 1.65.2. The complete npm graphs passed. Filtered npm trees for tar, pacote and node-gyp were empty, with the expected no-match exit status. Independent checks of all lockfile package paths and installed manifests also found zero copies. No overrides are present. The source retains explicit zoned change detection, strict compiler/template diagnostics and the original test assertions.

| Project tree | Production audit | Full audit |
| --- | ---: | --- |
| Frontend | 0 | 5 moderate, 0 high or critical |
| Backend | 0 | 18 moderate, 0 high or critical |

No advisory IDs were added or removed compared with Prompt 012A. Karma 6.4.4 uses glob 7.2.3 directly and through rimraf 3.0.2. The same underlying advisory accounts for the five frontend package entries. Both parents require glob 7. Keep test checkout paths and discovery patterns controlled. The backend findings remain confined to Jest and related development tooling. The backend still uses NestJS 11.2.12, TypeScript 5.8.3, @nestjs/mongoose 11.0.4, Mongoose 9.13.3, driver 7.9.1 and BSON 7.3.4. [Glob advisory](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g)

## Host and CI tooling

The active executable is `C:\Program Files\nodejs\node.exe`, Node 22.23.5. Its adjacent npm.cmd runs npm 10.9.9, which bundles tar 7.5.22. CVE-2026-140240 covers tar below 8.0.2. Registry SHA-512 integrity was verified for the latest stable patches of the three npm lines below. Inspection of the actual distribution archives found the same bundled version in each. The isolated npm 12.2.3 CLI also ran successfully with the current Node executable. The active installation was left in place. [Tar advisory](https://github.com/advisories/GHSA-7c32-79xj-j3jp) · [Official npm releases](https://github.com/npm/cli/releases)

| npm release | Declared Node engine | Bundled tar |
| --- | --- | --- |
| 10.9.11 | ^18.17.0 or >=20.5.0 | 7.5.22 |
| 11.21.3 | ^20.17.0 or >=22.9.0 | 7.5.22 |
| 12.2.3 | ^22.22.2, ^24.15.0 or >=26.0.0 | 7.5.22 |

The registry scan found no stable npm release directly declaring tar 8 or newer. The verified current releases therefore offer no supported host fix. Continue using reviewed lockfiles and trusted registry inputs. When upstream publishes a candidate, verify the tar package inside the integrity-checked npm distribution, its Node engine and both clean installs in isolation. Seek separate approval before changing workstation or CI tooling. Avoid an internal tar override.

The integrated workflow pins Node 22.23.5 and uses the npm supplied by setup-node's selected Node installation. The workflow contains clean installs, both builds, Karma, browser installation and sequential Chromium/Firefox/WebKit execution, backend Jest VM modules, Compose replica-set readiness and the OpenAPI/traceability check. A Node pin alone does not remediate the bundled npm exposure. Hosted CI remains unexecuted.

## Integrated verification

| Suite | Passed |
| --- | ---: |
| Backend unit | 101/101 |
| Replica-set integration | 94/94 |
| Angular Karma | 35/35 |
| Chromium | 22/22 |
| Firefox | 22/22 |
| WebKit | 22/22 |

All 252 distinct existing cases passed, totaling 296 executions across the three engines. There were zero skipped or failed cases in these runs. The HTTP test provider migration was in the reviewed candidate. This stage changed no assertions. The separate reduced-motion and password-control probe and the opt-in benchmark each passed and are excluded from the regression counts. Chrome took longer than Karma’s two-second shutdown window following its 35 successful tests. The launcher terminated its own browser process and the command succeeded.

The suites covered signup, verification and generic resend, login and session restoration, strict refresh rotation, Web Locks, the Firefox pending marker, cross-tab logout, late responses and lost-response handling. They exercised password recovery, WebKit’s account-specific reset cookie, authenticated password change, all-device revocation, optimistic profile updates, protected onboarding, tenant isolation and private cursor pagination. They retained the checks on memory-only access credentials, cookie handling, fragment removal, password handling and mutation non-replay.

The Angular application, browser-test and Jasmine TypeScript configurations passed; the backend type check and production build passed. The Angular production bundle was **355.35 kB initial and 96.53 kB estimated transfer**, exactly matching the candidate. The browser-test build was 363.51 kB initial and 98.99 kB estimated transfer. No build budgets changed. OpenAPI 3.0.3 and exact API traceability passed with 83 operations, 66 paths, 109 schemas and 95 distinct local references.

## Visual and performance results

The browser suite checked auth, onboarding and account layouts at 360, 768, 1024 and 1440 px, including overflow, focus, validation, navigation and settings sections. A separate Chromium check exercised password visibility by keyboard, reduced motion and the six palette tokens at all four widths. The 12 sanitized screenshots matched the candidate dimensions. Seven matched pixel for pixel. The largest difference, 0.406%, was in the activity list’s generated fixture and time values. Other changes were confined to profile and setup text and small button-label regions. The empty login and signup screens were identical. The local evidence folder retains screenshots and per-image comparison coordinates. Physical Safari, iOS, screen reader testing and full WCAG conformance were outside this run.

The bounded benchmark used Windows, the same i5-1235U host with 8 GiB RAM, Node 22.23.5 and MongoDB 8.0.38. It reused the candidate’s disposable test infrastructure, seeded four synthetic owners, warmed the read endpoints and sent five batches of 20 concurrent reads per endpoint. The same harness performed the small sequential write samples. Fixture history grew between runs. It finished in 8.446 seconds, with 428 requests and zero errors (0%).

| Operation | Requests | p50 ms | p95 ms | p99 ms |
| --- | ---: | ---: | ---: | ---: |
| Liveness | 100 | 23.5 | 39.5 | 40.3 |
| Readiness | 100 | 33.7 | 45.9 | 52.2 |
| Profile read | 100 | 258.2 | 360.2 | 367.8 |
| Activity read | 100 | 153.3 | 271.9 | 299.1 |
| Profile update | 4 | 44.7 | 69.5 | 69.5 |
| Login | 4 | 77.6 | 82.4 | 82.4 |
| Refresh | 4 | 33.7 | 49.3 | 49.3 |
| Signup | 8 | 72.2 | 85.7 | 85.7 |
| Password change | 4 | 159.0 | 208.7 | 208.7 |
| Onboarding completion | 4 | 64.5 | 72.5 | 72.5 |

Profile-read p95 was 24.0 ms below Prompt 012A, 8.2 ms above Prompt 012, and 60.2 ms above the provisional 300 ms target. The performance deviation remains open. These local samples cannot establish a framework effect.

## Development environment

Before npm ci the existing API was identified by its health response, listening PID and loaded Argon2 binary in the original backend directory. Only this process was stopped. The API was restarted from the integrated workspace with its existing environment. The Angular development server was started on its available standard port. Direct API liveness and readiness returned 200. The Angular proxy returned 200 for readiness, and unauthenticated access to the documented `/api/v1/auth/profile` returned 401 both directly and through the proxy. A fresh Chromium context navigating to the dashboard rendered the sign-in form after the guard redirected it. MongoDB 27017 and SMTP 1025 accepted connections, and the Mailpit UI returned 200 on 8025.

All write-capable tests targeted guarded fixture names on the separate loopback replica set at 27129 and Mailpit at 11029/18029, with frontend/API test ports 4319/3319. Nine test-fixture port substitutions were reverted and verified against original byte hashes. The independent development status and dry-run checks reported migrations 001–005 applied and zero blockers. Before/after snapshot reads of pointpal_dev matched for all five documents across 29 collections and for collection options, validators and indexes. The development MongoDB container and its mounted volumes retained their identities. The local environment file fingerprint matched before and after the integration.

## Final inventory and rollback

The original feature branch and HEAD are unchanged. The index and stash inventories matched preflight. All earlier authentication work, backend sources and lockfile, schema and migration definitions, and API and traceability files passed comparison. The source delta comprises the approved 33-path candidate and integration documentation. Nine candidate documents received integration notes. The performance report received its benchmark update and this integration report is new, bringing the total to **35 distinct changed or added paths relative to the pre-integration snapshot**. Recovery and verification artifacts reside outside the tracked tree. Git whitespace validation and the targeted secret-file and credential-pattern scan passed. No commit, push, merge, tag, deployment or hosted CI run occurred.

To roll back only this integration:

1. Compare the current HEAD, branch, index and each of the 35 affected path hashes with the final local manifest in the recovery folder. Preserve and reconcile newer edits to any differing path first.
2. Extract `before.zip` into a fresh directory and verify every entry against `snapshot.json`. Restore only the affected paths that existed before integration, using their exact archived bytes. Remove the two newly created reports only after confirming their hashes and preserving any later edits.
3. Keep the existing index, prior untracked files, absent auth placeholder, environment and database untouched. Reinstall the restored frontend lockfile with npm ci, restart the local services and repeat the relevant verification. The detached candidate and prior checkpoints remain available.

**Local verdict: LOCAL INTEGRATION COMPLETE – TOOLING REMEDIATION PENDING.** The host npm exposure and local profile-read performance deviation are outstanding. Hosted CI and production prerequisites remain separate release work.

# Backend dependency security

## Prompt 051 · v0.7.0 reassessment

29 December 2026 IST · The owner accepted the ten moderate backend development entries and the high severity tar 7.5.22 bundled with npm 10.9.9 **for the v0.7.0 development pre-release only**. Reassess on any dependency or toolchain change, before the next release and before production. Package manifests, lockfiles and the workflow are unchanged since v0.6.0. Fresh registry audits returned zero production findings in both projects and zero in the complete frontend graph. The complete backend graph returned the same ten moderate development entries from the same three glob and minimatch advisories. The earlier mitigations still apply.

## Prompt 044 · v0.6.0 reassessment

27 December 2026 IST · The owner accepted the ten moderate backend development entries and the high severity tar 7.5.22 bundled with npm 10.9.9 **for the v0.6.0 development pre-release only**. Reassess on any dependency or toolchain change, before the next release and before production. Package manifests, lockfiles and the workflow are unchanged since v0.5.0. Fresh registry audits returned zero production findings in both projects and zero in the complete frontend graph. The complete backend graph returned the same ten moderate development entries from the same three glob and minimatch advisories. The reviewed npm 10.9.9 still bundles tar 7.5.22, a high severity finding. The earlier mitigations still apply.

## Prompt 038 · v0.5.0 reassessment

25 December 2026 IST · The owner accepted the ten moderate backend development entries and the high severity tar 7.5.22 bundled with npm 10.9.9 **for the v0.5.0 development pre-release only**. Reassess on any dependency or toolchain change, before the next release and before production. Package manifests, lockfiles and the workflow are unchanged since v0.4.0. Fresh registry audits returned zero production findings in both projects and zero in the complete frontend graph. The complete backend graph returned the same ten moderate development entries from the same three glob and minimatch advisories. The reviewed npm 10.9.9 still bundles tar 7.5.22, a high severity finding. Preflight tests passed 7/7 and both project checks passed. The earlier mitigations still apply.

## Prompt 031 · v0.4.0 development pre-release

25 December 2026 IST · The owner accepted two findings **for the v0.4.0 development pre-release only**: the ten moderate backend development entries and the high severity tar 7.5.22 bundled with npm 10.9.9. The Prompt 030 reassessment below describes the scope and the v0.3.0 table lists the advisories and mitigations. Preserve the pinned toolchain, approved lock digests, preflight and restricted workflow permissions. Stop on any new finding, unexpected distribution, lock mismatch or failed job. This acceptance does not cover production or a later release. Review both items again before either.

## v0.4.0 · Prompt 030 reassessment · 24 December 2026 IST

Fresh npm registry audits ran in both projects with `--omit=dev` and `--include=dev` (JSON, zero fetch retries). The restricted network attempt produced no usable verdict. The registry-enabled run returned zero production findings on both sides and zero in the complete frontend graph. Backend including development packages returned ten moderate entries, zero high or critical. The same three glob/minimatch advisories, installed versions, affected ranges, eight Jest dependants and mitigations in the v0.3.0 table below still apply. Verified the ten installed versions against development-only lock entries. Neither production tree includes glob, minimatch or tar. These counts describe the installed graphs at assessment time.

The separately installed npm CLI still bundles tar 7.5.22 ([high severity archive processing risk](https://github.com/advisories/GHSA-7c32-79xj-j3jp)). Both local preflights recognized the pinned distribution, registry and lock integrity. All seven preflight tests passed. The CLI's `accepted-vulnerable` classification describes the existing allowlist. **No v0.4.0 exception had been granted at this assessment.** The later owner decision is recorded above. Keep archive inputs and test patterns trusted, CI bounded and isolated, credentials out of build workspaces and lock checks intact. No install, update or policy relaxation.

Before any release, remediate and revalidate or obtain new, separately scoped owner decisions on the development graph and host installation risk. Review again before production. See the [release gates](CUSTOMER-MANAGEMENT-RELEASE-READINESS.md).

## Final local review · 17 December 2026

The [final resume report](FINAL-RESUME-REPORT.md) records zero production findings, five frontend and 18 backend moderate development entries, and clean installed graphs. Advisory identifiers and paths matched the accepted baseline. npm 10.9.9 with bundled tar 7.5.22 remains a restricted exception. The Windows default npm 11.14.1 with tar 7.5.13 was excluded. Hosted verification passed on the PR and merge revisions.

## Hosted installation gate · 17 December 2026

[GHSA-7c32-79xj-j3jp](https://github.com/advisories/GHSA-7c32-79xj-j3jp) affects tar versions below 8.0.2. The archive processing issue is high severity. The approved development exception is limited to the reviewed Node 22.23.5 distribution, npm 10.9.9 and bundled tar 7.5.22, with trusted registry inputs and reviewed locks. The project dependency graph and the npm distribution are separate.

[Preflight](../../.github/scripts/npm-preflight.cjs) resolves the npm launcher on PATH, verifies the selected Node installation, checks npm metadata against the CLI version and reads tar from that npm installation. The gate invokes the same CLI with the same Node binary for npm ci. It requires the reviewed lockfile digest, registry URLs and SHA-512 integrity. A change to the distribution or dependency lock requires fresh review. A patched tar is identified separately. Patch status alone cannot approve an unknown distribution. No tool was manually replaced.

Seven local [regression cases](../../.github/scripts/npm-preflight.test.cjs) passed. Both local projects passed the check-only mode under the accepted exception. The [publication record](GITHUB-PUBLICATION-v0.2.0.md) confirms the approved versions on all three npm ci paths for the PR and initial main run. PP-CI-001 is closed for this milestone. The tar exception remains restricted. The following records are historical.

Prompt 010A upgraded the production MongoDB dependency chain. Local verification uses synthetic records against MongoDB 8.0.38 on the guarded replica-set test databases.

| Advisory | Applicability before remediation | Patched driver |
| --- | --- | --- |
| [CVE-2026-126837 / GHSA-qmhq-mh7j-xr7c](https://github.com/advisories/GHSA-qmhq-mh7j-xr7c) | Critical SRV hostname validation. The local mongodb:// URI avoids DNS SRV discovery. The future Atlas deployment could be affected if it used mongodb+srv:// with the old driver. | 7.8.0 or later unaffected release |
| [CVE-2026-119179 / GHSA-77w5-j825-v4qm](https://github.com/advisories/GHSA-77w5-j825-v4qm) | High severity reply handling when timeoutMS is enabled. The old driver received timeoutMS from the readiness command on the shared connection pool. The application also accepted driver URI options through MONGODB_URI. Readiness used the option, while no business write was found using it. The advisory describes stale replies after a timed-out write. | 6.22.0 on the 6.x line, or 7.8.0 and later unaffected releases |

This review found no evidence of exploitation or data exposure. The application did not supply timeoutMS at client, database, collection creation, session or transaction level. Driver options may be provided in the configured connection URI. The checked local configuration uses a direct standard URI with no timeoutMS option; the guarded migration runner rebuilds its URI with only approved options. The 3-second serverSelectionTimeoutMS in application and migration connection setup bounds server selection. It is distinct from command-level timeoutMS. SMTP timeouts and the transaction coordinator's snapshot reads, majority writes and primary preference are unchanged.

## Supported versions

The previous tree installed Mongoose 8.24.12 with a single MongoDB driver 6.20.0 and BSON 6.10.4. The NestJS Mongoose adapter shared the root Mongoose. The new tree pins Mongoose 9.13.3, which declares its driver in the 7.9 line. The lockfile resolves driver 7.9.1 and BSON 7.3.4. @nestjs/mongoose 11.0.4 declares support for Mongoose 9 and NestJS 11. Node 22.23.5 satisfies the selected Mongoose, driver and BSON minimum of Node 20.19.0. Mongoose 9 supports MongoDB 8. No driver override is required. [Mongoose migration guide](https://mongoosejs.com/docs/migrating_to_9.html) · [Server compatibility](https://mongoosejs.com/docs/compatibility.html)

The repository uses promise-based operations and object-ID strings. The review covered removed callback APIs, pipeline-update opt-in, UUID representation, index option changes and stricter filters. Compatibility changes use the supported QueryFilter type, keep the outbox query literal types, and use returnDocument: 'after' for existing post-update reads. The readiness probe preserves its two-second command deadline with an abort signal. HTTP readiness behavior and the connection selection timeout are unchanged. No schema, index, migration ledger or OpenAPI changes are required. The Jest integration command enables Node VM modules for the dynamic OS imports from the driver. The application and browser harness load the driver in normal Node processes and need no VM flag.

## Audit and remaining work

Before the upgrade, npm audit reported two critical production package entries, mongodb and mongoose, and the full backend audit added 18 moderate test-tool entries. After the upgrade, the production audit reported zero findings, the full audit reported the same 18 moderate development findings, and the installed tree contained only MongoDB driver 7.9.1. Backend Jest tooling and the frontend CLI tar advisory stay tracked separately in the validation history. Atlas connectivity is an environment-specific validation for deployment.

Repeat npm ci, npm ls mongoose mongodb @nestjs/mongoose bson --all, npm explain mongodb and both npm audit modes when updating the lockfile. Run the regression commands in the README, then run a read-only migration status and dry run against the guarded local development database.

Prompt 011 retains Angular 20 and the patched Mongoose and MongoDB driver combination. The frontend CLI, backend development-tool, Atlas connectivity and VM-module CI follow-ups remain tracked.

## Prompt 012 audit disposition

| Tree | Production | Full | Decision |
| --- | --- | --- | --- |
| Backend | 0 | 18 moderate | Jest 30.5.2 was evaluated and reverted to 30.4.2. The moderate count did not fall and the new graph also surfaced GHSA-qxr8-q827-836c. |
| Frontend | 0 before and after | 1 high and 14 moderate initially, 1 high and 17 moderate at the final scan | Latest Angular CLI 20.3.43 still locks pacote 21.5.1. Its declared tar 7 range and the nested node-gyp 12.4.0 range exclude patched tar 8. A new selector-parser advisory family surfaced on the same frontend lockfile. |

The backend still resolves Mongoose 9.13.3, MongoDB driver 7.9.1 and BSON 7.3.4 through the same production tree. Both driver findings from Prompt 010A remain absent.

The npm summaries count affected packages, including dependents. The tar category includes GHSA-7c32-79xj-j3jp, which puts the fixed minimum at 8.0.2, and GHSA-5qxq-cgm8-6j7r, GHSA-343g-5v7x-x325 and GHSA-9239-v992-p74f. The exact installed paths are Angular CLI -> pacote -> tar, and Angular CLI -> pacote -> @npmcli/run-script -> node-gyp -> tar. Restrict development and CI archive inputs and review dependency changes. A major framework proposal is recorded separately.

Backend glob and minimatch cases are GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4. They affect Jest discovery and coverage, including @jest/reporters, @jest/transform, babel-plugin-istanbul and test-exclude. On the frontend, GHSA-qxr8-q827-836c and GHSA-c6wh-w8c3-cv3g affect Angular CLI package tooling through pacote, cacache and @npmcli/package-json. Its minimatch edges also carry GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4. The CLI and test tools run during development and CI with workspace access. Keep glob and ignore configuration controlled, isolate untrusted worktrees, and upgrade the upstream tooling when compatible patched ranges land. A full-advisory resolution was not available via a supported patch in the tested configurations.

[Angular tooling proposal](PROMPT-012A-ANGULAR-UPGRADE.md)

The final scan added three moderate package entries for Angular build 20.3.43 through beasties 0.3.5 and css-select 6.0.0 to the shared css-what 7.0.0 copy. The underlying css-what advisories are [GHSA-4x64-245j-54h4](https://github.com/advisories/GHSA-4x64-245j-54h4), [GHSA-2xp8-p559-r942](https://github.com/advisories/GHSA-2xp8-p559-r942) and [GHSA-9j36-46c5-8qff](https://github.com/advisories/GHSA-9j36-46c5-8qff). They affect build-time CSS selector processing below css-what 8.1.0. The audit proposes Angular build 22.3.1, which pins beasties 0.5.5. Keep stylesheet inputs trusted and verify that the approved tooling upgrade resolves all selector-parser copies.

## Prompt 012A isolated upgrade (2026-12-12)

The isolated Angular 22 lockfile and clean frontend installation contain zero copies of `tar`, `pacote` and `node-gyp`. The full frontend audit fell from one high and 17 moderate package entries to five moderate entries associated with Karma and `glob@7.2.3`. Both production audits returned zero. The backend full audit retains its 18 moderate findings. The host npm installation bundles its own tar. See the [dependency paths and disposition](ANGULAR-UPGRADE-REPORT.md).

## Prompt 012B local integration (2026-12-12)

The original workspace now has zero tar, pacote and node-gyp copies in the frontend. The standalone host npm 10.9.9 and the verified npm distributions 10.9.11, 11.21.3 and 12.2.3 each bundle affected tar 7.5.22. Track an upstream patched bundle and evaluate its Node engines and clean installs before requesting a workstation or CI change. See the [host tooling assessment](ANGULAR-INTEGRATION-REPORT.md).

## Prompt 025A · v0.3.0 development pre-release

22 December 2026 IST · The owner conditionally accepted the ten moderate backend development entries and the existing restricted npm tar exposure for this pre-release only. Fresh registry audits, the installed tree and the reviewed lockfiles confirmed that scope. No additional advisory or materially expanded exposure was identified in these checks. The application dependency graphs had zero reported production findings. The full frontend audit also returned zero.

| Advisory | Installed version and affected range reported | Exposure and mitigation |
|---|---|---|
| [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) | glob 10.5.0, ≥9.0.0 and <13.0.7 | A cancelled search can continue accessing the filesystem. Restrict discovery paths and patterns to trusted test inputs. Isolate build workers and enforce job limits. |
| [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) | minimatch 9.0.9, ≥7.0.0 and <11.0.1 | Complex pattern expansion may exhaust resources. Keep patterns controlled, avoid untrusted generated globs and bound CI work. |
| [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) | minimatch 9.0.9, ≥7.4.0 through 11.0.7 | Escaping can produce incorrect file matches. Keep secrets outside the checkout and use independently verified file inventories for publication. |
| [GHSA-7c32-79xj-j3jp](https://github.com/advisories/GHSA-7c32-79xj-j3jp) | npm-bundled tar 7.5.22, below the reviewed 8.0.2 fixed minimum | High severity archive processing denial of service during installation. Keep the exact toolchain and reviewed package inputs. Do not extract untrusted archives. |

The ten moderate npm entries consist of glob and minimatch plus eight affected Jest packages. `@jest/reporters` is 30.4.1. `@jest/core`, `jest`, `jest-circus`, `jest-cli`, `jest-config`, `jest-runner` and `jest-runtime` are 30.4.2. All ten installed versions match lock records marked development-only. The production-only backend tree contains no glob, minimatch or tar package. The separate npm host exception does not count toward the ten.

The [preflight](../../.github/scripts/npm-preflight.cjs) verifies Node 22.23.5, npm 10.9.9, bundled tar 7.5.22, the selected CLI, both approved lock digests, registry host and SHA-512 integrity entries. The [workflow](../../.github/workflows/ci.yml) uses the verified CLI for locked installs, reads repository contents only and disables persisted checkout credentials. Preserve these controls. Stop on any new finding, unexpected distribution, lock mismatch or failed job. Reassess before the next release and again before any production deployment. This acceptance does not carry forward.

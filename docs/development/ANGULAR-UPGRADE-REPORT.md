# Angular upgrade verification

**ISOLATED UPGRADE READY FOR INTEGRATION REVIEW**

## Baseline

The detached worktree at `P:\projects\PointPal-angular-upgrade` starts at `598525d72b70335c2bc5e0f706a10e78f4df1cbb`. The original branch is `feature/authentication`. Its index had zero staged changes. The working tree had 28 tracked modifications, one tracked deletion and 102 untracked files. All 152 present files matched by SHA-256, and the path inventory and actual tracked content diff agreed. The volume had 126.7 GiB available. The recovery copy includes the tracked example configuration. Actual environment files, dependency directories, caches, test artifacts and database volumes were excluded.

| Baseline | Verified result |
| --- | --- |
| Framework, CLI/build, Material/CDK, TypeScript | 20.3.36, 20.3.43, 20.2.14, 5.8.3 |
| Runtime | Node 22.23.5, npm 10.9.9 |
| Clean installs | Both packages passed |
| Backend | 101 unit and 94 replica-set tests passed |
| Angular | Strict type check, build, 35 Karma tests and 22 Chromium cases passed |
| Contract | OpenAPI 3.0.3 and traceability passed, 83 operations, 66 paths, 109 schemas, 95 distinct local references |
| Production bundle | Initial 336.93 kB, estimated transfer 95.44 kB |
| Production audits | Zero frontend and backend |
| Full audits | Frontend one high and 17 moderate, backend 18 moderate |

Prompt 012 recorded 22 cases per browser engine. With browser cases counted once the suite has 252 distinct cases. Three complete engine runs bring the execution count to 296. Historical Firefox and WebKit passes are separate from this stage’s fresh Angular 20 Chromium baseline.

Both `npm ls tar --all` and `npm explain tar` identified a single physical development installation at `node_modules/tar`, version 7.5.24. CLI 20.3.43 pins pacote 21.5.1. Pacote depends directly on tar and indirectly through @npmcli/run-script 10.0.4 and node-gyp 12.4.0. Both paths select the same version. The full baseline audit contains 22 direct tar advisory entries. The highest fixed minimum is 8.0.2. The host installation of npm 10.9.9 separately bundles tar 7.5.22, pacote 19.0.2 and node-gyp 11.5.0. Project lockfile changes cannot remediate that host tool. [Tar advisory](https://github.com/advisories/GHSA-7c32-79xj-j3jp)

## Compatibility and isolation

The npm registry returned stable framework 21.2.27 and 22.3.3, CLI/build 21.2.33 and 22.3.1, Material/CDK 21.2.14 and 22.3.3, and TypeScript 5.9.3 and 6.0.3. Node 22.23.5 satisfies both majors. Both builder manifests declare Karma ^6.4.0. Both core manifests accept the existing RxJS 7 and Zone.js 0.15 lines. [Compatibility](https://angular.dev/reference/versions) · [Update guide](https://angular.dev/update-guide) · [Karma](https://angular.dev/guide/testing/karma) · [Framework releases](https://github.com/angular/angular/releases) · [Material releases](https://github.com/angular/components/releases)

The test run uses separate localhost-only MongoDB 8.0.38 and Mailpit containers. MongoDB stores its data and config in tmpfs. The browser and backend suites use their existing guarded database names, independent generated keys, and fixed test frontend/API ports 4319/3319. Temporary test-fixture port substitutions use MongoDB 27129, SMTP 11029 and Mailpit HTTP 18029. The setup leaves the existing development containers and named volume available.

## Migration record

The official Angular updater ran twice in the sibling, with explicit stable targets, the documented dirty-worktree allowance and a recovery snapshot before each migration. Peer validation stayed enabled. No dependency overrides were required.

| Version | Framework and compiler | CLI and build | Material and CDK | TypeScript | Initial bundle | Estimated transfer | Build time |
| --- | --- | --- | --- | --- | ---: | ---: | ---: |
| 20 | 20.3.36 | 20.3.43 | 20.2.14 | 5.8.3 | 336.93 kB | 95.44 kB | 15.446 s |
| 21 | 21.2.27 | 21.2.33 | 21.2.14 | 5.9.3 | 343.19 kB | 96.43 kB | 16.167 s |
| 22 | 22.3.3 | 22.3.1 | 22.3.3 | 6.0.3 | 355.35 kB | 96.53 kB | 8.686 s |

Angular 21 explicitly registered zone-based change detection. Its TypeScript DOM declarations inferred a nested promise from the asynchronous Web Lock callback. The adapter now awaits the lock request and returns a typed settled promise. The lock callback still returns the original action promise and continues to cover the entire cookie operation. The intermediate clean install, full dependency tree, TypeScript, production and browser builds, Karma (35/35), and Chromium, Firefox and WebKit (22/22 each) passed before proceeding. The intermediate audit still reported one high and 17 moderate entries, with zero production findings.

Angular 22 migrated 16 components, including the lazy module placeholders, to explicit eager change detection. The HTTP unit-test setup gained the XHR provider before the testing backend. The application still uses its existing fetch interceptor. Angular CLI added the Karma instrumentation peer `istanbul-lib-instrument@6.0.3`. The retained runner uses `@angular/build:karma`, Karma 6.4.4, karma-jasmine 5.1.0 and the existing headless Chrome launcher. The final source excludes the schematic's two template diagnostic suppressions. Strict mode, strict templates, ES2022 and bundler resolution passed with the existing application, browser-test and Jasmine configurations. The Playwright harness uses CommonJS and has no separate TypeScript configuration.

Both official Material/CDK migrations ran without requiring stylesheet or template rewrites. RxJS 7.8.2, Zone.js 0.15.1 and Playwright 1.65.2 remain installed. Bundle comparisons use the existing application target, routing, production optimizations, assets and output path. The raw initial bundle grew by 18.42 kB (5.47%), with an estimated transfer increase of 1.09 kB (1.14%). Angular 22 consolidated initial JavaScript chunks. Global CSS remained 13.18 kB. The workspace has no explicit size budget. Build timings are single local observations.

## Dependency verification

The Angular 22 lockfile, clean `npm ci` installation, full `npm ls --all` graph and recursive installed-package scan agree. There are zero tar, pacote or node-gyp installations in the frontend. The two filtered `npm ls` commands returned an empty tree, and `npm explain tar` reported no matching dependency. These filtered commands returned status 1 for absence. The unfiltered dependency graph passed with status 0. No overrides or invalid peers were present. The new builder uses beasties 0.5.5 and css-what 8.1.0. The dependency evidence includes complete machine-readable baseline and final audits.

| Audit | Angular 20 frontend | Angular 21 frontend | Angular 22 frontend | Backend before and after |
| --- | --- | --- | --- | --- |
| Production | 0 | 0 | 0 | 0 |
| Full | 1 high, 17 moderate | 1 high, 17 moderate | 5 moderate | 18 moderate |

The final frontend full audit has a single underlying moderate advisory. npm counts five affected package entries. Karma 6.4.4 (also used by karma-jasmine 5.1.0 and Angular build 22.3.1) loads glob 7.2.3 directly and through rimraf 3.0.2. Both physical copies are affected. In tooling that uses absolute ignore patterns, braces in the root or working directory can cause exclusions to be missed. Keep CI checkout paths free of braces, control file discovery patterns, and keep private files outside the checkout. The first unaffected 14.x release is 14.0.6. Both installed parents require glob 7. npm proposes incompatible builder or Jasmine adapter downgrades. Karma and karma-jasmine already resolve their current stable versions. Defer this tooling finding until a supported consumer update or a separately approved runner migration. [Glob advisory](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g)

Backend production dependencies still resolve NestJS 11.2.12, @nestjs/mongoose 11.0.4, Mongoose 9.13.3, MongoDB driver 7.9.1 and BSON 7.3.4. The two historical MongoDB advisories remain absent. The 18 moderate Jest-tooling entries are tracked in the [dependency security record](DEPENDENCY-SECURITY.md). Backend manifests, compiler configuration, runtime source, migration set 001–005 and API documents are outside the integration delta.

## Recovery and integration

The sibling's ignored `.angular/prompt-012a/` directory contains the Angular 20 and 21 source archives, integrity manifests, sanitized comparison evidence and the review patch. Preserve this directory during review. To abandon the candidate, continue using the original Angular 20 workspace and leave the detached worktree available.

To restore either checkpoint in isolation, first save any newer work separately. Extract the corresponding source archive to a new empty directory, verify the file inventory and SHA-256 hashes, then restore only reviewed paths in the sibling. Omit the already deleted auth placeholder. Run `npm ci` in both packages. For repeat tests, start the dedicated test services and apply the isolated port helper from the evidence directory. Restore its default mode after verification. Keep actual environment files and the development database out of recovery steps.

After separate integration approval, verify the original HEAD, branch, index, untracked inventory and every recorded SHA-256 against `original.json`. Resolve any drift with the author first. Review `upgrade.patch`, verify its hash in `review-sha256.json`, and run `git apply --check --whitespace=error` against the original working files. Take a fresh source snapshot, apply only that patch without staging, then repeat both clean installs, audits, type checks, builds, OpenAPI validation and the complete test matrix against isolated services. If integration fails, compare the post-apply hashes, check the reverse patch, and reverse only the approved delta. Restore the baseline manifests and lockfiles from the verified snapshot as needed, then reinstall with `npm ci`. Preserve unrelated edits throughout.

## Final regression and scope

| Angular 22 gate | Result |
| --- | --- |
| Backend unit and replica-set integration | 101/101 and 94/94 |
| Karma in headless Chrome | 35/35 |
| Playwright Chromium, Firefox, WebKit | 22/22 on each engine |
| Existing suite | 252 distinct cases, 296 executions |
| Additional verification, excluded from totals | One Chromium reduced-motion and password-control test, one bounded benchmark |
| Builds and types | NestJS and Angular production builds, Angular browser build and all three frontend TypeScript projects passed. Backend strict type check passed |
| Contract | OpenAPI 3.0.3, 83 operations, 66 paths, 109 schemas, 95 distinct local references. Exact traceability passed |
| CI | Workflow YAML parsed. Node 22.23.5, npm ci, all three browser installs and sequential runs, Jest VM modules and replica-set checks are represented. Hosted execution is pending Prompt 013 |

The existing tests exercised the signup and verification lifecycle, generic resend, login, restore, refresh, logout, recovery, onboarding, profile conflict, authenticated credential changes, revocation and private activity pagination. Coverage includes in-memory access credentials, HttpOnly refresh cookies, trusted origins and CSRF, single-flight and cross-tab rotation, late responses, lost-response recovery, safe navigation and fragment cleanup, current-session validation and tenant isolation. The Firefox pending-marker and WebKit account-specific cookie regressions passed. Source inspection confirmed all existing placeholder routes still share the guarded business shell. The tests exercise representative guarded navigation.

All four widths (360, 768, 1024, 1440 px) passed the existing layout checks. The additional Chromium check exercised reduced motion, all six palette tokens and keyboard password visibility at every width. The Material button styles and SCSS theme compiled on both majors. Existing settings links, native controls and inline status messages are the tested UI. No standalone Material menu or dialog is implemented in this scope. Physical Safari, iOS, assistive technology and comprehensive WCAG certification remain outside the results.

All 12 Angular 20/22 Chromium screenshot pairs have matching dimensions. Seven pairs match pixel for pixel, including both login widths, signup and the account security and success screens. Localized differences on the other five images affected at most 0.476% of pixels, around synthetic record text, times and the rendering of button labels. Side-by-side button crops retained their outlines, labels and positions. The original comparison and both login images were local evidence under the ignored Angular output directory. They are excluded from the release inventory.

The repeated benchmark recorded 428 requests and zero errors on the same Windows host and Node version. Profile-read p95 rose from 352.0 to 384.2 ms (+9.1%) against the provisional 300 ms target. Activity p95 was 267.1 ms versus 273.5 ms previously. The test used the same concurrency and synthetic workload with a separate memory-backed database and different fixture history. These measurements do not isolate a frontend effect. Continue tracking the profile-read deviation. Aggregate timings are in the evidence directory.

## Integrity and review inventory

The only new review source file is this report. The upgrade modifies the frontend package manifest and lockfile, bootstrap, cookie coordinator, one HTTP test setup, the 16 migrated component files, the CI workflow, and the ten requested documentation and instruction files. The review manifest enumerates each changed path and its hash. The original application and test sources were included in the recovery copy before migration. Test-only port substitutions were removed byte for byte before constructing the patch. All backend files and Playwright suite files match their original hashes.

The final check compared the original branch, HEAD, staged and unstaged inventories, untracked paths, stash list and all 152 SHA-256 values with the pre-worktree snapshot. The index remained empty and every value matched. The detached sibling remains at the same HEAD. No commits, stashes, merges, pushes, release tags or original-workspace integration occurred. The real-content diff and the baseline-relative patch passed whitespace validation. A targeted scan of candidate paths and content for secret files, credential patterns and private keys returned zero hits. Both original development containers remained running. The dedicated test server had no pointpal_dev database.

Independent implementation choices were the current stable patches, a detached sibling, temporary fixture-port substitutions for separate memory-backed infrastructure, the typed Web Lock return, retaining the original strict template checks, and pinning the verified Node patch in CI. Integration requires separate approval.

## Prompt 012B local integration (2026-12-12)

Prompt 012B subsequently approved and completed local integration into the original feature branch. The preceding sections describe the detached candidate at its review checkpoint. For the current workspace, see the [integration report and recovery instructions](ANGULAR-INTEGRATION-REPORT.md).

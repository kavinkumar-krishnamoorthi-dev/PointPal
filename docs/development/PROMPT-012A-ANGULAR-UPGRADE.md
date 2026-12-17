# Prompt 012A proposal

## Approval requested

Upgrade Angular tooling through Angular 21 and then Angular 22 in an isolated worktree. Keep Angular 20 in the current branch until approved. The present lockfile resolves framework 20.3.36, CLI and builder 20.3.43, Material 20.2.14 and TypeScript 5.8.3. The planned endpoint is Angular framework and Material/CDK 22.3.2, Angular CLI and build tools 22.3.1, TypeScript 6.0.x and the existing Node 22.23.5 where supported by the final dependency graph. Confirm exact patches against the registry when the work starts.

Angular CLI 20.3.43 pins pacote 21.5.1. Pacote and its node-gyp 12.4.0 path each require tar 7. Current audit ranges require tar 8.0.2 or newer. Angular CLI 22.3.0 no longer declares pacote directly. The proposal requires confirming the whole resolved tree because a direct dependency change does not prove that every indirect tar installation disappears. Applying a tar 8 override against tar 7 ranges would exceed supported dependency constraints.

## Migration work

- Snapshot the current manifest, lockfile and source diff in the isolated worktree. Capture the existing audit, browser, build and contract baselines.
- Use Angular's supported update path one major at a time. Align framework, CLI, Material, CDK and compiler tooling at each step. Validate TypeScript 6 configuration, Angular and Angular Material migrations, zoned runtime behavior, SCSS theme and Angular builder budgets.
- Keep Karma if the approved builder and plugins still support the current runner. Treat any runner replacement as a separately tested change. Retain the pinned Playwright harness, its isolated database, and same-origin proxy. Confirm Web Locks and strict session rotation across all three engines.
- Require a clean npm ci, zero high tar findings, no affected tar copies, no new production findings, and passing builds, type checks, tests and OpenAPI checks. Keep production application and browser dependency audit results separate from npm CLI tooling.

## Rollback

Discard the isolated upgrade worktree or restore the saved manifests, lockfile and framework changes in that worktree, then run npm ci and the baseline verification. The proposal has no database or API migration. Preserve the current feature branch and all existing local changes until review.

[Angular compatibility](https://angular.dev/reference/versions) | [Angular update guide](https://angular.dev/update-guide) | [tar advisory fixed in 8.0.2](https://github.com/advisories/GHSA-7c32-79xj-j3jp)

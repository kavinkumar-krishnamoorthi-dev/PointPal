# PointPal v0.2.0 final validation

**Passed locally · 17 December 2026.** The [final resume report](FINAL-RESUME-REPORT.md) supersedes the original stop decision. The candidate passed 362 application executions and seven tooling tests. Publication awaits a separate prompt. Hosted verification remains pending.

## Historical stop decision

**Blocked · 17 December 2026.** Validation stopped at the resource gate during the backend integration stage. No publication is authorized by this record. Earlier [remediation results](ATLAS-RECOVERY-REMEDIATION.md) and [owner decisions](RELEASE-ACCEPTANCE-v0.2.0.md) remain historical evidence.

## Follow-up · 17 December 2026

[PP-ENV-001, PP-CI-001 and PP-SEC-001](FINAL-VALIDATION-UNBLOCK-REPORT.md) supersede the publication holds below. The workflow and test fixture changes passed their lightweight checks. The resource hold remains. The original install, timeout and publication evidence follows.

## Preserved candidate

The starting branch was `feature/authentication` at `598525d72b70335c2bc5e0f706a10e78f4df1cbb`. Local main and develop shared the single foundation commit. Its README identifies v0.1. The candidate includes uncommitted implementation work. Its input inventory had 39 tracked modifications, one deletion of the former auth placeholder, 124 untracked files and no staged changes. All 169 files in the preceding recovery manifest verified.

A separate private snapshot contains 174 candidate inputs, a status record and a path and SHA-256 manifest. The input manifest digest is `9b0ecf8c391768e6adb6ef515705a0882c40d67b965be05269d3ec8608470c75`. This predates the documentation whitespace correction and this report. The isolated validation copy excluded the active environment, installed dependencies, logs and generated builds. The private snapshot is not a publication artifact. A final publishable inventory is outstanding.

## Completed checks

- Node 22.23.5 and npm 10.9.9 used the official npm registry. Both version 3 lockfiles used registry tarballs with SHA-512 integrity. Clean sequential npm ci installed 684 backend and 455 frontend packages. Both complete npm ls checks exited zero and all four manifest and lockfile hashes matched the input snapshot.
- Docker reported the existing MongoDB and Mailpit containers healthy. The local writable replica-set and Mailpit check passed. Browser executables were present. Initial available physical memory was about 749 MiB and available commit about 2.54 GiB. Windows reported a 19,199 MiB paging file. C and P had about 42.7 and 125.4 GiB free respectively.
- All 131 backend unit tests passed. The integration command exited 1 after 12,152 seconds. Six suites passed and one failed. Of 96 tests, 94 passed and two exceeded their timeouts in the registration suite. These involved migration 005 retry and PIN validation, and GST onboarding persistence with tenant isolation. Exclude the entire interrupted integration run from final successful totals.

## Stop condition

Available Windows commit dropped from 2,258 MiB at integration startup to about 741 MiB while the process was active. The elapsed interval included a multi-hour gap in observations. Wall and monotonic duration readings agreed within 0.004 seconds across the command. No precise cause for either timeout has been established. The process exited before any manual termination. The remaining suites did not start. No Windows configuration was changed.

Resume with adequate sustained resources and an uninterrupted test window. Repeat the complete integration suite with the original timeouts and investigate any recurrence. Run Angular and all four browsers serially. Finish builds, type checks, contract validation, local dry run, fresh audits, read-only Atlas comparison and a final publication scan. The previous 287 distinct cases and 362 passing executions do not establish a fresh candidate pass.

## Publication holds

The authenticated read-only check matched the approved public origin, with main as the configured default and zero branches and tags. The planned feature branch is `feature/authentication` and the draft PR base is `main`. Actions was enabled with read-default workflow permissions. Both versions of CI trigger on push and pull request. The foundation uses floating Node 22 and npm install. The candidate pins Node 22.23.5 and uses npm ci. Neither workflow verifies hosted tooling before installation.

The validation shell used npm 10.9.9 with tar 7.5.22. An additional user installation contained npm 11.14.1 with tar 7.5.13. Both precede the 8.0.2 fix for [GHSA-7c32-79xj-j3jp](https://github.com/advisories/GHSA-7c32-79xj-j3jp). Restricted local use remains the approved scope. Hosted versions were not observed. Obtain an approved way to prevent the unchanged foundation workflow from installing before verification. Require both candidate matrix jobs to verify the active Node version, resolved npm executable, npm version and its own bundled tar against the approved scope before any installation. Fail closed on unknown or unaccepted exposure.

The preliminary scan found no configured secret matches in the candidate or scanned local Git objects. The environment remained ignored and untracked. Four test files contain complete GSTIN-formatted fixtures. Their presence requires resolution under the publication exclusion before staging. No values are included here. No test source, CI workflow, repository setting, database schema or dependency was changed. No GitHub workflow, push, PR or deployment ran.

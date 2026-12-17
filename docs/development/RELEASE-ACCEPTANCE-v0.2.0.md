# PointPal v0.2.0 release acceptance review

17 December 2026 · `feature/authentication` · Accepted development milestone

**Development milestone accepted. Local release validation passed.** Owner UAT passed 19/19 with no observations. [Recovery remediation](ATLAS-RECOVERY-REMEDIATION.md) passed 362/362 executions and the Sandbox restart checks. Publication and public production deployment have not occurred.

## Acceptance evidence

| Evidence | Result | Source and limits |
| --- | --- | --- |
| Owner UAT | **19/19 passed** | [Individual results](MANUAL-UAT.md) retain round 1 with 15 passes, one failure and three pending checks. The owner subsequently confirmed successful recovery, GST onboarding, session restoration and multi-tab operation. |
| PP-AUTH-001 | Closed | Successful owner recovery retest and login. One completed reset audit was present at closure. The historical 500 cannot be assigned a definitive cause. |
| PP-AUTH-002 | Closed | Restoration, concurrent tabs and logout passed. A 401 ends the session. When rotation may have completed but the response is uncertain, the client blocks protected access and requires explicit login to avoid refresh-token replay. |
| PP-INFRA-001 | Earlier outage closed, trigger unknown | [17 December investigation](ATLAS-CONNECTIVITY-DIAGNOSTICS.md) and [earlier evidence](UAT-DEFECT-REPORT.md). Keep the original TLS trigger and individual HTTP 500 causes unattributed. |
| PP-INFRA-002, PP-INFRA-003, PP-DIAG-001, PP-DIAG-002 | Closed for development | Initial open, two subsequent outages, interrupted lease, no mutation replay, safe diagnostics and recovery passed locally. Both UAT businesses matched after the controlled restart. |
| Current regression | **362/362 executions** | 131 backend unit, 96 integration, 35 Angular unit and 25 cases on each of four browsers. 287 distinct cases. [Validation and rerun history](ATLAS-RECOVERY-REMEDIATION.md) |
| Previous local regression | **350/350 executions** | 120 backend unit, 95 replica-set integration, 35 Angular unit and 25 browser cases on each of Edge, Chromium, Firefox and WebKit. These are prior results. No clean install, build, regression, performance test or hosted run was repeated at closure. |

### Final GST verification · 17 December 2026

**Persistence discrepancy resolved.** The owner completed onboarding with a separate GST account. [Read-only checks](../VALIDATION.md) confirmed two distinct verified owners, two completed tenants and two owner-linked onboarding events. The new regular GST wholesale business has its own outlet and settings. The original retail business remains unregistered and has no GSTIN. Its outlet and settings were last updated before the GST tenant existed.

The final manual result remains **19/19**. Direct and proxied readiness returned 200. All three Atlas members passed TLS and discovery, and the metadata matched the final migration plan with zero pending operations.

### Historical closure checks · 16 December 2026

- Liveness, direct and Angular-proxied readiness, login and recovery URLs returned HTTP 200. Mailpit returned HTTP 200 and SMTP 220. The running API had connections to all three Sandbox members and no local MongoDB sockets. Current API logs showed no repeated database or worker errors.
- All three members passed certificate and hostname verification over TLS 1.3. The replica set matched DNS. The permanent runtime identity had only the expected Sandbox grants. The schema matched the approved definitions, including 28 application collections, one ledger, 86 indexes, nine validators and migrations 001–005.
- **GST clarification at initial closure.** The owner confirmed submitting a separate GST business to this same Sandbox. Read-only checks across all statuses found one user, tenant, owner membership, outlet and settings record. The single linked business was non-GST. There were zero regular GST and zero composition settings, one signup, one verification and one onboarding completion in the audit log. No additional tenant references appeared in the inspected audit, membership, outlet, settings or outbox records. The GST business could not be verified. Submission, successful persistence and later removal cannot be distinguished from this snapshot. No deletion is established.
- The prior Mailpit container stop left earlier messages in temporary files outside the current inbox. Its active inbox cannot serve as a durable audit archive. Retain sanitized evidence separately and use fresh links. No test account, password change, mail submission or database mutation was initiated by this review.
- [Validation](../VALIDATION.md) records the audit scope and working-tree checks. The review used local evidence and read-only remote inspection. No staging, commit, publication or deployment occurred.

## Dependencies and build tooling

The 17 December rerun of the 16 December npm audits confirmed the same findings in each project's lockfile. Counts include affected dependent packages and can overlap by advisory.

| Project | Production, excluding dev | Full, including dev | Remaining development exposure |
| --- | ---: | ---: | --- |
| Angular frontend | 0 | 5 moderate | Karma and build tooling through glob |
| NestJS backend | 0 | 18 moderate | Jest and coverage tooling through glob and minimatch |

Both production audits exited 0. Both full audits exited 1. Neither full audit reported high or critical findings. Keep test inputs, discovery patterns and worktrees trusted. Review supported upstream fixes and rerun both audit modes before a candidate commit. See [dependency paths](GITHUB-RELEASE-PREPARATION.md).

**Local npm risk.** Neither project lockfile contains tar. The normal Windows user shell selected npm 11.14.1 with tar 7.5.13. The Node 22.23.5 distribution and isolated shell used npm 10.9.9 with tar 7.5.22. Both are affected by [GHSA-7c32-79xj-j3jp](https://github.com/advisories/GHSA-7c32-79xj-j3jp), a high-severity resource exhaustion issue fixed in tar 8.0.2. npm processes archives outside project dependency trees. Require trusted registry inputs and reviewed integrity-locked dependencies. The owner accepted restricted local use pending remediation.

**Hosted tooling risk.** The [workflow](../../.github/workflows/ci.yml) uses Node 22.23.5 and npm ci in both jobs, including a second backend install in the frontend job. The distributed npm bundle indicates exposure. Actual runner versions and results remain unverified. Push and pull request events can trigger installs. The owner’s acceptance requires tooling preflight before the first workflow-triggering push. Review explicit read-only token permissions, checkout credential persistence and job timeouts. Capture actual runner versions and both job results for the candidate commit.

## Performance and deployment limits

The [last integrated local benchmark](PERFORMANCE-REPORT.md) measured profile GET p50/p95/p99 of 258.2/360.2/367.8 ms across 100 profile reads with 20 concurrent requests. **p95 missed the 300 ms target by 60.2 ms (20.1%).** The prior run had zero HTTP errors across 428 total requests. The benchmark labels the target provisional. The owner accepted this deviation for development. The target remains 300 ms. Profile scoped reads and repeat on representative infrastructure before accepting a fix. Preserve current-session and tenant checks.

Public production remains blocked by the following work.

- Validate a separate production Atlas and AWS environment, HTTPS, browser headers including CSP and HSTS, origin controls, managed keys and rotation, distributed rate limits, production email and alerting. Establish backup policy, tested restore and reconciliation, recovery objectives and rollback. The free Sandbox has no configured backups.
- Complete legal terms and versioned acceptance, privacy and retention decisions, accessibility checks, supported physical browser/device testing and representative capacity validation. Reassess tooling and hosted CI against the actual production build.
- Keep writes disabled for the 19 collections without server validators until their modules install and test versioned rules. See the [collection matrix](ATLAS-SANDBOX-PREFLIGHT.md). The business shell remains a placeholder. Authentication acceptance does not certify billing, stock posting, tax calculations or statutory compliance.

## Owner decisions · 17 December 2026

1. Accepted v0.2.0 as a development milestone with 19/19 owner UAT passes.
2. Temporarily accepted the five frontend and 18 backend moderate development dependency findings.
3. Accepted restricted local npm tooling use pending remediation.
4. Accepted hosted npm tooling risk subject to preflight verification.
5. Accepted profile GET p95 of 360.2 ms against 300 ms for development.
6. Accepted temporary Mailpit storage and its message retention limits.
7. Deferred the remaining 19 server-side validators to their corresponding modules. Install and test each before enabling its writes.
8. Authorized initial `main` creation at verified foundation `598525d72b70335c2bc5e0f706a10e78f4df1cbb`.
9. Authorized publication of `feature/authentication` and a draft pull request targeting `main` for this milestone.
10. Required investigation of recurring backend errors before publication. The investigation found that a failed initial database connection can leave the API offline after connectivity returns.
11. Kept public production deployment blocked.
12. Kept repository visibility unchanged.

## Additional owner approvals · 17 December 2026

1. Temporarily disable and restore GitHub Actions solely to publish the approved foundation safely. Defer all remote changes to a separately instructed publication stage. Follow the [publication sequence](GITHUB-RELEASE-PREPARATION.md).
2. Add hosted npm tooling verification before installation in every candidate CI job.
3. Replace complete GSTIN literals in test fixtures with synthetic generation while retaining coverage and production validation.
4. Inspect Windows resources read-only. No system configuration changes are authorized.
5. Temporarily suspend only unnecessary PointPal development or test processes if needed and restore them after validation. Preserve all data and unrelated processes.

## Final release validation

The [unblock report](FINAL-VALIDATION-UNBLOCK-REPORT.md) records the resource hold. The authenticated 17 December check confirmed the expected public repository, write permission and no branches or tags. Actions remained enabled. The foundation workflow must never run during branch initialization.

The [final resume report](FINAL-RESUME-REPORT.md) closes the resource and fixture holds after 369/369 executions across 294 distinct cases, unchanged audit findings, matching UAT fingerprints and publication scans. Hosted verification must pass before installation in each job when the approved PR is opened. The earlier 12 decisions still apply. Wait for the publication prompt.

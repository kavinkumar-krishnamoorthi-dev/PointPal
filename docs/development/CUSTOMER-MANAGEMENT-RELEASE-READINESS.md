# Customer Management v0.4.0 · release readiness

25 December 2026 IST · Prompt 031 · **[v0.4.0 development pre-release](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/releases/tag/v0.4.0) published.** Deployment and Atlas not authorized. See [publication](#publication). See the [release notes](../releases/v0.4.0.md).

[Integration, regression and performance](CUSTOMER-MANAGEMENT-INTEGRATION-VALIDATION.md) · [Manual checklist](CUSTOMER-MANAGEMENT-MANUAL-UAT.md) · [Security reassessment](DEPENDENCY-SECURITY.md) · [Implementation tracker](CUSTOMER-MANAGEMENT-IMPLEMENTATION.md)

## Acceptance

- CM-01–11 have integrated Angular, Nest and local replica-set evidence for the ten approved API operations. CM-12 remains a selection and snapshot boundary. No financial actions, fabricated balances or exports.
- Owner option 1 authorized only isolated automated migration fixtures. Tests verified the 007 successor and recovery. Two older empty-database scenarios rely on prior evidence. No Atlas or ordinary application database use.
- All 60 browser cases passed on all three engines in one uninterrupted run each on 24 December. Four earlier failed attempts are retained below. No business logic, packages, runtime controls or timeouts changed.
- Physical devices, true browser zoom and assistive technology remain unverified. Review these limits alongside owner accessibility observations. Mailpit is temporary local delivery. Relaunching UAT creates a fresh fixture.

## Defect and risk register

| Reference · severity | Area and evidence | Cause, action and retest | Disposition |
|---|---|---|---|
| CM-029-WK · medium | Four historical WebKit Settings failures | A timer interruption coincided with outlet, inbox and signup failures. The Windows log shows the host in [Modern Standby](CUSTOMER-MANAGEMENT-INTEGRATION-VALIDATION.md#interrupted-runs) for most of that run. All six Settings cases passed in every later attempt. | Environment interruption. Not reproduced. |
| CM-030-SIG · medium | Initial signature upload verification failed in WebKit and Chromium | A single assertion covered proof, private media processing and UI refresh. Chromium recorded a successful upload after 5,013 ms, beyond the former combined wait. Test now checks HTTP 200 on each PUT and then the unchanged UI assertion, matching logo verification. Both saves passed per engine. | Test sequencing corrected. Six later saves took 2.0 to 3.6 s. Original WebKit response timing unknown. |
| CM-030-BANK · medium | WebKit replacement Save stayed disabled in the focused run | The editor schedules focus on the next frame. A race with immediate typing is plausible. The original failing field was not recorded. Test now checks heading focus, both numbers by boolean comparison and Save readiness. Passed on all three engines, including the later full runs. | Cause unconfirmed. Monitor in UAT. |
| CM-031-ONB · low | Intermittent WebKit onboarding test failure in hosted CI mode | [Reproduced and diagnosed](CUSTOMER-MANAGEMENT-INTEGRATION-VALIDATION.md#release-candidate-verification). The test typed before the wizard moved focus to the step heading. | Test synchronization corrected. 40/40 with the check and 26/26 on each engine. |
| CM-030-FF · low | Firefox thermal context teardown | Timeout coincided with a logged standby period. All three widths passed on a fresh fixture and in the later full run. No failed layout assertion. | Environment interruption. |
| CM-030-PERF · high | Timeouts across all six operations | All three interrupted attempts overlap logged standby periods. An uninterrupted repeat of the same workload measured 7,440 requests with zero errors and all six p95 values between 297.9 and 317.6 ms. See [measurements](CUSTOMER-MANAGEMENT-INTEGRATION-VALIDATION.md#performance). | Resolved for local acceptance. Production capacity unmeasured. |
| CM-030-DEV · moderate | Backend development graph | Ten npm entries, three underlying glob/minimatch advisories, eight transitive Jest entries. Development-only tree verified. Both production audits and frontend full audit clean. | [Accepted by the owner](DEPENDENCY-SECURITY.md#prompt-031--v040-development-pre-release) for the v0.4.0 development pre-release only. |
| CM-030-CLI · high | Host npm bundled tar 7.5.22 | Archive denial of service exposure. Preserve trusted archives, lock digests and preflight. Seven tests and both project checks passed. | [Accepted by the owner](DEPENDENCY-SECURITY.md#prompt-031--v040-development-pre-release) for the v0.4.0 development pre-release only. |

## Decisions required

1. **Closed 25 December 2026 IST.** The owner [approved UAT](CUSTOMER-MANAGEMENT-MANUAL-UAT.md#owner-approval) overall. Individual results, browsers and devices were not itemized and no defect was reported. This approval does not cover items 2 to 4.
2. Accept or resolve the remaining accessibility and environment limitations in the integrated record. The local performance gate is met.
3. **Closed 25 December 2026 IST for the development pre-release.** The owner accepted both findings. No v0.3.0 exception transfers. Reassess on any dependency or toolchain change, before release and before production.
4. Prompt 031 local preparation was authorized on 25 December 2026 IST. The owner then authorized one local commit, the feature branch push and a pull request to main, conditional on passing reruns. The owner later authorized the merge, tag and pre-release, each conditional on passing CI. Deployment and Atlas changes still await explicit owner authorization.

External migrations require independent approval and guarded execution. Production also requires operational key custody, retention and recovery checks, appropriate tax and accessibility review and authorization for each deferred collection before writes. Local UAT grants none of these permissions.

## Publication

25 December 2026 IST · Prompt 031 · Owner authorized each step.

| Step | Result |
|---|---|
| Release commit | `3cbeaed7a03606e5d4dfef5a62b7a8dbae8e6479` |
| Pull request | [#3](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/pull/3) merged as `5d588a45ad3f50e8d481787fc3d29c19997ad4f4`, with a tree identical to the release commit |
| Tag | Annotated `v0.4.0` on the merge commit |
| Release | [Development pre-release](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/releases/tag/v0.4.0), 01:31 IST |

| Hosted CI run | Commit | Result |
|---|---|---|
| [Branch push](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/51655161584) | `3cbeaed` | Passed |
| [Pull request](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/51655167658) | `3cbeaed` | Passed |
| [Main](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/51656029413) | `5d588a4` | Passed |
| [Tag](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/51656879627) | `5d588a4` | Passed |

Each run passed 131 backend unit tests, 96 integration tests and 26 browser cases on each of three engines. Each skipped the 34 browser cases that need the isolated local fixture, including all customer cases. Those have local evidence only.

This record was added after the tag, so documents inside `v0.4.0` show the earlier authorization state. No deployment and no Atlas access took place.

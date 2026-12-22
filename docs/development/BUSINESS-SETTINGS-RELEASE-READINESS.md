# Business Settings release readiness

22 December 2026 IST · Prompt 025A · **Owner UAT and limited development pre-release risk acceptance recorded.** See the [integration and defect evidence](BUSINESS-SETTINGS-INTEGRATION-VALIDATION.md), [owner approval](BUSINESS-SETTINGS-MANUAL-UAT.md) and [release notes](../releases/v0.3.0.md).

## Decision record

| Gate | Disposition |
|---|---|
| Functional scope | BS-01 through BS-11 are present in the local candidate. All eleven Settings operations are mapped in [traceability](../API-traceability.md#business-settings-design-trace). No new user-facing option, dependency or fiscal behavior is approved here. |
| Manual acceptance | The owner approved Prompt 024 manual UAT at milestone level. No per-row results were supplied. Screen-reader and native zoom review remain separate. |
| Thermal | Keep only A4 and 80 mm selectable. The 58 mm comparison is a CSS trial only. Any future activation requires owner and contract approval. Physical printer verification precedes any compatibility claim. |
| Performance | Use the [measured results](BUSINESS-SETTINGS-INTEGRATION-VALIDATION.md#performance) for the local candidate. Agree service-level budgets, concurrency profile and representative deployment measurements before production. A synthetic single-client test cannot close the prior profile deviation in the deployed environment. |
| Security | [Prompt 025A acceptance](DEPENDENCY-SECURITY.md#prompt-025a--v030-development-pre-release) is restricted to the ten confirmed backend development findings and pinned npm tar exposure for v0.3.0. Require trusted runner and verified native decoder provenance on the target platform. |
| Operations | Before production, assign encryption and receipt key custody, rotation, historical access and retention. Confirm private storage lifecycle, Linux deployment isolation, distributed throttling, reverse-proxy body limits, monitoring and recovery. Mailpit is temporary and restricted to local testing. |
| Statutory and financial | Specialist disposition is required before production for registration, tax treatment, pricing, rounding, series rules, invoice particulars and signatures. Future posting must use the transaction and fiscal fence contract. No real documents were issued. |
| Publication | Prompt 025 authorizes the feature push, PR, regular merge, annotated tag and GitHub pre-release after the gates pass. Preserve both feature refs. Verify the exact commits and both CI jobs on every publication event. Deployment remains excluded. |

## Prompt 025 candidate review

The baseline is `939b9e9c685365f2a8253e9188ef1b98ae666897` on local main, remote main and the uncommitted feature branch. At entry, the public repository had no matching remote feature ref, PR, v0.3.0 tag or release. Main is the default branch. The active workflow runs on push and pull request, uses read-only contents access, checks out the PR head and verifies the pinned distribution and lock before installation. No server branch protection or active main rules were reported. Enforce both successful jobs before merging regardless.

The 176-path candidate delta includes 84 backend paths, 59 frontend paths, 28 documentation paths and the root README, changelog, VERSION, approved workflow guidance in AGENTS.md and the approved backend digest in the preflight script. The retired Settings placeholder is replaced by the feature routes. No workflow file, real environment, migration credential, private image, archive or generated test output is part of the candidate. The local [024 results](BUSINESS-SETTINGS-INTEGRATION-VALIDATION.md) include guarded suites outside hosted discovery. Hosted browser jobs use the default authentication fixture and three engines. Do not report them as coverage of the opt-in 006 and media workflows or Edge.

The fresh production audits returned zero findings. The development audits returned ten moderate affected backend packages and zero frontend findings. The remaining advisory IDs are GHSA-3g3m-2fjr-6pw4, GHSA-c859-jr93-m5j4 and GHSA-g3hv-75wg-m249. The reported reduction occurred without a dependency change. Keep the previous results below as historical evidence. The separate host tar risk remains. The validated lock digests and owner approval of a digest edit do not establish residual risk acceptance for this public milestone. Hold staging and publication until explicit v0.3.0 risk acceptance or remediation.

## Prompt 025A decision

The owner's explicit acceptance supersedes the Prompt 025 hold above for this development pre-release only. Registry audit results match the documented ten moderate development entries. Production findings remain zero. All seven local preflight tests and both digest checks passed. No additional risk exception was needed. Require successful hosted checks and tooling evidence at each exact SHA before proceeding. Reassess the remaining findings before the next release and before production deployment.

## Prompt 024 dependency and security disposition

| Severity | Evidence and exposure | Required action |
|---|---|---|
| Moderate · existing | Both production-only audits returned zero. Full audits returned 18 backend and five frontend affected packages, all moderate. Backend glob and minimatch references are GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-c859-jr93-m5j4 and GHSA-g3hv-75wg-m249. Frontend glob reports GHSA-c6wh-w8c3-cv3g. Counts represent packages including dependents. | Retain restricted build inputs. Track supported upstream fixes. Reconfirm residual risk for this milestone. |
| High · existing host tooling exception | Node 22.23.5, npm 10.9.9 and bundled tar 7.5.22 reported `accepted-vulnerable` under both pinned lock digests. This is separate from the application audits. | Keep the exact preflight gate. Reassess the runner, archive handling and current exception before publication. Do not generalize this acceptance to another distribution or digest. |
| Operational · release gate | Local image processing and private storage have host-specific trust boundaries. The media and key recovery exercise remains deferred. | Require production storage and key recovery proof before rollout. The synthetic BSON migration rehearsal covers only the tested database fixture. |

Both `npm.cmd ls --all --json` graphs reported zero problems. `npm.cmd audit --omit=dev --json` and `npm.cmd audit --include=dev --json` used the existing locks. `npm.cmd audit signatures` verified registry signatures on 688 backend and 455 frontend packages, with 69 and 172 verified attestations respectively. These results do not establish that all transitive code is safe. See [dependency history](DEPENDENCY-SECURITY.md).

## Atlas boundary

Local UAT uses a new guarded 006 test namespace. Atlas migration 006 remains deferred. No Atlas reads, exports, credentials, privilege changes or writes were needed. The local inventory leaves 16 collection validators deferred after 006. Do not infer current Sandbox inventory from the local result. The historical Atlas interruption remains an operational risk.

If an Atlas comparison becomes a release condition, obtain separate approval for the target, maintenance window and permitted actions. Reuse the [existing migration design](BUSINESS-SETTINGS-MIGRATION-DESIGN.md), guarded runner, legacy payment screening and approved recovery conditions. Keep the permanent runtime identity separate. No automated test may use Atlas.

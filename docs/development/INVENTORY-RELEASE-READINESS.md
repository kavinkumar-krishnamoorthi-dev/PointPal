# Inventory v0.6.0 · release readiness

27 December 2026 IST · Prompt 044 · **[v0.6.0 development pre-release](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/releases/tag/v0.6.0) published.** See [publication](#publication).

[Release notes](../releases/v0.6.0.md) · [Integration evidence](INVENTORY-INTEGRATION-VALIDATION.md) · [Atlas record](ATLAS-UPGRADE-009-RUNBOOK.md) · [Tracker](INVENTORY-IMPLEMENTATION.md)

## Gates

| Gate | State |
|---|---|
| Automated regression | Passed locally. See [candidate verification](#release-candidate-verification) |
| Owner approval of the screens | "i accept the inventory screens", 27 December 2026 IST. Results were not itemized |
| Migration 009 on Atlas | [Applied and verified](ATLAS-UPGRADE-009-RUNBOOK.md) on 27 December 2026 IST, without a backup |
| Portal on the upgraded Sandbox | The owner reported that Settings, Customers, Products and Inventory open fine. No stock entry has been saved there |
| Dependency findings | Accepted by the owner on 27 December 2026 IST for the v0.6.0 development pre-release only. Unchanged since v0.5.0. See the [reassessment](DEPENDENCY-SECURITY.md#prompt-044--v060-reassessment) |
| Branch push and pull request to `main` | [PR 10](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/pull/10) merged as `629a98f`. Hosted CI passed on the branch, the pull request and main |
| Tag and pre-release | Published with owner authorization |

## Risks

| Reference · severity | Finding | Disposition |
|---|---|---|
| IM-044-VALUE · medium | Stock valuation, rounding, and input credit on lost, damaged or gifted goods have no specialist review | Open. Required before statutory use |
| IM-044-LOCK · medium | The first stock entry permanently locks GST registration, GSTIN and state. No dated change exists | Open. Accepted for the pre-release by N02. Required before real business use |
| IM-044-BACKUP · medium | The Atlas Sandbox has no backup from before 009 | Waived by the owner. Take a backup before any real data |
| IM-044-LOAD · low | Ten simultaneous saves for one business reached 1.4 seconds at the 95th percentile | By design, saves for one business run one at a time. Measure again before Sales |
| IM-044-A11Y · medium | Screen readers, physical devices and native zoom are unverified | Open. No conformance claimed |

## Release candidate verification

27 December 2026 IST · Local replay of the hosted CI steps with the v0.6.0 records in place. Packages were not reinstalled. These repeat existing tests and add no distinct cases.

| Check | Result |
|---|---|
| CI preflight | 7/7 and both project checks passed |
| Registry audits | Zero production findings in both projects and zero in the complete frontend graph. Ten moderate backend development entries, unchanged |
| Backend build, type check and unit | Passed, 131/131 |
| Backend integration | First run 94/96. After the test correction below, 96/96 on three consecutive runs |
| OpenAPI | Passed. 101 operations, 82 paths, 162 schemas |
| Live responses against the 1.4.0 contract | Inventory 1/1 and Products 1/1. The first start lacked an isolated-database setting and was refused by its guard |
| Atlas target tests for 008 and 009 | 8/8, on local data |
| Angular type check, unit and browserTest build | Passed, 148/148 |
| Hosted CI browser mode | 26 passed and 51 skipped on each of Chromium, Firefox and WebKit |

The 51 skipped cases need the isolated local fixture and include every product and inventory case. They passed locally in stage 043. A green hosted run is not inventory browser coverage.

### Test correction

Two integration tests returned 503 in the first run. Both failed on the first request to a newly started app. The API refuses requests until its database schema check finishes, but the tests waited only for the connection. One of 20 normal local starts showed this gap. With the check slowed by 700 ms, the old wait returned 503 in 5 of 5 starts and the corrected wait returned 200 in 5 of 5.

The six integration files now wait for the app's own ready state through `backend/test/ready.cjs`. Application code, assertions and test time limits are unchanged. The same gap fits the single 503 left unexplained in Prompt 041, although that run was not reproduced.

## Publication

27 December 2026 IST · Prompt 044 · Owner authorized each step.

| Step | Result |
|---|---|
| Release candidate | [PR 10](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/pull/10), `96ed649` merged as `629a98fa3e6b723d3f0ad7d0d104ae1fd5acba53` |
| Tag | Annotated `v0.6.0` on `629a98f` |
| Release | [Development pre-release](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/releases/tag/v0.6.0) |

| Hosted CI run | Commit | Result |
|---|---|---|
| [PR 10 branch](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/52134287350) | `96ed649` | Passed |
| [PR 10](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/52134297705) | `96ed649` | Passed |
| [Main](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/52135715989) | `629a98f` | Passed |
| [Tag](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/52137308022) | `629a98f` | Passed |

This section was added after the tag, so documents inside `v0.6.0` show the earlier authorization state. No AWS deployment took place.

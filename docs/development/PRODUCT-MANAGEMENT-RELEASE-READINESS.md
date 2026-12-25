# Product Management v0.5.0 · release readiness

25 December 2026 IST · Prompt 038 · **[v0.5.0 development pre-release](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/releases/tag/v0.5.0) published.** See [publication](#publication). [Release notes](../releases/v0.5.0.md) · [Integration evidence](PRODUCT-MANAGEMENT-INTEGRATION-VALIDATION.md) · [Owner checklist](PRODUCT-MANAGEMENT-MANUAL-UAT.md) · [Tracker](PRODUCT-MANAGEMENT-IMPLEMENTATION.md)

## Gates

| Gate | State |
|---|---|
| Automated regression | Passed locally |
| Owner approval of the screens | "Products approved", 25 December 2026 IST. No hands-on results were reported before publication, locally or on Atlas |
| Dependency findings | Accepted by the owner on 25 December 2026 IST for the v0.5.0 development pre-release only. See the [reassessment](DEPENDENCY-SECURITY.md#prompt-038--v050-reassessment) |
| CSV import | Deferred by the owner to a later release |
| Branch push and pull request to `main` | [PR 7](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/pull/7) merged as `ed2584c`. Hosted CI passed on the branch, the pull request and main |
| Tag and pre-release | Published with owner authorization |
| Migration 008 on Atlas | [Applied and verified](ATLAS-UPGRADE-008-RECORD.md) on 25 December 2026 IST, without a backup |

## Risks

| Reference · severity | Finding | Disposition |
|---|---|---|
| PM-037-MEM · medium | About 700 old test databases exhausted the 2 GB Docker memory and stopped MongoDB twice | Local environment only. Tests moved to a new container. The old data is kept |
| PM-037-LIMIT · low | A full browser run uses up the password confirmation allowance of 20 per address in 15 minutes | The limit is unchanged. The journey case runs alone |
| PM-038-TAX · medium | HSN/SAC rules, tax unit codes and MRP duties have no specialist review | Open. Required before statutory use |
| PM-038-A11Y · medium | Screen readers, physical devices and native zoom are unverified | Open. No conformance claimed |

## Release candidate verification

25 December 2026 IST · Local replay of the hosted CI steps with the v0.5.0 records in place. Packages were not reinstalled. These repeat existing tests and add no distinct cases.

| Check | Result |
|---|---|
| CI preflight | 7/7 and both project checks passed |
| Registry audits | Zero production findings in both projects. Ten moderate backend development entries, unchanged |
| Backend build, type check and unit | Passed, 131/131 |
| Backend integration | 96/96 |
| OpenAPI | Passed. 98 operations, 79 paths, 155 schemas |
| Live responses against the 1.3.0 contract | 1/1. The first start lacked the isolated-database setting and was refused by its guard |
| Angular type check, unit and browserTest build | Passed, 139/139 |
| Hosted CI browser mode | 26 passed and 44 skipped on each of Chromium, Firefox and WebKit |

The 44 skipped cases need the isolated local fixture and include every product case. They passed locally in stage 037. A green hosted run is not product browser coverage.

## Publication

25 December 2026 IST · Prompt 038 · Owner authorized each step.

| Step | Result |
|---|---|
| Release candidate | [PR 7](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/pull/7), `b31dc96` merged as `ed2584c` |
| Atlas target and 008 record | [PR 8](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/pull/8), `02955f4` merged as `0fc1fc2260889106cfdf45df87ddb5279168d185` |
| Tag | Annotated `v0.5.0` on `0fc1fc2` |
| Release | [Development pre-release](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/releases/tag/v0.5.0) |

| Hosted CI run | Commit | Result |
|---|---|---|
| [PR 7 branch](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/51802522502) | `b31dc96` | Passed |
| [PR 7](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/51802530043) | `b31dc96` | Passed |
| [Main](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/51806340621) | `ed2584c` | Passed |
| [PR 8 branch](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/51818590538) | `02955f4` | Passed |
| [PR 8](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/51818597064) | `02955f4` | Passed |
| [Main](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/51819284737) | `0fc1fc2` | Passed |
| [Tag](https://github.com/kavinkumar-krishnamoorthi-dev/PointPal/actions/runs/51819961151) | `0fc1fc2` | Passed |

This section was added after the tag, so documents inside `v0.5.0` show the earlier authorization state. No AWS deployment took place.

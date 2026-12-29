# Suppliers and Purchases v0.7.0 · release readiness

29 December 2026 IST · Prompt 051 · **Not released.** Migration 010 is applied to the Atlas Sandbox and verified. Nothing was pushed.

[Integration evidence](PURCHASES-INTEGRATION-VALIDATION.md) · [Atlas runbook](ATLAS-UPGRADE-010-RUNBOOK.md) · [Tracker](PURCHASES-IMPLEMENTATION.md)

## Gates

| Gate | State |
|---|---|
| Automated regression | Passed locally in [stage 050](PURCHASES-INTEGRATION-VALIDATION.md) |
| Owner approval of the screens | Accepted 29 December 2026 IST. Individual trial results were not reported |
| Atlas target for migration 010 | [Passed on local data](ATLAS-UPGRADE-010-RUNBOOK.md#local-evidence) |
| Backup decision | [Waived by the owner](ATLAS-UPGRADE-010-RUNBOOK.md#1-backup-decision) on 29 December 2026 IST |
| Migration 010 on Atlas | [Applied and verified](ATLAS-UPGRADE-010-RUNBOOK.md#7-verify) on 29 December 2026 IST, without a backup. Temporary access removed |
| Portal on the upgraded Sandbox | Not started. The four purchase keys are set |
| Dependency findings | Open. The v0.6.0 acceptance does not carry forward |
| Release notes, version numbers and final design documents | Not started. Prepare after the Atlas upgrade |
| Release candidate replay of the hosted CI steps | Not started |
| Branch push and pull request to `main` | Not authorized |
| Merge, tag and pre-release | Not authorized |

## Owner decisions

1. **Backup before 010.** Decided on 29 December 2026 IST: no backup.
2. **Dependency findings.** Two sets need a fresh decision for v0.7.0. The ten moderate backend entries come from development tools. The high severity tar 7.5.22 finding comes with npm 10.9.9 and concerns package installation. Neither is part of the running application. The 28 December audits found zero production findings. See the [mitigations](DEPENDENCY-SECURITY.md).
3. **Publication.** Push, pull request, merge, tag and release are separate approvals.

## Risks

| Reference · severity | Finding | Disposition |
|---|---|---|
| PU-051-TAX · medium | Input credit, GST on discounts and freight, rounding, and cancelling after a tax period have no specialist review | Open. Required before tax filing |
| PU-051-LOCK · medium | The first posted bill or stock entry permanently locks GST registration. No dated change exists | Open. Required before real business use |
| PU-051-BACKUP · medium | The Atlas Sandbox has no recorded backup | Waived by the owner for 010. Take a backup before any real data |
| PU-051-WEBKIT · low | Once on WebKit, the amount owed did not update within five seconds after a payment reversal | Cause not proven. Later runs passed. See the [record](PURCHASES-INTEGRATION-VALIDATION.md) |
| PU-051-A11Y · medium | Screen readers, physical devices and native zoom are unverified | Open. No conformance claimed |

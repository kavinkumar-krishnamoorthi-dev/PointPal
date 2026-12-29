# Suppliers and Purchases v0.7.0 · release readiness

29 December 2026 IST · Prompt 051 · **Release candidate prepared locally. Not published.** Migration 010 is applied to the Atlas Sandbox and verified.

[Release notes](../releases/v0.7.0.md) · [Integration evidence](PURCHASES-INTEGRATION-VALIDATION.md) · [Atlas runbook](ATLAS-UPGRADE-010-RUNBOOK.md) · [Tracker](PURCHASES-IMPLEMENTATION.md)

## Gates

| Gate | State |
|---|---|
| Automated regression | Passed locally in [stage 050](PURCHASES-INTEGRATION-VALIDATION.md) |
| Owner approval of the screens | Accepted 29 December 2026 IST. Individual trial results were not reported |
| Atlas target for migration 010 | [Passed on local data](ATLAS-UPGRADE-010-RUNBOOK.md#local-evidence) |
| Backup decision | [Waived by the owner](ATLAS-UPGRADE-010-RUNBOOK.md#1-backup-decision) on 29 December 2026 IST |
| Migration 010 on Atlas | [Applied and verified](ATLAS-UPGRADE-010-RUNBOOK.md#7-verify) on 29 December 2026 IST, without a backup. Temporary access removed |
| Portal on the upgraded Sandbox | The owner reported on 29 December 2026 IST that Settings, Customers, Products, Inventory, Suppliers and Purchases open fine. No supplier or bill has been saved there |
| Dependency findings | Accepted by the owner on 29 December 2026 IST for the v0.7.0 development pre-release only. See the [reassessment](DEPENDENCY-SECURITY.md#prompt-051--v070-reassessment) |
| Release notes, version numbers and final design documents | Prepared |
| Release candidate replay of the hosted CI steps | Passed locally. See [candidate verification](#release-candidate-verification) |
| Branch push and pull request to `main` | Not authorized |
| Merge, tag and pre-release | Not authorized |

## Owner decisions

1. **Backup before 010.** Decided on 29 December 2026 IST: no backup.
2. **Dependency findings.** Decided on 29 December 2026 IST: "yes, accept the warnings and prepare the release". This covers the ten moderate backend development entries and the tar 7.5.22 finding bundled with npm 10.9.9, for this pre-release only.
3. **Publication.** Push, pull request, merge, tag and release are separate approvals.

## Release candidate verification

29 December 2026 IST · Local replay of the hosted CI steps with the v0.7.0 records in place. Packages were not reinstalled. These repeat existing tests and add no distinct cases.

| Check | Result |
|---|---|
| CI preflight | 7/7 and both project checks passed. A first run without its `--check` option was refused as designed |
| Registry audits | Zero production findings in both projects and zero in the complete frontend graph. Ten moderate backend development entries, unchanged |
| Backend build, type check and unit | Passed, 131/131 |
| Backend integration | 96/96 on the first run |
| OpenAPI | Passed. 111 operations, 92 paths, 196 schemas |
| Angular build, type check and unit | Passed, 174/174 |
| Hosted CI browser mode | 26 passed and 67 skipped on each of Chromium, Firefox and WebKit |

The 67 skipped cases need the isolated local fixture and include every supplier and purchase case. They passed locally in stage 050. A green hosted run is not supplier or purchase browser coverage.

The migration, inventory and purchase suites last ran in this stage's [local preparation](ATLAS-UPGRADE-010-RUNBOOK.md#local-evidence), 210/210. No application code changed afterwards.

## Risks

| Reference · severity | Finding | Disposition |
|---|---|---|
| PU-051-TAX · medium | Input credit, GST on discounts and freight, rounding, and cancelling after a tax period have no specialist review | Open. Required before tax filing |
| PU-051-LOCK · medium | The first posted bill or stock entry permanently locks GST registration. No dated change exists | Open. Required before real business use |
| PU-051-BACKUP · medium | The Atlas Sandbox has no recorded backup | Waived by the owner for 010. Take a backup before any real data |
| PU-051-WEBKIT · low | Once on WebKit, the amount owed did not update within five seconds after a payment reversal | Cause not proven. Later runs passed. See the [record](PURCHASES-INTEGRATION-VALIDATION.md) |
| PU-051-A11Y · medium | Screen readers, physical devices and native zoom are unverified | Open. No conformance claimed |

# Atlas Sandbox upgrade record · migration 008

25 December 2026 IST · **Applied to the Atlas Sandbox and verified.** [Migration design](PRODUCT-MANAGEMENT-MIGRATION-DESIGN.md) · [006 and 007 runbook](ATLAS-UPGRADE-006-007-RUNBOOK.md)

## Approval

The owner asked for this upgrade on 25 December 2026 IST and for every database change made in development to be made in Atlas as well. Each migration still uses the guarded runner, a dry-run and the owner's typed confirmation. The owner had no backup and continued without one, so **no recovery point exists for the state before the upgrade**.

## Execution

| Step | Result |
|---|---|
| Dry-run with the portal stopped | 007 complete, ten steps pending, no products, reviewed checksum |
| Temporary access | Effective grants matched exactly, 52. The user, role and local URI were removed afterwards |
| Apply | Completed in the owner's terminal |
| Separate verify | 100 indexes, 14 validators, 8 applied |
| Record counts | Unchanged. Two each of users, tenants, memberships, outlets and settings, and one customer |
| Application | Restarted with four new product keys. Products, Customers and Settings answer 401 when signed out. Signed-in use is not yet confirmed |

Reviewed checksum: `775626ea45f5abbce2c0a47a494a384eb7b7f490c206c692cc181a4f7d3024cf`.

Releases before v0.5.0 cannot run on this database.

## Runner

008 now accepts `--atlas-sandbox` with the host, TLS, identity, permission and confirmation checks used for 006 and 007. 007 and 008 share one argument parser and one grant builder. The migration and its checksum are unchanged. Local use through `--local-034` is unchanged.

| Permission on `pointpal_sandbox` | 008 |
|---|---|
| listCollections, listIndexes | The database, all 29 collections |
| find | The 007 list, plus products |
| insert, update | `_pointpalMigrations` |
| createIndex | products |
| collMod | products, auditLogs, idempotencyKeys |

## Local evidence

Four [new tests](../../backend/test/034/atlas-target.test.cjs) cover arguments, connection refusal, the exact role and the grants compared with the commands the runner sends. With the product, migration and guard suites, 64/64 passed. Backend unit 131/131 and the type check passed. No automated test used Atlas.

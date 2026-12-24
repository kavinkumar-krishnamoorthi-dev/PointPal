# PointPal Customer Management migration design

23 December 2026 IST · Prompt 027 · D08 · Proposed identifier `007-customer-management-expand` · [DDD §14](../DDD.md#14-customer-management)

**Design only.** No executable migration, schema change, rollout, target inspection or external privilege approval. The first implementation and rehearsal belong to 028 on isolated synthetic replica sets. The [006 design](BUSINESS-SETTINGS-MIGRATION-DESIGN.md) and historical checksums remain authoritative for the predecessor.

## 1. Entry and compatibility

Use the existing ledger `_pointpalMigrations`. Accept only the exact ordered terminal foundation 001–005 and `006-business-settings-expand` before starting 007. Preserve all 006 terminal records, including their original two-field shape. Verify IDs, BSON date ordering, options, strict validator definitions, index names, key order and options, including uniqueness, partial definitions and TTL. Compare normalized manifest signatures as in the existing runner. Inventory counts alone never authorize. Reject extras, gaps, pending earlier work, failed states, mismatched data, unexpected indexes or unknown collections.

The [foundation planner](../../backend/src/database/atlas/plan.ts) walks schema indexes. The [006 manifest](../../backend/src/database/migrations/incremental/manifest.ts) hashes the foundation and 006 steps. Freeze these inputs and regression fixtures before changing schemas. Keep 007 indexes in their own manifest. Preserve the previous action lists and validator sources by version. Do not mutate imported 006 rules when extending the model or regenerate an old checksum from a new schema.

The current [Settings reader](../../backend/src/modules/settings/settings.repository.ts) invokes the 006 inspector. Introduce an explicit version dispatcher in the later implementation. Preserve the exact 006 verifier. A separate 007 verifier composes frozen 006 with only the changes below. Recheck the applicable terminal ledger state inside the request transaction. A maintenance lock fences affected readers/writers. Never infer compatibility by maximum ordinal or fall back to an older verifier on error.

| Observed state | Auth compatibility | Settings | Customers |
|---|---|---|---|
| Verified historical 005 | Preserve existing supported auth behavior | Unavailable | Unavailable |
| Exact terminal 006 | Preserve | Available with current configuration and keys | Unavailable |
| Exact terminal 007 | Preserve | Available with unchanged Settings policy | Available with customer keys and valid scoped defaults |
| Unknown, drift, missing prerequisite, applying, failed or mixed state | No new auth bypass. Preserve liveness and existing auth protections. Hold writers during maintenance. | Fail closed | Fail closed |

Return 503 DATABASE_NOT_READY for unavailable affected APIs. Retain the existing database health semantics. Do not automatically apply migrations. A later 008 needs its own reviewed verifier. Do not run the unmodified 006-only application against 007.

## 2. Ordered operations

All added indexes are non-unique, simple binary collation, non-sparse, without TTL or partial filter. Key order is significant. Ascending unless explicitly negative. Retain existing customer indexes on tenantId/active/name, tenantId/gstin and tenantId/phone. Use the exact audit and receipt branches in DDD §14.

| Ordinal | Operation | Verification and purpose |
|---|---|---|
| 1 | backfill.customerKeys | Populate only absent canonical nameKey, phoneKey and emailKey for verified existing data. Omit absent contact keys. Verify every row. Empty data still records success. |
| 2 | cm007_browse · customers | (tenantId, active, nameKey, _id). Forward/reverse browse, name prefix and equal-name candidate lookup per status. |
| 3 | cm007_registration · customers | (tenantId, active, registrationType, nameKey, _id). Filtered browse and prefix. |
| 4 | cm007_phone · customers | (tenantId, active, phoneKey, _id). Canonical exact phone and partitioned duplicate seek. |
| 5 | cm007_gstin · customers | (tenantId, active, gstin, _id). Exact GSTIN and priority warning. |
| 6 | cm007_email · customers | (tenantId, active, emailKey, _id). Email duplicate detection only. |
| 7 | cm007_activity · auditLogs | (tenantId, domain, targetType, targetId, occurredAt -1, _id -1). Scoped activity and equal-time tie break. |
| 8 | collMod.customers | Install the first strict/error customer validator for DDD §14. Verify existing and derived fields. |
| 9 | collMod.auditLogs | Extend 006 with the disjoint customer branch and protected legacy discriminator checks. |
| 10 | collMod.idempotencyKeys | Extend 006 with the closed customers.v1 receipt branch. Preserve settings.v1 and its unique key. |

**Projected inventory, not measured results**

| Terminal | Applications | Ledger | Automatic indexes | Secondary indexes | Total indexes | Validators | Deferred validators | Migrations |
|---|---|---|---|---|---|---|---|---|
| 006 baseline | 28 | 1 | 29 | 59 | 88 | 12 | 16 | 6 |
| 007 target | 28 | 1 | 29 | 65 | 94 | 13 | 15 | 7 |

Require zero pending operations after final verification. One new validator plus two revised validators changes the count by one. Validate actual execution plans for both directions, exact queries with residual registration filter, sparse contact populations and activity. A revised index selection requires a new design and expected inventory before implementation freezes.

## 3. Data checks and resumable execution

1. **Plan without writes.** Keep status, preflight, dry-run and verify read-only, including no lease, checkpoints or TTL changes. Report target classification, exact sequence, inventory, aggregate incompatibility counts, steps and blockers only. Reject wrong, ambiguous or ordinary development targets before connecting for execution. No Atlas or live credentials in tests.
2. **Inspect existing rows.** Check tenant existence, immutable IDs, types, times, versions, enum values, registration and address consistency, valid historical lifecycle pairs, actor relationships when present and canonical comparison keys. Validate existing auth/Settings logs and receipts under their original branches and prospective rules. Reject unknown variants, malformed contacts, mismatched normalized fields, unsupported legacy shapes or missing required information. Valid composition stays read-only. Duplicate contact matches are expected. Never merge, invent actors, correct tax data or change business fields automatically.
3. **Fence writers.** Require verified maintenance exclusion across predecessor and successor runners and affected application writers. Recheck target, frozen predecessor, data fingerprint and prerequisites under exclusivity. Claim the unique 007 ledger identity with majority acknowledgement, owner run ID, predecessor, checksum of ordered operations and versioned normalization, protected source fingerprint, status, attempt, next ordinal, checkpoint history and heartbeat. Use the existing exclusive ownership and compare-and-set protocol. A live owner or uncertain ownership blocks takeover. No automatic stale lock theft.
4. **Backfill.** Process stable _id ranges in batches of at most 100. Validate the source fingerprint over business fields excluding only the new keys and separately validate any keys already present. In one bounded transaction per batch, condition updates on tenant, ID, original version and source state, set only missing derived values, verify results and advance the owner-bound high-water mark. Preserve timestamps, versions, actor fields and inactive history. Never store personal values in progress records. Reject drift, missing rows or foreign references. Verify full derived coverage before index creation.
5. **Checkpoint.** Execute one DDL operation at a time with majority acknowledgement and exact before/after inventory comparison. Advance only the owning attempt after verification. On uncertain acknowledgement accept the exact current boundary or the single immediately succeeding verified DDL boundary. Resume data steps from the durable batch checkpoint. Reject any other drift. An incompatible existing index blocks execution. No drop, rebuild, overwrite or validation bypass.
6. **Complete or halt.** Reinspect target, data, reference integrity, unchanged non-customer records, full terminal manifest and control ownership. Replace only the verified 007 control with terminal _id and appliedAt using compare-and-set, then read back and verify zero pending. On uncertain final acknowledgement reconcile terminal state before resuming. On failure retain progress and exclude writers. Explicit recovery requires confirmed prior executor termination, matching checksums, target, data and boundary. Revalidate before retry. No blanket unlock or destructive rollback.

## 4. Evidence required from 028

Test fresh and populated 006 upgrades, incompatible legacy rows, valid historical actors absent, archived and composition records, duplicate contact keys, interrupted backfill batches and every DDL boundary. Include simultaneous executors, ownership loss, changed data, bad checksum, uncertain final acknowledgement, repeat apply, exact 005/006/007 readiness, drift with matching counts and refusal of a fabricated higher sequence. Prove status and planning leave no writes.

Verify malformed direct writes are rejected, Settings and auth records remain readable and writable through their own policies, and shared audit and receipt variants cannot masquerade as each other. Compare a synthetic restored predecessor and upgraded dataset against the approved changes only. Preserve existing 006 tests and verify no automatic index or schema repair. Record actual inventory, plans, durations and failures in the [tracker](CUSTOMER-MANAGEMENT-IMPLEMENTATION.md). External execution requires separate owner approval.

## Revision history

23 December 2026 IST · Prompt 027 · Initial successor design. No implementation or execution.

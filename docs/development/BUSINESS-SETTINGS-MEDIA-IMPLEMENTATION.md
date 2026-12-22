# Private logos and signature images

20 December 2026 IST · Prompt 020A · FR-BS-02 and FR-BS-10 · Local development only

## API and authorization

The three [OpenAPI operations](../openapi.yaml) use `/api/v1/settings/assets/{purpose}` for logo or signature. Require Bearer authentication, a verified active owner, completed onboarding, the current membership and active outlet. Reject caller scope, object IDs and unexpected query fields. The existing Settings projection indicates whether a ready asset is bound.

| Method | Inputs and authorization | Successful response |
|---|---|---|
| PUT | SettingsWrite, Settings-Version, Idempotency-Key and one multipart file named file | 200 SettingsReceipt |
| DELETE | SettingsWrite, Settings-Version and Idempotency-Key | 200 SettingsReceipt |
| GET | SettingsRead, no asset ID | 200 private image/png or image/jpeg |

Signature writes additionally require settings:signature:write and a Settings-Grant for signatureWrite. Obtain verification with the current settings revision. Each successful new intent, including a no-op, consumes its proof transactionally. Signature reads require settings:signature:read and a separate signatureRead grant. The latter permits repeat GETs within five minutes at the same revision and family, capped by expiry. A new grant displaces the old one. The service authorizes again after reading and checking the bytes. Responses are private, no-store and nosniff. Never send a grant in a URL or store it in browser storage. A signature image is a visual mark without digital signing capability.

An authorized identical retry can replay the receipt with the original header structure. Discard browser proofs after each attempt and reconcile an uncertain result through GET /settings with Settings-Receipt-Key. The keyed intent binds resource, purpose, actor, tenant, revision, method and original file digest on PUT. Multipart boundary, filename and grant are excluded. Only an HMAC and safe receipt fields persist. A new original with the same canonical digest is a no-op after checking the existing file. A changed intent under a used key returns 409.

## Processing boundary

- [Input](../../backend/src/modules/attachments/upload.ts) admits exactly one filename and MIME pair with a matching file signature. No additional fields, client paths, ambiguous extensions or encoded bodies. The server caps the declared and actual request, reserves 16 KiB for multipart overhead and bounds intake time. Keep upstream proxy limits consistent when introducing a proxy. Five upload attempts per owner and ten per IP per minute use the existing single-instance throttler.
- [Decoder](../../backend/src/modules/attachments/decoder.ts) uses an exclusive loopback lease on port 46721. An occupied lease refuses work with 429. One child, one native processing thread, disabled sharp cache and a five-second deadline bound image work. Windows x64 attaches the waiting child to a 128 MiB process-memory Job Object before sending input. Linux requires a user systemd manager with memory controls. No fallback to decoding in the API process.
- The [worker](../../backend/src/modules/attachments/codec-worker.ts) checks PNG chunk integrity or JPEG segment structure, rejects animation, trailing content and multiple frames, checks dimensions before and after orientation, decodes with strict warnings, converts to sRGB and re-encodes. PNG retains transparency. JPEG uses quality 88. Output is rechecked for metadata, dimensions, type and byte size. The API never promotes the incoming file.
- Logo limits are 2 MiB, 2048 × 2048 and 4,194,304 pixels. Signature limits are 1 MiB, 1600 × 800 and 1,280,000 pixels. Return 413 for bytes, 415 for format mismatch, 422 for invalid content or dimensions and 503 STORAGE_UNAVAILABLE for unavailable private storage or worker isolation.

## Storage contract and local operation

Use the existing Settings keys and migration 006. Set `POINTPAL_MEDIA_ROOT` only for a pre-provisioned private absolute directory in the local service account. Leave it unset to keep media unavailable. The adapter does not create directories, serve files statically or fall back to temporary storage. Production configuration disables this local adapter. The public application readiness endpoint does not assert media readiness.

Use a dedicated flat, non-served directory outside source, build and shared temporary trees. Require a stable filesystem identity and trusted parent directories. On Windows use a protected owner-only ACL with directory rights for the service identity and owner-only, non-executable file inheritance. The Windows adapter requires local PowerShell and Job Object support. On Linux use owner-only directory mode 0700 and files 0600 on a local filesystem with trusted, non-writable-by-others parents. Unavailable ACL verification or invalid configuration fails closed. The local disk reserve is 64 MiB plus room for the largest output. Monitor retained versions separately. No aggregate retention quota or automatic purge is enabled.

[PrivateStore](../../backend/src/modules/attachments/private-store.ts) accepts trusted tenant scope and generated object references. Object names bind tenant, purpose and cryptographic randomness. Exclusive creation, link checks, final handle identity, flush and verified readback precede binding. A read verifies exact length and SHA-256 before releasing the bounded buffer. Object names, checksums, paths and image content stay out of API errors and audit events. A future private S3 implementation must preserve conditional creation, integrity, authorization, retention and immutable version semantics. No S3 client is included.

## Lifecycle and recovery

1. Validate input and re-encode in memory. No filesystem copy of the incoming upload. Recheck authorization, grant, version and receipt before inserting tenant-scoped pending metadata.
2. Create one exclusive candidate, flush and verify. Its key stays private. A known storage failure attempts a scoped rejection. Loss of authority or database access leaves it pending.
3. In a short retryable transaction recheck the current owner, receipt, expected revision and live grant. Bind only the verified candidate and supersede the old version. Removal detaches the pointer and clears active visibility with a separate invoice event when applicable. The settings revision, attachment transitions, proof consumption, redacted field events and receipt commit atomically. Storage operations stay outside the transaction.
4. After interruption check the receipt, settings pointer, metadata and file integrity. Never remove an ambiguous candidate. The scoped repository reconciliation method is for reviewed maintenance inside a Settings write transaction. At most 50 unheld pending rows aged at least 24 hours can be marked rejected when unbound. It never promotes a candidate. A write conflict requires fresh evaluation. No maintenance HTTP endpoint or scheduler runs.
5. Keep ready and historical bytes. Missing or corrupt bytes return 503. Restore only the exact verified version from protected storage. Preserve the consistent metadata snapshot, immutable object manifest, private objects and independent access to recovery keys. Hold rejected and superseded versions for at least 30 days before review. Age alone never authorizes deletion. No physical removal or cleanupEligible transition is implemented. Such work requires separate review of historical references, holds and a shared retention fence.

## Dependency and release decisions

The owner approved sharp under O06 and separately approved the new backend lock digest. [sharp 0.35.6](https://sharp.pixelplumbing.com/changelog/v0.35.6/) is pinned. Its Node requirement of at least 20.9.0 includes the project runtime 22.23.5. The tested Windows x64 build loaded libvips 8.18.8. The lock includes [platform-specific binaries](https://sharp.pixelplumbing.com/install/) for Windows x64 and Linux x64. Keep optional dependencies and verify each target independently. The wrapper uses Apache-2.0. The binary graph also includes LGPL-3.0-or-later and MIT components. Retain third-party notices and review redistribution obligations before distribution.

The updated lock adds 30 entries without changing existing package versions. The existing host npm tar exception is unchanged. The local digest check still rejects any other lock change. The owner deferred backup rehearsal in this scope. Linux runtime verification, coordinated recovery evidence, upstream proxy enforcement and performance qualification remain release work. No production or statutory approval follows from this implementation.

See [validation](../VALIDATION.md#prompt-020a-local-media-validation) for the executed tests and limitations.

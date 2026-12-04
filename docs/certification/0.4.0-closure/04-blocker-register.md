# Blocker register — EQES 0.4.0

| Class | Finding | Evidence and disposition |
|---|---|---|
| External prerequisite | Audit cannot restore private `Epilogik.*` packages from an empty NuGet cache without a read credential. | [Default trust result](clean-dotnet-audit.json): `NU1301`, `PartialChain`. [Operator-trusted CA result](clean-dotnet-audit-trusted.json): TLS intact, HTTP 401, zero packages restored. Retry with trusted CA and an authorized read-only feed credential. A cached PASS is **not** a clean restore. |
| Product/test defects | Previously failing suites and the Payments compiler error retain their actual non-passing results. | [Historical diagnosis and ownership](product-defects.md), [individual cases and run IDs](product-defects.json). These are not blockers to testing the platform itself. |
| Certification scope | The private-feed restore is the unverified installation path. It does not invalidate the independently executed public, source-based, or Python paths. | The [RTM](01-requirements-traceability-matrix.md) keeps `FINAL-PATCH-24` BLOCKED; the [independent record check](final-record-integrity.json) identifies the verified candidate and product run IDs. |

[Public .NET](clean-dotnet-shared.json) and [npm](clean-npm-ui.json) restores succeeded using empty isolated caches. That does not clear the private feed exception. Python absence in the base image is a **capability** issue, not a failed application test; see the scope-specific [consumer matrix](07-consumer-certification-matrix.md).

Publication and global enforcement activation are **NOT_AUTHORIZED**, not technical defects. Native Windows/macOS execution is superseded by the [Linux-only ADR](adr-linux-only-runtime.md).

The truncated JUnit read **was** a platform defect, not an external prerequisite. Its [same-file before/after evidence](python-junit-reader-after.json) and the 132-test Linux regression at `36233d5` distinguish it from the real failing pytest assertions. The later mixed FAIL/BLOCKED summary defect and the timeout evidence classification are fixed in `ab07db9`; see the [final Linux suite](final-runner-regression.json) and [independent record check](final-record-integrity.json). Missing live AI Tier 2 credentials, an Audit testhost timeout and consumer fixtures are separate from private-feed access. Their outcomes remain in the [consumer matrix](07-consumer-certification-matrix.md) and [cause register](product-defects.md).

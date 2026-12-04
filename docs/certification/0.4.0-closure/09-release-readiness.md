# Release readiness — EQES 0.4.0
**Local platform release: CERTIFIED WITH EXPLICIT LIMITATIONS.** Publication: **NOT_AUTHORIZED**. Global enforcement activation: **NOT_AUTHORIZED**.

- Executable SHA-256: `f93bc9f2f00a613cbe5071e752b0328693344d5365b298f3c70ff12544919c64`. Immutable source commit: `ab07db95d0d32e59424485f2db23667c7e2f5133` ([artifact identities](local-candidate.json)).
- Runner regression: 134 passed, 0 failed. Controlled enforcement: CERTIFIED.
- Applicable technical requirements: 92; verified 91; implemented but unverified 0; not started/in progress 0; blocked 1. Only the native Windows/macOS aspect is superseded.
- Consumer testing: 6 of 17 reports match this executable and their configuration. Scope matters: a quick PASS is not regression certification. An accurately reported product FAIL does not imply a platform defect.

The [RTM](01-requirements-traceability-matrix.md) lists the evidence for each requirement. See the [full dashboard](08-final-acceptance-report.md), [consumer matrix](07-consumer-certification-matrix.md), [product defect register](product-defects.md) and [technical blockers](04-blocker-register.md). A cached or sibling-source build does not certify private-feed installation from an empty cache.

## Local release notes
- The standard and Python capability images execute the same central Linux runner. Windows and macOS delegate through the [host launcher](../../linux-execution.md); consumers keep their config and pin, not a second runner.
- Coverage uses native counts and consumer-owned thresholds. Reliability classifications name the fault, expected behavior, test and observed result. [Supported evidence](../../coverage-and-reliability.md) is scope-specific.
- A missing toolchain, stale artifact, empty mandatory measurement or known no-op cannot supply a passing check. The [controlled pilot](enforce-pilot-result.json) records process exits separately from gate results.
- See [installation](../../installation.md) and [consumer migration](../../adoption.md) for using the local distribution.

This assessment neither publishes artifacts nor authorizes deployment. Windows/macOS remain development hosts only. No ecosystem-wide product certification is claimed.

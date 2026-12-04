# EQES 0.4.0 — local engineering acceptance
**Platform technical verdict: TECHNICALLY_READY_WITH_EXPLICIT_LIMITATIONS.** Publication and global enforcement activation: **NOT_AUTHORIZED**. Product failures do not themselves block platform certification.

Executable SHA-256: `f93bc9f2f00a613cbe5071e752b0328693344d5365b298f3c70ff12544919c64`. See [candidate identity](local-candidate.json), [release readiness](09-release-readiness.md), [complete machine dashboard](dashboard.json) and [evidence index](05-evidence-index.md).

| Metric | Result |
|---|---|
| EQES version | 0.4.0 |
| Official execution runtime | Linux |
| Candidate source identity | ab07db95d0d32e59424485f2db23667c7e2f5133 |
| Candidate working-tree state | Frozen source commit; unrelated working files excluded |
| Standard image identity | sha256:7fa19c6e7eab1ef9b2ddd65ddcd6989486b7b9c430bfe563412219a6a7774744 |
| Python image identity | sha256:d435837d1381890385b24f93e1526cecf75b2be6c31752917a05921a320e79a0 |
| Individual historical requirements | 55 |
| Superseded requirements / aspects | 0 whole; 1 native aspect |
| Applicable technical requirements | 92 |
| Verified technical requirements | 91 |
| Implemented but unverified | 0 |
| Pending technical requirements | 0 |
| Blocked technical requirements | 1 |
| Distinct clean-restore blockers | 1 |
| Genuine technical blockers | Audit private-feed package read credential (HTTP 401 after TLS trust was supplied); see blocker register |
| Runner tests passed | 134 |
| Runner tests failed | 0 |
| Original fault scenarios verified | 22 |
| Additional negative cases verified | 9 |
| Coverage certification | CERTIFIED |
| Reliability certification | CERTIFIED |
| Python toolchain certification | CERTIFIED |
| Docker capability certification | CERTIFIED |
| Clean restore certification | clean-dotnet-audit-trusted.json: BLOCKED; clean-dotnet-audit.json: BLOCKED; clean-dotnet-shared.json: PASS; clean-npm-ui.json: PASS; clean-python-ai.json: PASS; python-consumer-run.json: PASS |
| Discovered repositories | 19 |
| Applicable consumers | 17 |
| Consumers with completed execution | 15 |
| Completed diagnostic reports (includes BLOCKED) | 17 |
| Consumers with regression PASS | 6 |
| Exact candidate runtime and config | 6 |
| Prior runtime with verified unchanged path | 3 |
| Consumers with quick PASS | 0 |
| Consumers with product FAIL | 7 |
| Other FAIL gates (fixture-only or not yet attributed) | 3 |
| Consumers blocked by toolchain | 0 |
| Unexecuted applicable consumers | 0 |
| Placeholder or missing mandatory commands | 0 |
| LifeOS regression gate | PASS (this runtime) |
| LifeOS unique tests executed | 509 |
| LifeOS tests passed | 509 |
| LifeOS tests failed | 0 |
| LifeOS tests skipped | 0 |
| LifeOS coverage | 1156/2676 lines; targeted domain-idempotency-and-redelivery, 5311b20d-2f3a-464c-a8fe-4313450e696a; not whole-solution coverage |
| LifeOS execution duration (ms) | 959105 |
| Shared .NET regression gate | PASS |
| epilogik-web gate and scope | FAIL (regression; this runtime) |
| epilogik-ui gate and scope | PASS (regression; prior runtime; unchanged path) |
| epilogik-ai gate and scope | FAIL (regression; this runtime) |
| Controlled enforcement pilot | PASS |
| EQES technical readiness | TECHNICALLY_READY_WITH_EXPLICIT_LIMITATIONS |
| Release publication authorization | NOT_AUTHORIZED |
| Global enforcement activation | NOT_AUTHORIZED |
| Adapters with mapped runtime evidence | typescript, eslint, vitest, playwright-structured, depcruise, npm-audit, openapi, dotnet-build, dotnet-test, warning-baseline, performance, coverage, pytest, ruff, pyright |
| Duplicate command diagnostics in reported scopes | 0 |
| LifeOS unintended overlaps | 0 |
| Mandatory evidence failures (web, reported scope) | 0 |
| life-os-core | PASS (regression; this runtime) |
| epilogik-ui | PASS (regression; prior runtime; unchanged path) |
| epilogik-web | FAIL (regression; this runtime) |
| shared-dotnet | PASS (regression; prior runtime; unchanged path) |
| epilogik-ai | FAIL (regression; this runtime) |
| epilogik-contracts | PASS (regression; this runtime) |
| epilogik-infra | PASS (regression; this runtime) |
| epilogik-shared-workflows | PASS (regression; this runtime) |
| epilogik-audit | BLOCKED (regression; prior runtime; unchanged path) |
| Controlled enforcement | PASS |
| Enforcement technical readiness | CONTROLLED_PILOT_PASSED |
| Release readiness | TECHNICALLY_READY_WITH_EXPLICIT_LIMITATIONS |
| Publication | NOT_AUTHORIZED |
| Global activation | NOT_AUTHORIZED |

Scope, source and limitations for each result are in [consumer matrix](07-consumer-certification-matrix.md) and [RTM](01-requirements-traceability-matrix.md).

## Certification verdicts
- Central runner: **CERTIFIED**
- Linux execution runtime: **CERTIFIED**
- Standard capability environment: **CERTIFIED**
- Python capability environment: **CERTIFIED**
- Native adapters: **CERTIFIED**
- Coverage evidence: **CERTIFIED**
- Reliability evidence: **CERTIFIED**
- Semantic gate integrity: **CERTIFIED**
- Artifact security: **CERTIFIED**
- Docker capability integration: **CERTIFIED**
- Dependency restoration: **CERTIFIED WITH EXPLICIT LIMITATIONS**
- Report consistency: **CERTIFIED**
- Controlled enforcement: **CERTIFIED**
- LifeOS regression: **CERTIFIED WITH EXPLICIT LIMITATIONS**
- life-os-core: **CERTIFIED WITH EXPLICIT LIMITATIONS**
- epilogik-ui: **CERTIFIED WITH EXPLICIT LIMITATIONS**
- epilogik-web: **NOT CERTIFIED**
- shared-dotnet: **CERTIFIED WITH EXPLICIT LIMITATIONS**
- epilogik-ai: **NOT CERTIFIED**
- epilogik-contracts: **CERTIFIED WITH EXPLICIT LIMITATIONS**
- epilogik-infra: **CERTIFIED WITH EXPLICIT LIMITATIONS**
- epilogik-shared-workflows: **CERTIFIED WITH EXPLICIT LIMITATIONS**
- epilogik-audit: **BLOCKED**
- Release technical readiness: **CERTIFIED WITH EXPLICIT LIMITATIONS**
- Ecosystem-wide product readiness: **NOT CERTIFIED**

Consumer certification covers only the named checks and scope. Empty-cache private feed restoration remains separately blocked, even where public or cached builds pass.

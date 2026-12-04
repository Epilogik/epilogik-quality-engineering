# Fault-injection regression — EQES 0.4.0

The original 22 IDs are stable. The measured outcome, runtime/image identities and every expected/observed assertion are in [fault-regression.json](fault-regression.json). Each execution preserves its TAP log, exact command arguments, configuration, reports and adapter observations in the run directory referenced by that JSON. The `FI-XX` paths below are inside its `fault-artifacts.tar.gz`. An assertion `PASS` means the control detected the injected condition, not that the intentionally failing fixture passed its quality gate.

| ID | Boundary exercised | Direct observation |
|---|---|---|
| 01 | Runner | Changing one required assertion from matching to mismatching changes PASS/true to FAIL/false. |
| 02 | Adapter + gate; runner for new capabilities | Successful producers missing TRX, Vitest or Playwright output cannot pass. Declared coverage and reliability artifacts absent in an otherwise successful run also block. |
| 03 | CLI + container pilot | Required assertion fails; enforcing OS exit is exactly 1, not just “nonzero”. Report and `gate.env` agree. See also the independent PID-1 pilot. |
| 04 | Runner | Unrecognized mandatory prerequisite, unavailable Python version, and isolated Docker API absence each block before the product command runs. |
| 05 | Adapter + gate | Unchanged recent passing TRX is stale. Fresh + old selects only fresh rows, preserves the old file; copying old native timestamps into a newly written TRX does not make it current. A stale Vitest/Playwright file cannot override current stdout. |
| 06 | Adapter + gate | Truncated XML *after a passing row*, wrong root, contradictory counters and missing result outcome are malformed, not a successful empty run. |
| 07 | Adapter + gate | A valid Vitest report passes; syntactically incomplete JSON after producer exit 0 blocks. |
| 08 | Adapter + gate | Same control for Playwright. The producer writes a report; no browser is needed for an adapter fault fixture. |
| 09 | Adapter + gate | TRX, Vitest and Playwright distinguish zero discovered, skipped-only and mixed pass/skip. Only mixed passes (two discovered, one executed). |
| 10 | Runner | Equivalent build/lint command gives a blocking diagnostic and cannot yield two independent passes. An echo-only required lint is also rejected. |
| 11 | Counting helpers | Unshared and declared shared pairs both give raw 2/unique 1, with different overlap classifications. Duplicate repository/requirement IDs and overlapping coverage source counts are rejected. |
| 12 | Runner | Two distinct commands emit the same failed test across required unit/integration. One cause, both checks still failed. |
| 13 | Adapter + gate | npm audit report with zero high findings passes; adding one high finding fails despite process exit 0. Empty or internally inconsistent scan evidence blocks. Quality-data fixture, not a live scanner test. |
| 14 | Adapter + gate | Against the same empty warning baseline, no warnings passes; one MSB3277 fails with an introduced-warning record. |
| 15 | Artifact resolver | Permits a normal report name; rejects a sibling report outside the temporary run root. |
| 16 | Artifact resolver on Linux | A directory link from the current fixture to its archive is rejected. Neither side contains real user data. |
| 17 | Persisted HTML | Ordinary text `Quality <sample> & comparison` appears escaped, not as literal markup, in the generated report. |
| 18 | Build-reuse helper | Identical fingerprints accepted. Changing source, configuration, SDK, target framework, or lockfile independently rejects reuse. |
| 19 | Runner | Failed build prevents a downstream side effect. A real, isolated offline npm restore with an absent required local package fails and blocks its dependent check. |
| 20 | CLI + OS signal | Seed a real PASS, start the next check, read both files, kill the CLI, read both again: new matching run IDs, IN_PROGRESS/false; historical report retained. Independent Docker pilot also kills PID 1. |
| 21 | Persisted JSON + HTML + env | Three fixture runs (PASS/FAIL/BLOCKED) compare gate, Boolean and execution identity across emitted reports. |
| 22 | Runner | Quick PASS explicitly lists required build among omitted checks; regression executes that build and fails. |

## What changed in the evidence
The historical `runner-linux-regression-fault.log` counted ordinary runner tests, not 22 identified assertion results. Its parser-only zero-count tests did not assert an adapter verdict, well-formed-but-empty XML was not distinguished from malformed XML, “dependency ordered” did not prove non-execution, and the previous interruption fixture completed normally without reading `gate.env`. The earlier pilot tested three CLI calls and accepted *any* nonzero enforcing failure. Its historical log is retained, not used as current evidence.

- **01/03:** `certification.test.mjs` already exercised required failure via `runScope` and exact strict CLI failure; the pilot did not inspect the actual container exit or report/env agreement. **02/04:** old checks asserted a synthesized required SKIPPED result/missing command or prerequisite evaluator; those are not missing native reports or prevented product execution.
- **05:** `semantic-integrity.test.mjs` backdated a file beyond the tolerance and checked loader selection; it did not challenge an unchanged just-produced PASS at the actual adapter boundary. **06–09:** valid TRX extraction, Vitest counters and Playwright retry parsing were real; these did not assert that a truncated TRX containing a passing row, malformed JSON, or skipped-only evidence fails the gate.
- **10/12/13/14:** earlier tests exercised duplicate-command diagnostics, correlation, severity evaluation and warning comparisons separately. They did not show how the command and evidence results combine. **11/15/16/18:** genuine helper assertions existed; these remain helper-level, even when re-executed on Linux.
- **17:** escaping was exercised on an isolated string, not persisted output. **19/20:** ordering and an in-progress pointer during a normally completed command are weaker than a blocked side effect or actual process death. **21/22:** the earlier assertions compared a successful report or tested scope membership/limitations, not a three-way gate comparison or a required omitted build that actually fails in broader scope.

Rows 11, 15, 16 and 18 exercise the named production helpers, not every consumer's report aggregation, artifact I/O path, or cache/restoration implementation. They are **not** whole-system certification of those properties. The drill uses ordinary quality data in disposable containers. It does not claim penetration testing, the semantic validity of every custom shell script, concurrent ownership of the same output directory, or native macOS execution.

## Reproduce both the matrix and pilot
From the central repo: `node docs/certification/0.4.0-closure/enforce-pilot.mjs`. The host script orchestrates Docker only, except for a negative startup guard on an actual Windows/macOS host. It freezes and compiles source in a fresh Docker volume; it does not overwrite shared `runner/dist` or a consumer's `qe-results`. Each execution gets a new directory and archives the previous summaries.

See [enforce-pilot-result.json](enforce-pilot-result.json) for actual CLI-as-PID-1 and outer Docker exits, including invalid configuration, interrupted execution and the native startup rejection where available. Fresh invalid configuration exits 2 before a scoped run starts and produces no gate. `gate.env` is replaced first at scoped-run start and published last at completion. Reading across two files is not atomic; readers must match the run IDs and reject unfinished states. No global setting changes.

`--require-gate-pass` retains the configured observe gate mode but now records the effective `enforce` **exit policy** and real exit code in both JSON and `gate.env`. Previously the CLI overrode exit 0 to exit 1 only after writing those artifacts.

On the final executable `f93bc9f2…`, all **22 original scenarios** and **nine additional negative cases** were detected. The 12 completed scoped CLI/PID-1 cases matched their expected outcomes. Invalid config exited 2 with no gate; the native Windows guard exited 4 without running quality commands; interrupting PID 1 returned 137 with `IN_PROGRESS` and `gatePassed=false`. The [same-file native-reader replay](python-junit-reader-after.json) is a separate regression control, not a 23rd fault scenario.

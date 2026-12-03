# Adapter contracts

Each adapter translates a quality dimension into executable checks and normalized results.

An adapter must:

1. Declare supported project types and prerequisites.
2. Execute only configured commands or documented safe tool invocations.
3. Return status, summary, duration, exit code, and evidence paths.
4. Never turn missing prerequisites into PASS.
5. Avoid exposing secrets in logs or reports.
6. Be deterministic where feasible and document known flakiness sources.

## Implemented (operational)

| Adapter id | Behavior |
|---|---|
| `generic-command` | Runs configured shell command; exit 0 → PASS, nonzero → FAIL, missing → BLOCKED/SKIPPED |
| `playwright` | Same executor; documents Playwright prerequisites for `e2e` |
| `axe-core` | Same executor; documents a11y suite prerequisites |
| `lighthouse` | Same executor; documents lab performance prerequisites |
| `dotnet` | Same executor; documents `dotnet test`/`build` usage |

These adapters are **real**: they execute the project's commands. They do not fabricate results.

## Not yet built-in (use project commands)

- Direct Playwright API driver (without project script)
- Embedded axe browser scan without project test
- Built-in Lighthouse runner
- TRX / coverage parsers with threshold policies
- OpenAPI diff engine

Wire those via `commands.*` pointing at existing repository scripts until dedicated drivers are certified.

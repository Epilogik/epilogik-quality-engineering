# Artifacts, retention, and security

## Artifacts

Per run:

| Path | Contents |
|---|---|
| `qe-results/report.json` | Canonical machine-readable report (schema 1.1.0) |
| `qe-results/report.html` | Same run, HTML (escaped log excerpts) |
| `qe-results/gate.env` | `EQES_GATE`, `EQES_GATE_PASSED`, exit policy/code, run id |
| `qe-results/logs/<runId>/<checkId>.log` | Full check stdout/stderr (redacted, size-capped) |

HTML excerpts are bounded (`reporting.excerpt_chars`, default 8000). Full logs use `reporting.max_log_bytes` (default 5_000_000). Truncation is marked in the log and on the check result (`truncated: true`).

Retention: local developer/agent artifacts under `qe-results/` — clean as needed; the runner does not delete prior runs automatically.

## Security posture (0.3.0)

- Commands come only from repository YAML (trusted project content), executed with `shell: true` for cross-platform package scripts.
- Do not interpolate untrusted CLI free-text into commands.
- Log/HTML content is redacted for common secret patterns and HTML-escaped before render.
- Child processes are killed on timeout (including Windows process trees via `taskkill /T`).
- Artifact paths are under the configured reporting directory + run id (no user-controlled absolute log paths).

Known residual risk: `shell: true` inherits shell metacharacter behavior for whatever string is in `commands.*`. Keep commands as fixed package-manager invocations.

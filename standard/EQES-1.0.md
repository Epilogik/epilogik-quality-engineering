# Epilogik Quality Engineering Standard (EQES) 1.0

Status: initial normative draft. Adopt after pilot validation.

## 1. Purpose

Provide a consistent, evidence-based method to assess software quality across applications, features,
screens, components, APIs, background workers, and end-to-end journeys, regardless of technology.

## 2. Non-negotiable principles

1. Evidence before claims: only executed and verified checks can pass.
2. Applicability is explicit: every required check is PASS, FAIL, BLOCKED, or NOT_APPLICABLE with a reason.
3. A score cannot conceal a failed gate.
4. The scope determines depth; no silent reduction of coverage.
5. Reproducibility: record standard version, commit, configuration, environment label, command, exit code, duration, and artifact references.
6. Safety: no deployment, production writes, destructive data changes, or secrets exposure without separate explicit authorization.
7. Baselines are reviewed artifacts, never auto-approved by the test run.
8. Human judgment is required for claims about comprehension, satisfaction, trust, cognitive load, and real-world usability.

## 3. Scope levels

- `quick`: fast checks for a local change; run lint/typecheck and targeted unit tests, plus directly relevant static/UI checks.
- `feature`: unit + integration + contract checks relevant to the change, targeted E2E journeys, applicable UI audits and visual checks.
- `regression`: the application's configured regression suite across relevant profiles and viewports.
- `release`: all required release checks, security checks available to the project, full critical journeys, accessibility and performance gates, and a complete report.

The project's profile may add checks. It may not silently remove a mandatory check for the selected scope. An exception requires an owner, rationale, expiry date, and approval recorded in configuration or the report.

## 4. Quality dimensions

### Functional and regression
- Unit, integration, contract, E2E, smoke, and error-path tests as applicable.
- Critical business journeys must be explicitly listed and mapped to executable tests.
- A passing test count alone does not establish coverage of all required journeys.

### Accessibility
- Automated rules with axe-core or equivalent for UI projects.
- WCAG 2.2 AA is the default target for applicable web UI checks.
- Automated checks do not establish full WCAG conformance; keyboard, focus, zoom, semantics, and assistive technology need manual review where applicable.
- No new critical/serious violations by default; existing debt must be baselined and tracked, not hidden.

### Visual consistency and responsive behavior
- Deterministic screenshots at configured viewports and states.
- Detect clipping, unexpected overflow, overlap, missing content, and major layout regressions.
- Dynamic content, time, animation, fonts, network images, and test data should be controlled.
- Snapshot changes require explicit review and approval.

### Performance
- Browser apps: Lighthouse lab checks and Core Web Vitals where instrumented.
- Field targets for LCP, INP, CLS use the current project-approved thresholds; defaults: LCP <= 2.5s, INP <= 200ms, CLS <= 0.1 at p75 of real-user data.
- Lab runs are diagnostic and do not substitute for field data. INP cannot be faithfully certified from a single synthetic lab run.
- APIs/workers use project-specific latency, throughput, resource, and error budgets.

### Security and reliability
- Run configured dependency, secret, static analysis, authorization, input-validation, and resilience checks as relevant.
- Never run intrusive security tests against production by default.
- Include retry, idempotency, concurrency, timeout, and recovery checks for async/worker systems where relevant.

### Usability
- Automated heuristics can flag likely problems; they do not prove usability.
- For critical journeys, track completion, task time, error rate, backtracking, and user-reported ease when user research or analytics is available.
- Any AI-generated finding must include evidence, confidence, severity, and human-review status.

## 5. Severity

- `S0 Critical`: security/privacy breach, data loss, core journey unavailable, or severe accessibility blocker.
- `S1 High`: critical journey blocked, major incorrect behavior, serious accessibility issue, severe visual breakage.
- `S2 Medium`: significant degradation with workaround; important responsive or usability defect.
- `S3 Low`: cosmetic, minor copy/layout issue, or low-impact inconsistency.
- `Info`: observation without a confirmed defect.

Default gate: any new S0/S1 finding fails the gate. Required check failures fail the gate. S2/S3 handling is project-configurable; unresolved S2 may block release if the profile says so.

## 6. Score

The optional score is 0-100, calculated from normalized dimension scores and project-defined weights.
Default weights for UI/full-stack profiles:
- Functional/reliability 25
- Accessibility 20
- Visual/responsive 20
- Performance 15
- Usability 20

A dimension with no evidence is `unknown`, not 100. If a required dimension is BLOCKED or unknown, overall score is marked provisional. The gate remains independent from the score.

## 7. Gate semantics

- `PASS`: all required applicable checks passed; no unresolved blocking findings.
- `FAIL`: one or more required checks failed or a blocking finding exists.
- `BLOCKED`: the gate could not be determined because required checks were not runnable; never report as PASS.
- `NOT_APPLICABLE`: only for a check demonstrably irrelevant to the project or scope, with reason.
- `SKIPPED`: optional check not run; reported distinctly.

## 8. Standard report

Every run emits JSON and HTML with:
- EQES and runner version
- application, scope, target, commit if available
- start/end timestamps and environment label
- each check's ID, dimension, requiredness, status, command, exit code, duration, summary
- findings, severity, confidence, evidence paths/URLs
- skipped, blocked, not-applicable checks and reasons
- quality score and coverage caveats
- final gate and rationale

## 9. AI-assisted review

AI review is advisory by default. It must:
- evaluate supplied screenshots/DOM/context only;
- distinguish observed facts from hypotheses;
- provide a location/evidence for every finding;
- never invent execution results;
- not override machine gate outcomes;
- require human confirmation before treating subjective findings as release blockers.

## 10. Exceptions

Exceptions must be scoped to a check and include owner, rationale, expiration date, and approving authority. Expired exceptions revert to blocking configuration errors. An exception does not rewrite the observed result; it changes only the policy decision with an auditable record.

## 11. Change management

Version the standard, schemas, profiles, and runner together. Gate semantic changes require migration notes and a pilot. Each application pins a tested version.

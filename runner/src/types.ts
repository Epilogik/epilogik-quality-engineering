export type Status = "PASS" | "FAIL" | "BLOCKED" | "NOT_APPLICABLE" | "SKIPPED";
export type Scope = "quick" | "feature" | "regression" | "release";
export type GateMode = "observe" | "enforce";
export type QualityMode = "required" | "optional" | "not_applicable";
export type ApplicationType =
  | "web-ui"
  | "mobile-web"
  | "api"
  | "backend"
  | "worker"
  | "desktop"
  | "full-stack"
  | "library"
  | "contracts"
  | "infra"
  | "workflows";

export type FailureCategory =
  | "assertion"
  | "timeout"
  | "command_not_found"
  | "start_error"
  | "nonzero_exit"
  | "missing_command"
  | "prerequisite"
  | "malformed_output"
  | "runner_error"
  | "signal"
  | "unknown";

export type CheckSpec = {
  id: string;
  dimension: string;
  commandKey: string;
  scopes: Scope[];
  adapter?: string;
  timeoutMs?: number;
  description?: string;
  /** Optional tool keys that must satisfy environment.requires / tools constraints. */
  requiresTools?: string[];
};

export type CheckResult = {
  id: string;
  dimension: string;
  required: boolean;
  commandKey: string;
  command?: string;
  adapter: string;
  status: Status;
  summary: string;
  exitCode: number | null;
  durationMs: number;
  startedAt?: string;
  finishedAt?: string;
  evidence?: string[];
  reason?: string;
  failureCategory?: FailureCategory;
  logPath?: string;
  excerpt?: string;
  truncated?: boolean;
  diagnostics?: {
    failingTest?: string;
    failingFile?: string;
    assertion?: string;
    signal?: string | null;
  };
  /** Adapter-specific structured evidence (TRX totals, build diagnostics, etc.). */
  structured?: {
    capability?: string;
    zeroTests?: boolean;
    discoveredTests?: number;
    executedTests?: number;
    passedTests?: number;
    failedTests?: Array<{ id?: string; name: string; message?: string }>;
    skippedTests?: number;
    warningCount?: number;
    errorCount?: number;
    diagnosticCodes?: Record<string, number>;
    evidenceFiles?: string[];
    staleEvidence?: boolean;
    sharedEvidenceWith?: string[];
    /** Extensible fields for security/contract/performance adapters. */
    [key: string]: unknown;
  };
  semanticCapability?: string;
};

export type PrerequisiteResult = {
  id: string;
  declared: string;
  status: "PASS" | "FAIL" | "BLOCKED" | "SKIPPED" | "NOT_APPLICABLE";
  expected?: string;
  detected?: string;
  summary: string;
};

export type EqesPin = {
  version: string;
  source?: string;
  integrity?: string;
};

export type CoverageMetric = "lines" | "branches" | "functions" | "statements";
export type CoverageInput = {
  project: string;
  workspace: string;
  criticality?: string;
  format: "cobertura" | "istanbul-summary";
  /** Path inside the empty, run-owned EQES_EVIDENCE_DIR. */
  artifact: string;
  /** Relative to projectRoot; resolves relative source-file identities in this report. */
  source_root?: string;
};
export type CoveragePolicy = {
  metric: CoverageMetric;
  minimum: number;
  scope?: Scope;
  profile?: string;
  project?: string;
  workspace?: string;
  criticality?: string;
};
export type ReliabilityScenario = {
  id: string;
  category: string;
  test: string;
  fault: string;
  expected: string;
};

export type ProjectConfig = {
  standard: string;
  standard_version: string;
  application: {
    name: string;
    type: ApplicationType;
    description?: string;
  };
  eqes?: EqesPin;
  profile?: string;
  gate_mode?: GateMode;
  commands: Record<string, string>;
  quality?: Record<string, QualityMode>;
  coverage?: { inputs: CoverageInput[]; policies?: CoveragePolicy[] };
  reliability?: { artifact: string; scenarios: ReliabilityScenario[] };
  checks?: Partial<
    Record<
      string,
      {
        required?: boolean;
        timeout_ms?: number;
        adapter?: string;
        /** Peer check IDs that intentionally share the same command/evidence. */
        shared_evidence_with?: string[];
        depends_on?: string[];
        trx_directory?: string;
      }
    >
  >;
  ui?: {
    base_url?: string;
    viewports?: string[];
  };
  reporting?: {
    directory?: string;
    formats?: string[];
    include_environment_variables?: boolean;
    /** Max characters kept in HTML/JSON excerpts (full log still written). */
    excerpt_chars?: number;
    /** Max bytes written to a single check log file (0 = unlimited within practical OS limits). */
    max_log_bytes?: number;
  };
  environment?: {
    capability?: "standard" | "python";
    python_restore?: string;
    notes?: string;
    /**
     * Tool constraints. Preferred forms:
     * - `node>=20` / `dotnet>=10` (semver range / minimum)
     * - `node20` / `dotnet10` means major >= N (forward-compatible)
     * - `docker`, `python`, `playwright-chromium` (presence)
     * Unrecognized mandatory declarations FAIL (never silent SKIP success).
     */
    requires?: Array<string | { tool: string; version?: string; required?: boolean }>;
  };
};

export type GateEvaluation = {
  gate: "PASS" | "FAIL" | "BLOCKED";
  gatePassed: boolean;
  reason: string;
  requiredFailed: string[];
  requiredBlocked: string[];
  optionalFailed: string[];
};

/** Authoritative process exit codes. */
export const EXIT = {
  /** Diagnostic completed. In enforce mode also means gatePassed. */
  OK: 0,
  /** Enforce mode: gate did not pass. */
  GATE_NOT_PASSED: 1,
  /** Runner/config/schema error. */
  RUNNER_ERROR: 2,
  /** Sync conflicts. */
  SYNC_CONFLICT: 3,
  /** Native runner invoked on an unsupported OS (non-Linux). */
  UNSUPPORTED_RUNTIME: 4
} as const;

export type RunReport = {
  standard: "EQES";
  /** Report payload schema version (independent of runner semver). */
  schemaVersion: string;
  standardVersion: string;
  runnerVersion: string;
  runId: string;
  application: string;
  applicationType: string;
  profile: string | null;
  scope: Scope;
  target: string | null;
  gateMode: GateMode;
  /** True only when gate === PASS. */
  gatePassed: boolean;
  /**
   * How process.exitCode was chosen.
   * observe_compat: exit 0 even if !gatePassed (diagnostic completion ≠ gate success).
   * enforce: exit 0 iff gatePassed.
   */
  processExitPolicy: "observe_compat" | "enforce";
  /** Exit code the CLI will use for this run (excluding later runner crashes). */
  processExitCode: number;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  repository?: {
    remote?: string | null;
    branch?: string | null;
    commit?: string | null;
  };
  environment: {
    platform: string;
    runtimeSha256?: string;
    configSha256?: string;
    effectiveConfigSha256?: string;
    node: string;
    cwd: string;
    detectedTools: string[];
    prerequisites: PrerequisiteResult[];
  };
  checks: CheckResult[];
  gate: "PASS" | "FAIL" | "BLOCKED";
  gateReason: string;
  summary: {
    requiredFailed: string[];
    requiredBlocked: string[];
    optionalFailed: string[];
    executed: number;
    skipped: number;
    blocked: number;
    notApplicable: number;
  };
  /** Informational only — never overrides gate. Fraction of PASS among PASS+FAIL executed checks. */
  score: number | null;
  scoreMeaning: string;
  caveats: string[];
  limitations: string[];
  configDiagnostics?: Array<{
    severity: "error" | "warning" | "info";
    code: string;
    message: string;
    checkIds?: string[];
  }>;
  correlatedFailures?: Array<{
    key: string;
    checkIds: string[];
    summary: string;
  }>;
  executionCompleteness?: {
    scopeIsFullCertification: boolean;
    omittedCheckIds: string[];
  };
};

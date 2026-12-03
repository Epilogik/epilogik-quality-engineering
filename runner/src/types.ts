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

export type CheckSpec = {
  id: string;
  dimension: string;
  commandKey: string;
  scopes: Scope[];
  adapter?: string;
  timeoutMs?: number;
  description?: string;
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
  evidence?: string[];
  reason?: string;
};

export type EqesPin = {
  version: string;
  source?: string;
  integrity?: string;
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
  checks?: Partial<Record<string, { required?: boolean; timeout_ms?: number; adapter?: string }>>;
  ui?: {
    base_url?: string;
    viewports?: string[];
  };
  reporting?: {
    directory?: string;
    formats?: string[];
    include_environment_variables?: boolean;
  };
  environment?: {
    notes?: string;
    requires?: string[];
  };
};

export type RunReport = {
  standard: "EQES";
  standardVersion: string;
  runnerVersion: string;
  runId: string;
  application: string;
  applicationType: string;
  profile: string | null;
  scope: Scope;
  target: string | null;
  gateMode: GateMode;
  startedAt: string;
  finishedAt: string;
  repository?: {
    remote?: string | null;
    branch?: string | null;
    commit?: string | null;
  };
  environment: {
    platform: string;
    node: string;
    cwd: string;
    detectedTools: string[];
  };
  checks: CheckResult[];
  gate: "PASS" | "FAIL" | "BLOCKED";
  gateReason: string;
  score: number | null;
  caveats: string[];
  limitations: string[];
};

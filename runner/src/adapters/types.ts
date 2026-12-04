import type { CheckResult, CheckSpec, ProjectConfig, Scope } from "../types.js";

export type AdapterContext = {
  config: ProjectConfig;
  projectRoot: string;
  spec: CheckSpec;
  required: boolean;
  command?: string;
  timeoutMs: number;
  artifactDir: string;
  runId: string;
  scope: Scope;
  evidenceDir?: string;
  excerptChars: number;
  maxLogBytes: number;
};

export type Adapter = {
  id: string;
  description: string;
  run(ctx: AdapterContext): Promise<CheckResult>;
};

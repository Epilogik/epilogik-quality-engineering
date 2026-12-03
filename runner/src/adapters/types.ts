import type { CheckResult, CheckSpec, ProjectConfig } from "../types.js";

export type AdapterContext = {
  config: ProjectConfig;
  projectRoot: string;
  spec: CheckSpec;
  required: boolean;
  command?: string;
  timeoutMs: number;
};

export type Adapter = {
  id: string;
  description: string;
  run(ctx: AdapterContext): Promise<CheckResult>;
};

import type { ApplicationType, CheckSpec, Scope } from "./types.js";

export const DEFAULT_CHECKS: CheckSpec[] = [
  {
    id: "build",
    dimension: "functional",
    commandKey: "build",
    scopes: ["feature", "regression", "release"],
    adapter: "generic-command",
    description: "Compile / production build"
  },
  {
    id: "lint",
    dimension: "functional",
    commandKey: "lint",
    scopes: ["quick", "feature", "regression", "release"],
    adapter: "generic-command",
    description: "Lint / static analysis"
  },
  {
    id: "unit",
    dimension: "functional",
    commandKey: "unit",
    scopes: ["quick", "feature", "regression", "release"],
    adapter: "generic-command",
    description: "Unit tests"
  },
  {
    id: "integration",
    dimension: "functional",
    commandKey: "integration",
    scopes: ["feature", "regression", "release"],
    adapter: "generic-command",
    description: "Integration tests"
  },
  {
    id: "e2e",
    dimension: "functional",
    commandKey: "e2e",
    scopes: ["feature", "regression", "release"],
    adapter: "playwright",
    description: "End-to-end / browser tests"
  },
  {
    id: "contract",
    dimension: "contracts",
    commandKey: "contract",
    scopes: ["feature", "regression", "release"],
    adapter: "generic-command",
    description: "API / OpenAPI contract tests"
  },
  {
    id: "accessibility",
    dimension: "accessibility",
    commandKey: "accessibility",
    scopes: ["feature", "regression", "release"],
    adapter: "axe-core",
    description: "Automated accessibility checks"
  },
  {
    id: "visual",
    dimension: "visual",
    commandKey: "visual",
    scopes: ["feature", "regression", "release"],
    adapter: "generic-command",
    description: "Visual regression"
  },
  {
    id: "responsive",
    dimension: "responsive",
    commandKey: "responsive",
    scopes: ["feature", "regression", "release"],
    adapter: "generic-command",
    description: "Responsive / viewport checks"
  },
  {
    id: "performance",
    dimension: "performance",
    commandKey: "performance",
    scopes: ["regression", "release"],
    adapter: "lighthouse",
    description: "Performance measurement"
  },
  {
    id: "security",
    dimension: "security",
    commandKey: "security",
    scopes: ["regression", "release"],
    adapter: "generic-command",
    description: "Dependency / security scan"
  },
  {
    id: "reliability",
    dimension: "reliability",
    commandKey: "reliability",
    scopes: ["feature", "regression", "release"],
    adapter: "generic-command",
    description: "Reliability / resilience checks"
  }
];

/** Profile-informed defaults for which dimensions start as required. */
export const PROFILE_QUALITY: Record<string, Record<string, "required" | "optional" | "not_applicable">> = {
  "web-ui": {
    functional: "required",
    accessibility: "required",
    visual: "optional",
    responsive: "optional",
    performance: "optional",
    security: "optional",
    contracts: "optional",
    reliability: "optional"
  },
  "full-stack": {
    functional: "required",
    accessibility: "required",
    visual: "optional",
    responsive: "optional",
    performance: "optional",
    security: "optional",
    contracts: "required",
    reliability: "optional"
  },
  api: {
    functional: "required",
    contracts: "required",
    security: "optional",
    performance: "optional",
    accessibility: "not_applicable",
    visual: "not_applicable",
    responsive: "not_applicable",
    reliability: "optional"
  },
  backend: {
    functional: "required",
    contracts: "optional",
    security: "optional",
    performance: "optional",
    accessibility: "not_applicable",
    visual: "not_applicable",
    responsive: "not_applicable",
    reliability: "optional"
  },
  worker: {
    functional: "required",
    contracts: "optional",
    security: "optional",
    performance: "optional",
    accessibility: "not_applicable",
    visual: "not_applicable",
    responsive: "not_applicable",
    reliability: "optional"
  },
  library: {
    functional: "required",
    accessibility: "optional",
    visual: "optional",
    responsive: "not_applicable",
    performance: "optional",
    security: "optional",
    contracts: "optional",
    reliability: "optional"
  },
  contracts: {
    functional: "required",
    contracts: "required",
    security: "optional",
    performance: "not_applicable",
    accessibility: "not_applicable",
    visual: "not_applicable",
    responsive: "not_applicable",
    reliability: "not_applicable"
  },
  infra: {
    functional: "required",
    contracts: "optional",
    security: "optional",
    performance: "not_applicable",
    accessibility: "not_applicable",
    visual: "not_applicable",
    responsive: "not_applicable",
    reliability: "optional"
  },
  workflows: {
    functional: "required",
    contracts: "optional",
    security: "optional",
    performance: "not_applicable",
    accessibility: "not_applicable",
    visual: "not_applicable",
    responsive: "not_applicable",
    reliability: "optional"
  },
  "mobile-web": {
    functional: "required",
    accessibility: "required",
    visual: "optional",
    responsive: "required",
    performance: "optional",
    security: "optional",
    contracts: "optional",
    reliability: "optional"
  },
  desktop: {
    functional: "required",
    accessibility: "optional",
    visual: "optional",
    responsive: "not_applicable",
    performance: "optional",
    security: "optional",
    contracts: "optional",
    reliability: "optional"
  }
};

export function profileForType(type: ApplicationType): string {
  return type;
}

export function checksForScope(scope: Scope): CheckSpec[] {
  return DEFAULT_CHECKS.filter((c) => c.scopes.includes(scope));
}

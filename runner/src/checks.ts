import type { ApplicationType, CheckSpec, Scope } from "./types.js";

/**
 * Default check matrix. Individual static checks (lint / typecheck / boundaries)
 * are separate so aggregated wrappers like `npm run gate:static` are not required.
 * Projects may still point `lint` at an aggregate command for compatibility.
 */
export const DEFAULT_CHECKS: CheckSpec[] = [
  {
    id: "build",
    dimension: "functional",
    commandKey: "build",
    scopes: ["feature", "regression", "release"],
    adapter: "generic-command",
    description: "Compile / production build (use checks.build.adapter=dotnet-build for structured MSBuild evidence)"
  },
  {
    id: "lint",
    dimension: "functional",
    commandKey: "lint",
    scopes: ["quick", "feature", "regression", "release"],
    adapter: "generic-command",
    description: "Lint / formatting / static analysis (must not be a duplicate build)"
  },
  {
    id: "typecheck",
    dimension: "functional",
    commandKey: "typecheck",
    scopes: ["quick", "feature", "regression", "release"],
    adapter: "generic-command",
    description: "TypeScript / compiler typecheck (independent of lint)"
  },
  {
    id: "boundaries",
    dimension: "architecture",
    commandKey: "boundaries",
    scopes: ["quick", "feature", "regression", "release"],
    adapter: "generic-command",
    description: "Architecture / dependency-boundary validation"
  },
  {
    id: "architecture",
    dimension: "architecture",
    commandKey: "architecture",
    scopes: ["feature", "regression", "release"],
    adapter: "generic-command",
    description: "Architecture tests (NetArchTest / equivalent; prefer adapter=dotnet-test)"
  },
  {
    id: "unit",
    dimension: "functional",
    commandKey: "unit",
    scopes: ["quick", "feature", "regression", "release"],
    adapter: "generic-command",
    description: "Unit tests (prefer adapter=dotnet-test or vitest for structured evidence)"
  },
  {
    id: "integration",
    dimension: "functional",
    commandKey: "integration",
    scopes: ["feature", "regression", "release"],
    adapter: "generic-command",
    description: "Integration tests (prefer adapter=dotnet-test for TRX evidence)"
  },
  {
    id: "e2e",
    dimension: "functional",
    commandKey: "e2e",
    scopes: ["feature", "regression", "release"],
    adapter: "playwright",
    requiresTools: ["playwright-chromium"],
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
    id: "coverage",
    dimension: "coverage",
    commandKey: "coverage",
    scopes: ["quick", "feature", "regression", "release"],
    adapter: "coverage",
    description: "Current, declared coverage artifacts and project-approved policies"
  },
  {
    id: "reliability",
    dimension: "reliability",
    commandKey: "reliability",
    scopes: ["feature", "regression", "release"],
    adapter: "dotnet-test",
    description: "Reliability / resilience checks"
  }
];

export const PROFILE_QUALITY: Record<
  string,
  Record<string, "required" | "optional" | "not_applicable">
> = {
  "web-ui": {
    functional: "required",
    architecture: "not_applicable",
    accessibility: "required",
    visual: "optional",
    responsive: "optional",
    performance: "optional",
    security: "optional",
    contracts: "optional",
    reliability: "optional",
    // Decomposed static checks default optional unless configured
    typecheck: "optional",
    boundaries: "optional"
  },
  "full-stack": {
    functional: "required",
    architecture: "optional",
    accessibility: "optional",
    visual: "optional",
    responsive: "optional",
    performance: "optional",
    security: "optional",
    contracts: "optional",
    reliability: "optional",
    typecheck: "optional",
    boundaries: "optional"
  },
  api: {
    functional: "required",
    architecture: "optional",
    contracts: "optional",
    security: "optional",
    performance: "optional",
    accessibility: "not_applicable",
    visual: "not_applicable",
    responsive: "not_applicable",
    reliability: "optional",
    typecheck: "not_applicable",
    boundaries: "optional"
  },
  backend: {
    functional: "required",
    architecture: "optional",
    contracts: "optional",
    security: "optional",
    performance: "optional",
    accessibility: "not_applicable",
    visual: "not_applicable",
    responsive: "not_applicable",
    reliability: "optional",
    typecheck: "not_applicable",
    boundaries: "optional"
  },
  worker: {
    functional: "required",
    architecture: "optional",
    contracts: "optional",
    security: "optional",
    performance: "optional",
    accessibility: "not_applicable",
    visual: "not_applicable",
    responsive: "not_applicable",
    reliability: "optional",
    typecheck: "not_applicable",
    boundaries: "optional"
  },
  library: {
    functional: "required",
    architecture: "not_applicable",
    accessibility: "optional",
    visual: "optional",
    responsive: "not_applicable",
    performance: "optional",
    security: "optional",
    contracts: "optional",
    reliability: "optional",
    typecheck: "optional",
    boundaries: "optional"
  },
  contracts: {
    functional: "optional",
    architecture: "not_applicable",
    contracts: "optional",
    security: "optional",
    performance: "not_applicable",
    accessibility: "not_applicable",
    visual: "not_applicable",
    responsive: "not_applicable",
    reliability: "not_applicable",
    typecheck: "not_applicable",
    boundaries: "not_applicable"
  },
  infra: {
    functional: "optional",
    architecture: "not_applicable",
    contracts: "optional",
    security: "optional",
    performance: "not_applicable",
    accessibility: "not_applicable",
    visual: "not_applicable",
    responsive: "not_applicable",
    reliability: "optional",
    typecheck: "not_applicable",
    boundaries: "not_applicable"
  },
  workflows: {
    functional: "optional",
    architecture: "not_applicable",
    contracts: "optional",
    security: "optional",
    performance: "not_applicable",
    accessibility: "not_applicable",
    visual: "not_applicable",
    responsive: "not_applicable",
    reliability: "optional",
    typecheck: "not_applicable",
    boundaries: "not_applicable"
  },
  "mobile-web": {
    functional: "required",
    architecture: "not_applicable",
    accessibility: "required",
    visual: "optional",
    responsive: "required",
    performance: "optional",
    security: "optional",
    contracts: "optional",
    reliability: "optional",
    typecheck: "optional",
    boundaries: "optional"
  },
  desktop: {
    functional: "required",
    architecture: "not_applicable",
    accessibility: "optional",
    visual: "optional",
    responsive: "not_applicable",
    performance: "optional",
    security: "optional",
    contracts: "optional",
    reliability: "optional",
    typecheck: "optional",
    boundaries: "optional"
  }
};

export function profileForType(type: ApplicationType): string {
  return type;
}

export function checksForScope(scope: Scope): CheckSpec[] {
  return DEFAULT_CHECKS.filter((c) => c.scopes.includes(scope));
}

import type { CheckSpec } from "./types.js";

export type DependencyGraph = {
  order: string[];
  edges: Record<string, string[]>;
  cycles: string[][];
};

export function buildDependencyGraph(
  specs: CheckSpec[],
  dependsOn: Record<string, string[] | undefined>
): DependencyGraph {
  const ids = new Set(specs.map((s) => s.id));
  const edges: Record<string, string[]> = {};
  for (const s of specs) {
    const deps = (dependsOn[s.id] ?? []).filter((d) => ids.has(d));
    edges[s.id] = deps;
  }

  const cycles: string[][] = [];
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const stack: string[] = [];

  const dfs = (id: string) => {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      const idx = stack.indexOf(id);
      cycles.push(stack.slice(idx).concat(id));
      return;
    }
    visiting.add(id);
    stack.push(id);
    for (const d of edges[id] ?? []) dfs(d);
    stack.pop();
    visiting.delete(id);
    visited.add(id);
  };
  for (const id of ids) dfs(id);

  // Kahn topological order among specs
  const indeg: Record<string, number> = {};
  for (const id of ids) indeg[id] = 0;
  for (const [id, deps] of Object.entries(edges)) {
    for (const _d of deps) indeg[id] = (indeg[id] ?? 0) + 1;
  }
  // edges mean id depends on deps → deps must run first
  const dependents: Record<string, string[]> = {};
  for (const [id, deps] of Object.entries(edges)) {
    for (const d of deps) {
      dependents[d] = dependents[d] ?? [];
      dependents[d]!.push(id);
    }
  }
  const ready = [...ids].filter((id) => (edges[id] ?? []).length === 0);
  const order: string[] = [];
  const remaining = new Map([...ids].map((id) => [id, new Set(edges[id] ?? [])]));
  while (ready.length) {
    const id = ready.shift()!;
    order.push(id);
    for (const [other, deps] of remaining) {
      if (deps.delete(id) && deps.size === 0 && !order.includes(other)) ready.push(other);
    }
    remaining.delete(id);
  }
  // append leftovers (cycles)
  for (const id of ids) if (!order.includes(id)) order.push(id);

  return { order, edges, cycles };
}

export function shouldSkipDueToDependencyFailure(
  checkId: string,
  edges: Record<string, string[]>,
  failedOrBlocked: Set<string>
): string | null {
  for (const dep of edges[checkId] ?? []) {
    if (failedOrBlocked.has(dep)) return dep;
  }
  return null;
}

import { spawnSync } from "node:child_process";

function git(cwd: string, args: string[]): string | null {
  try {
    const result = spawnSync("git", args, {
      cwd,
      encoding: "utf8",
      windowsHide: true,
      timeout: 5_000
    });
    if (result.status !== 0) return null;
    return (result.stdout ?? "").trim() || null;
  } catch {
    return null;
  }
}

export function collectGitMeta(cwd: string): {
  remote: string | null;
  branch: string | null;
  commit: string | null;
} {
  return {
    remote: git(cwd, ["remote", "get-url", "origin"]),
    branch: git(cwd, ["rev-parse", "--abbrev-ref", "HEAD"]),
    commit: git(cwd, ["rev-parse", "HEAD"])
  };
}

export async function detectTools(): Promise<string[]> {
  const tools: Array<{ name: string; args: string[] }> = [
    { name: "node", args: ["-v"] },
    { name: "npm", args: ["-v"] },
    { name: "dotnet", args: ["--version"] },
    { name: "python", args: ["--version"] },
    { name: "docker", args: ["version", "--format", "{{.Server.Version}}"] }
  ];
  const found: string[] = [];
  for (const tool of tools) {
    try {
      const result = spawnSync(tool.name, tool.args, {
        encoding: "utf8",
        windowsHide: true,
        timeout: 5_000
      });
      if (result.status === 0) {
        const ver = (result.stdout || result.stderr || "").trim().split(/\r?\n/)[0];
        found.push(`${tool.name}:${ver || "present"}`);
      }
    } catch {
      // not found
    }
  }
  return found;
}

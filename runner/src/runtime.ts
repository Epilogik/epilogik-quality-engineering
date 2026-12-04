import { EXIT } from "./types.js";

/** Official EQES execution OS. Host editors may run on Windows/macOS via Linux container/WSL. */
export const EQES_EXECUTION_OS = "linux" as const;

export type RuntimeSupport = {
  supported: boolean;
  platform: NodeJS.Platform;
  message: string;
  exitCode: number;
};

/**
 * Native EQES runner executes only on Linux (including WSL2 and Linux containers).
 * Windows/macOS hosts must use the documented Linux container/WSL launcher.
 */
export function assessExecutionRuntime(
  platform: NodeJS.Platform = process.platform
): RuntimeSupport {
  if (platform === "linux") {
    return {
      supported: true,
      platform,
      message: "EQES execution runtime: linux",
      exitCode: EXIT.OK
    };
  }

  const host = platform === "win32" ? "Windows" : platform === "darwin" ? "macOS" : platform;
  return {
    supported: false,
    platform,
    message: [
      `EQES 0.4.0 does not support native execution on ${host}.`,
      "Official execution OS: Linux only (native Linux, Linux container, or WSL2).",
      "From a Windows/macOS host, use the workspace launcher:",
      "  node <eqes>/scripts/host-qe.mjs --project <consumer> test --scope <scope>",
      "or run inside WSL2/Linux with EQES_HOME pointing at the central checkout.",
      "Do not interpret a missing gate as PASS — no quality checks were executed."
    ].join("\n"),
    exitCode: EXIT.UNSUPPORTED_RUNTIME
  };
}

export function assertLinuxExecutionRuntime(): void {
  const assessment = assessExecutionRuntime();
  if (assessment.supported) return;
  console.error(assessment.message);
  process.exit(assessment.exitCode);
}

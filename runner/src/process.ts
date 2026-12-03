import { spawn } from "node:child_process";
import { redact } from "./redaction.js";

export type CommandResult = {
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
  startError?: string;
};

const PLACEHOLDER = /\bREPLACE_ME\b/;

export function isPlaceholderCommand(command?: string | null): boolean {
  if (!command || !command.trim()) return true;
  return PLACEHOLDER.test(command);
}

/**
 * Execute an explicitly configured project command.
 * Commands come from project config (trusted repository content), never from untrusted CLI free-text.
 */
export async function runConfiguredCommand(
  command: string,
  cwd: string,
  timeoutMs = 15 * 60 * 1000,
  maxOutput = 32_000
): Promise<CommandResult> {
  const started = Date.now();
  return await new Promise((resolve) => {
    const child = spawn(command, {
      cwd,
      shell: true,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;

    const append = (target: "stdout" | "stderr", chunk: Buffer) => {
      const text = chunk.toString("utf8");
      if (target === "stdout") {
        if (stdout.length < maxOutput) stdout += text.slice(0, maxOutput - stdout.length);
      } else if (stderr.length < maxOutput) {
        stderr += text.slice(0, maxOutput - stderr.length);
      }
    };

    child.stdout?.on("data", (c: Buffer) => append("stdout", c));
    child.stderr?.on("data", (c: Buffer) => append("stderr", c));

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => {
        if (!child.killed) child.kill("SIGKILL");
      }, 5_000).unref();
    }, timeoutMs);

    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({
        exitCode: null,
        signal: null,
        stdout: redact(stdout),
        stderr: redact(stderr),
        durationMs: Date.now() - started,
        timedOut,
        startError: err.message
      });
    });

    child.on("close", (code, signal) => {
      clearTimeout(timer);
      resolve({
        exitCode: code,
        signal,
        stdout: redact(stdout),
        stderr: redact(stderr),
        durationMs: Date.now() - started,
        timedOut
      });
    });
  });
}

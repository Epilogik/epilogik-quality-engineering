import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { redact } from "./redaction.js";
import { knownNoEvidenceReason } from "./semantic-command.js";

export type CommandResult = {
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  /** Bounded in-memory capture for excerpts (already redacted). */
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
  startError?: string;
  logPath?: string;
  truncated: boolean;
  bytesWritten: number;
};

export function isPlaceholderCommand(command?: string | null): boolean {
  return knownNoEvidenceReason(command) !== undefined;
}

export type RunCommandOptions = {
  cwd: string;
  timeoutMs?: number;
  /** Soft bound for in-memory excerpt buffers. */
  excerptChars?: number;
  /** Hard bound for log file size; 0 = no soft cap beyond practical streaming. */
  maxLogBytes?: number;
  /** Directory for check logs (created if needed). */
  artifactDir?: string;
  evidenceDir?: string;
  checkId?: string;
};

/**
 * Execute an explicitly configured project command.
 * Commands come from project config (trusted repository content), never from untrusted CLI free-text.
 * Full output is spilled to a log file when artifactDir is set; memory keeps only a bounded excerpt.
 */
export async function runConfiguredCommand(
  command: string,
  options: RunCommandOptions
): Promise<CommandResult> {
  const {
    cwd,
    timeoutMs = 15 * 60 * 1000,
    excerptChars = 8_000,
    maxLogBytes = 5_000_000,
    artifactDir,
    checkId = "check"
  } = options;

  const started = Date.now();
  let logPath: string | undefined;
  let logStream: ReturnType<typeof createWriteStream> | undefined;
  let bytesWritten = 0;
  let truncated = false;

  if (artifactDir) {
    await mkdir(artifactDir, { recursive: true });
    logPath = join(artifactDir, `${sanitizeId(checkId)}.log`);
    logStream = createWriteStream(logPath, { flags: "w", encoding: "utf8" });
    logStream.write(`# EQES check log\n# command: ${redact(command)}\n# cwd: ${cwd}\n# started: ${new Date().toISOString()}\n\n`);
  }

  return await new Promise((resolvePromise) => {
    // Linux-only: new process group so timeouts can SIGTERM/SIGKILL the whole tree.
    const child = spawn(command, {
      cwd,
      shell: true,
      env: {
        ...process.env,
        EQES_HOME: process.env.EQES_HOME || fileURLToPath(new URL("../../", import.meta.url)),
        ...(options.evidenceDir && { EQES_EVIDENCE_DIR: options.evidenceDir })
      },
      stdio: ["ignore", "pipe", "pipe"],
      detached: true
    });

    let stdout = "";
    let stderr = "";

    const writeLog = (stream: "stdout" | "stderr", chunk: Buffer) => {
      const text = chunk.toString("utf8");
      const safe = redact(text);
      if (stream === "stdout") {
        if (stdout.length < excerptChars) stdout += safe.slice(0, excerptChars - stdout.length);
      } else if (stderr.length < excerptChars) {
        stderr += safe.slice(0, excerptChars - stderr.length);
      }
      if (logStream && !truncated) {
        const header = `[${stream}] `;
        const payload = header + safe;
        const remaining = maxLogBytes > 0 ? maxLogBytes - bytesWritten : Number.POSITIVE_INFINITY;
        if (payload.length > remaining) {
          logStream.write(payload.slice(0, Math.max(0, remaining)));
          logStream.write("\n\n[EQES] log truncated: max_log_bytes exceeded\n");
          bytesWritten = maxLogBytes;
          truncated = true;
        } else {
          logStream.write(payload);
          bytesWritten += payload.length;
        }
      } else if (!logStream && (stdout.length >= excerptChars || stderr.length >= excerptChars)) {
        truncated = true;
      }
    };

    child.stdout?.on("data", (c: Buffer) => writeLog("stdout", c));
    child.stderr?.on("data", (c: Buffer) => writeLog("stderr", c));

    const killTree = () => {
      const pid = child.pid;
      if (!pid) return;
      try {
        process.kill(-pid, "SIGTERM");
      } catch {
        try {
          child.kill("SIGTERM");
        } catch {
          /* ignore */
        }
      }
      setTimeout(() => {
        try {
          process.kill(-pid, "SIGKILL");
        } catch {
          try {
            child.kill("SIGKILL");
          } catch {
            /* ignore */
          }
        }
      }, 5_000).unref();
    };

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killTree();
    }, timeoutMs);

    const finish = (result: Omit<CommandResult, "logPath" | "truncated" | "bytesWritten">) => {
      clearTimeout(timer);
      const done = () =>
        resolvePromise({
          ...result,
          logPath,
          truncated,
          bytesWritten
        });
      if (logStream) {
        logStream.end(`\n# finished: ${new Date().toISOString()}\n`, done);
      } else {
        done();
      }
    };

    child.on("error", (err) => {
      finish({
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
      finish({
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

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80);
}

export function ensureArtifactDir(base: string, runId: string): string {
  return join(base, "logs", runId);
}

export { dirname };

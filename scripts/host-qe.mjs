#!/usr/bin/env node
/**
 * Host launcher for EQES 0.4.0.
 * - On Linux: delegates to the native runner (EQES_HOME or workspace central).
 * - On Windows/macOS: delegates entirely to the official Linux container image.
 * This is not a second native runner implementation.
 */
import { spawn, spawnSync } from "node:child_process";
import { access, constants } from "node:fs";
import { realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const accessAsync = promisify(access);
const here = dirname(fileURLToPath(import.meta.url));
const eqesRoot = resolve(process.env.EQES_HOME || join(here, ".."));
const capabilities = {
  standard: { repo: "epilogik/eqes-linux", file: "Dockerfile" },
  python: { repo: "epilogik/eqes-linux-python", file: "Dockerfile.python" }
};

async function exists(path) {
  try {
    await accessAsync(path, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function parseArgs(argv) {
  const out = { project: process.cwd(), passthrough: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--project" && argv[i + 1]) {
      out.project = resolve(argv[++i]);
    } else if (a === "--image" && argv[i + 1]) {
      out.image = argv[++i];
    } else if (a === "--help" || a === "-h") {
      out.help = true;
    } else {
      out.passthrough.push(a);
    }
  }
  return out;
}

async function resolveRunner() {
  const candidates = [];
  if (process.env.EQES_HOME) {
    candidates.push(join(process.env.EQES_HOME, "runner", "dist", "index.js"));
  }
  candidates.push(join(eqesRoot, "runner", "dist", "index.js"));
  for (const c of candidates) {
    if (await exists(c)) return c;
  }
  return null;
}

function ensureImage(image, capability, version, custom) {
  const inspect = () => {
    const r = spawnSync("docker", ["image", "inspect", "--format", "{{json .Config.Labels}}", image], { encoding: "utf8", timeout: 15_000 });
    const labels = r.status === 0 ? JSON.parse(r.stdout) : {};
    return labels?.["org.epilogik.eqes.version"] === version &&
      labels?.["org.epilogik.eqes.capability"] === capability && labels?.["org.epilogik.eqes.runtime"] === "linux";
  };
  if (!image || image.startsWith("-")) throw Error("Invalid image reference");
  if (!inspect()) {
    if (custom) throw Error(`Image ${image} is unavailable or has incompatible capability/version labels`);
    const build = spawnSync("docker", ["build", "-t", image, "-f", join(eqesRoot, "docker", capabilities[capability].file), join(eqesRoot, "docker")], { stdio: "inherit", timeout: 15 * 60_000 });
    if (build.status !== 0 || !inspect()) throw Error(`Cannot build compatible ${capability} image ${image}`);
  }
}

function runLinuxNative(runner, project, passthrough) {
  const child = spawn(process.execPath, [runner, ...passthrough], {
    cwd: project,
    stdio: "inherit",
    env: { ...process.env, EQES_HOME: process.env.EQES_HOME || eqesRoot, EQES_PROJECT_ROOT: project }
  });
  child.on("exit", (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    process.exit(code ?? 1);
  });
}

function hostNugetPackagesDir() {
  if (process.env.NUGET_PACKAGES && process.env.NUGET_PACKAGES.trim()) {
    return process.env.NUGET_PACKAGES.trim();
  }
  const home = process.env.USERPROFILE || process.env.HOME;
  if (!home) return null;
  return join(home, ".nuget", "packages");
}

/**
 * Consumers like epilogik-web link to sibling repos (e.g. platform/epilogik-ui via file:).
 * Mount the suite/workspace root so those relative links resolve inside the container.
 */
async function resolveMountRoot(project) {
  if (process.env.EQES_WORKSPACE_ROOT) {
    return resolve(process.env.EQES_WORKSPACE_ROOT);
  }
  let dir = project;
  for (let i = 0; i < 10; i++) {
    if (
      (await exists(join(dir, "platform", "epilogik-ui"))) ||
      (await exists(join(dir, "epilogik-quality-engineering"))) ||
      ((await exists(join(dir, "products"))) && (await exists(join(dir, "platform"))))
    ) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return project;
}

function toPosixRelative(from, to) {
  const rel = relative(from, to);
  return rel.split(sep).join("/") || ".";
}

async function runLinuxContainer(customImage, project, passthrough) {
  project = await realpath(project);
  // Loading the schema/config on the host does not execute any quality checks.
  const { loadConfig, loadRunnerVersion } = await import(pathToFileURL(join(eqesRoot, "runner/dist/config.js")).href);
  const index = passthrough.indexOf("--config");
  if (index >= 0 && !passthrough[index + 1]) throw Error("--config requires a path");
  const path = resolve(project, index >= 0 ? passthrough[index + 1] : "epilogik-quality.yml");
  const config = ["doctor", "test"].includes(passthrough[0]) ? await loadConfig(path) : {};
  const capability = config.environment?.capability ?? "standard";
  const version = await loadRunnerVersion();
  if (!Object.hasOwn(capabilities, capability)) throw Error(`Unsupported capability: ${capability}`);
  if (config.eqes?.version && config.eqes.version !== version) throw Error(`Project pin ${config.eqes.version} != launcher runner ${version}`);
  if (index >= 0) {
    const rel = toPosixRelative(project, path);
    if (rel.startsWith("../")) throw Error("--config must be inside the mounted project");
    passthrough[index + 1] = rel;
  }
  const image = customImage || `${capabilities[capability].repo}:${version}`;
  ensureImage(image, capability, version, Boolean(customImage));
  const mountRoot = await realpath(await resolveMountRoot(project));
  const projectRel = toPosixRelative(mountRoot, project);
  const homeRel = toPosixRelative(mountRoot, homedir());
  const includesHome = !isAbsolute(homeRel) && homeRel !== ".." && !homeRel.startsWith("../");
  if (dirname(mountRoot) === mountRoot || isAbsolute(projectRel) || projectRel === ".." || projectRel.startsWith("../") || includesHome) {
    throw Error("Mount root must be a bounded project/workspace containing the selected project");
  }
  // Keep the relative layout used by cross-language contract tests without
  // exposing the whole workspace to Python. Standalone clones also need a
  // normal checkout depth so optional umbrella-relative references can be absent.
  const python = capability === "python";
  const workdir = projectRel !== "." ? `/workspace/${projectRel}` : python ? "/workspace/standalone/project" : "/workspace";
  if (!python && mountRoot !== project) {
    console.error(
      `EQES host launcher: mounting workspace root ${mountRoot} (project ${projectRel})`
    );
  }
  // Mount suite/workspace root (or the project alone) and central EQES.
  const mounts = [
    "-v",
    python ? `${project}:${workdir}` : `${mountRoot}:/workspace${mountRoot === project ? "" : ":ro"}`,
    "-v",
    `${eqesRoot}:/eqes:ro`,
    "-w",
    workdir,
    "-e",
    "EQES_HOME=/eqes",
    "-e",
    `EQES_PROJECT_ROOT=${workdir}`,
    // Product tests that encode Homelab locale calendars (e.g. America/Sao_Paulo).
    "-e",
    `TZ=${process.env.EQES_TZ || process.env.TZ || "America/Sao_Paulo"}`
  ];
  if (!python && mountRoot !== project) mounts.push("-v", `${project}:${workdir}`);
  // .NET creates obj/bin inside sibling ProjectReferences. Keep those writes in the
  // disposable container, not in someone else's checkout or a read-only bind mount.
  const sharedRel = "platform/shared-dotnet";
  const sharedRoot = join(mountRoot, sharedRel);
  if (python && project !== sharedRoot && await exists(join(sharedRoot, "Epilogik.Shared.Dotnet.slnx"))) {
    mounts.push("-v", `${sharedRoot}:/workspace/${sharedRel}:ro`);
  }
  const dotnetRun = capability === "standard" && passthrough[0] === "test" &&
    (Object.values(config.commands ?? {}).some(c => /\bdotnet\s/.test(c)) ||
     config.environment?.requires?.some(r => /^dotnet/.test(typeof r === "string" ? r : r.tool)));
  if (dotnetRun && project !== sharedRoot &&
      await exists(join(sharedRoot, "Epilogik.Shared.Dotnet.slnx"))) {
    mounts.push("-v", `${sharedRoot}:/eqes-reference-src:ro`,
      "--tmpfs", `/workspace/${sharedRel}:uid=10001,gid=10001,mode=0755`,
      "-e", `EQES_REFERENCE_DEST=/workspace/${sharedRel}`);
  }
  if (config.environment?.python_restore) {
    if (capability !== "python") throw Error("python_restore requires the python capability");
    const script = resolve(dirname(path), config.environment.python_restore);
    mounts.push("-e", `EQES_PYTHON_RESTORE=${toPosixRelative(project, script)}`);
  }
  // Isolate Linux node_modules from the host Windows/macOS install when refreshing deps.
  if (process.env.EQES_NPM_CI === "1") {
    mounts.push("--mount", `type=volume,dst=${workdir}/node_modules,volume-nocopy`, "-e", "EQES_NPM_CI=1");
  }
  // Reuse host NuGet global-packages when Homelab Forgejo TLS/DNS is unavailable in-container.
  const nugetPkgs = hostNugetPackagesDir();
  if (dotnetRun && process.env.EQES_CLEAN_RESTORE !== "1" && nugetPkgs && await exists(nugetPkgs)) {
    mounts.push("-v", `${nugetPkgs}:/nuget/packages`);
    mounts.push("-e", "NUGET_PACKAGES=/nuget/packages");
  }
  if (dotnetRun && process.env.EQES_NUGET_CA) {
    const pem = resolve(process.env.EQES_NUGET_CA);
    if (!(await exists(pem))) throw Error("EQES_NUGET_CA must name the operator-trusted public CA PEM");
    mounts.push("-v", `${pem}:/eqes-nuget-root.pem:ro`, "-e", "EQES_NUGET_CA=/eqes-nuget-root.pem");
  }
  // Forward private-feed token when the operator already exported it (never hardcode).
  if (dotnetRun && process.env.EPILOGIK_NUGET_TOKEN) {
    mounts.push("-e", "EPILOGIK_NUGET_TOKEN");
  }
  // Homelab Playwright remediation: forward AuthZ / API / OTP env into the Linux container
  // when the host already set them (host-qe otherwise drops process.env except a small allowlist).
  for (const key of [
    "EPILOGIK_E2E_HOMELAB",
    "EPILOGIK_E2E_PROD_SERVER",
    "PLAYWRIGHT_BASE_URL",
    "PLAYWRIGHT_SKIP_WEBSERVER",
    "E2E_OTP_HANDOFF_DIR",
    "IDENTITY_API_BASE_URL",
    "IDENTITY_INTERNAL_API_KEY",
    "COMMERCE_API_BASE_URL",
    "COMMERCE_INTERNAL_API_KEY",
    "FINANCE_API_BASE_URL",
    "FINANCE_INTERNAL_API_KEY",
    "CRM_API_BASE_URL",
    "CRM_INTERNAL_API_KEY",
    "LIFEOS_INTERNAL_API_KEY",
    "SCHEDULE_PLANS_READ_API_KEY",
    "EQES_PLAYWRIGHT"
  ]) {
    if (process.env[key]) mounts.push("-e", key);
  }
  const otpDir = process.env.E2E_OTP_HANDOFF_DIR?.trim();
  if (otpDir) {
    // Windows host paths contain drive-letter colons; always mount to a fixed Linux path
    // and rewrite the env var seen inside the container.
    mounts.push("-v", `${otpDir}:/eqes-otp-handoff`);
    mounts.push("-e", "E2E_OTP_HANDOFF_DIR=/eqes-otp-handoff");
  }
  if (process.env.EPILOGIK_E2E_HOMELAB === "1") {
    const homelabHost = process.env.EPILOGIK_HOMELAB_HOST?.trim() || "192.168.10.13";
    mounts.push("--add-host", `app.home.arpa:${homelabHost}`);
    mounts.push("--add-host", `home.arpa:${homelabHost}`);
  }
  mounts.push("-e", "RestoreIgnoreFailedSources=false");
  // Always mark the Linux container and publish the host gateway so consumer
  // Playwright/BFF can reach Local PC backends (Identity :5205, etc.).
  mounts.push("-e", "EQES_CONTAINER=1");
  mounts.push("--add-host", "host.docker.internal:host-gateway");
  // Optional Testcontainers: only when explicitly requested.
  if (passthrough[0] === "test" && process.env.EQES_DOCKER_SOCK === "1") {
    const declared = config.environment?.requires ?? [];
    if (!declared.some(r => ["docker-api", "docker"].includes((typeof r === "string" ? r : r.tool).toLowerCase()))) {
      throw Error("Socket opt-in also requires a project declaration: environment.requires: [docker-api]");
    }
    mounts.push("-v", "/var/run/docker.sock:/var/run/docker.sock");
    mounts.push("-e", "DOCKER_HOST=unix:///var/run/docker.sock");
    // Containers started from DinD-style access need the host gateway for port publishing.
    mounts.push("-e", "TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal");
    console.error(
      "EQES host launcher: EQES_DOCKER_SOCK=1 — mounting Docker socket (use only for isolated Testcontainers)."
    );
  }
  // Docker Desktop bind mounts from Windows/macOS are typically root-owned inside the
  // container; non-root eqes cannot update bin/obj timestamps (MSB3374). Run as root on
  // those hosts only. Native Linux keeps the image USER.
  const userArgs = process.platform === "linux" ? [] : ["--user", "0:0"];
  const args = [
    "run",
    "--rm",
    "--init",
    ...userArgs,
    ...mounts,
    image,
    "node", "/eqes/docker/run.mjs", ...passthrough
  ];
  const child = spawn("docker", args, { stdio: "inherit" });
  child.on("exit", (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    process.exit(code ?? 1);
  });
}

const args = parseArgs(process.argv.slice(2));
if (args.help || args.passthrough.length === 0) {
  console.log(`EQES host launcher (Linux execution)

Usage:
  node scripts/host-qe.mjs [--project <path>] [--image <name>] <runner-args...>

Examples:
  node scripts/host-qe.mjs --project ../products/lifeos/life-os-core test --scope quick
  node scripts/host-qe.mjs --project . doctor --config epilogik-quality.yml

On Linux hosts this uses the native runner.
On Windows/macOS this builds/runs the official Linux container image.`);
  process.exit(args.help ? 0 : 2);
}

const runner = await resolveRunner();
if (!runner) {
  console.error("EQES runner dist not found. Build: cd runner && npm run build");
  process.exit(2);
}

if (process.platform === "linux" && process.env.EQES_CONTAINER !== "1") {
  runLinuxNative(runner, args.project, args.passthrough);
} else {
  const dockerOk = spawnSync("docker", ["version"], { stdio: "ignore" }).status === 0;
  if (!dockerOk) {
    console.error("EQES host launcher requires Docker Desktop/Engine on Windows/macOS hosts.");
    process.exit(2);
  }
  try {
    await runLinuxContainer(args.image || process.env.EQES_LINUX_IMAGE, args.project, args.passthrough);
  } catch (e) {
    console.error(`EQES host launcher: ${e.message}`);
    process.exitCode = 2;
  }
}

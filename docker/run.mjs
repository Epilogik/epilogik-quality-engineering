// Container bootstrap only. Gate decisions, schema validation and report writing
// are always made by the mounted, versioned central runner.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";

function run(bin, args, timeout, cwd = process.cwd()) {
  const child = spawnSync(bin, args, { cwd, stdio: "inherit", timeout });
  if (child.error) console.error(child.error.message);
  return child.status ?? 2;
}

const argv = process.argv.slice(2);
const runner = "/eqes/runner/dist/index.js";
if (process.env.EQES_NUGET_CA) {
  const bundle = join(mkdtempSync(join(tmpdir(), "eqes-trust-")), "ca-certificates.crt");
  writeFileSync(bundle, readFileSync("/etc/ssl/certs/ca-certificates.crt", "utf8") + "\n" +
    readFileSync(process.env.EQES_NUGET_CA, "utf8") + "\n");
  process.env.SSL_CERT_FILE = bundle;
}
if (argv[0] === "test") {
  // Restore can be interrupted before the CLI starts. An earlier PASS is historical,
  // never the current gate of an in-progress dependency installation.
  if (process.env.EQES_REFERENCE_DEST || process.env.EQES_NPM_CI === "1" || process.env.EQES_PYTHON_RESTORE) {
    const {loadConfig}=await import("/eqes/runner/dist/config.js");
    const at=argv.indexOf("--config");
    const path=resolve(at<0?"epilogik-quality.yml":argv[at+1]);
    const config=await loadConfig(path);
    const dir=resolve(path,"..",config.reporting?.directory || "qe-results");
    if(existsSync(dir)) {
      const entries=["gate.env","current.json"].filter(n=>existsSync(join(dir,n)));
      if(entries.length) {
        const archive=mkdtempSync(join(dir,"prior-bootstrap-"));
        for(const entry of entries) renameSync(join(dir,entry),join(archive,entry));
      }
    }
  }
  let failed = false;
  if (process.env.EQES_REFERENCE_DEST) {
    const tar = join(mkdtempSync(join(tmpdir(), "eqes-reference-")), "source.tar");
    const excludes = [".git", ".eqes", "bin", "obj", "qe-results", "node_modules", ".vs"].map(d => `--exclude=${d}`);
    failed = run("tar", [...excludes, "-cf", tar, "."], 120_000, "/eqes-reference-src") !== 0 ||
      run("tar", ["--no-same-owner", "-xf", tar], 120_000, process.env.EQES_REFERENCE_DEST) !== 0;
  }
  if (process.env.EQES_NPM_CI === "1" && (existsSync("package-lock.json") || existsSync("npm-shrinkwrap.json"))) {
    failed ||= run("npm", ["ci"], 15 * 60_000) !== 0;
  }
  if (process.env.EQES_PYTHON_RESTORE) {
    const root = realpathSync(".");
    try {
      const script = realpathSync(resolve(root, process.env.EQES_PYTHON_RESTORE));
      if (relative(root, script).startsWith("..")) throw Error("Python restore script must be project-local");
      const venv = mkdtempSync(join(tmpdir(), "eqes-venv-"));
      failed ||= run("python", ["-m", "venv", venv], 120_000) !== 0;
      process.env.VIRTUAL_ENV = venv;
      process.env.PATH = `${venv}/bin:${process.env.PATH}`;
      failed ||= run(join(venv, "bin/python"), [script], 20 * 60_000) !== 0;
    } catch (e) {
      console.error(`Python dependency setup unavailable: ${e.message}`);
      failed = true;
    }
  }
  if (failed) process.env.EQES_RESTORE_FAILED = "1";
}
// No shell, no interpolation, no deletion of earlier artifacts.
process.exitCode = run(process.execPath, [runner, ...argv], undefined);

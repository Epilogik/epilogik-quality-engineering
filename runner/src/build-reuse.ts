import { createHash } from "node:crypto";

/**
 * Safe build reuse: only allow --no-build / cached artifacts when fingerprints match.
 * Incompatible fingerprints must force a rebuild (caller responsibility).
 */

export type BuildFingerprint = {
  sourceHash: string;
  configHash: string;
  sdk: string;
  targetFramework: string;
  lockfileHash: string;
};

export function hashPayload(parts: Record<string, string>): string {
  const h = createHash("sha256");
  for (const key of Object.keys(parts).sort()) {
    h.update(key);
    h.update("\0");
    h.update(parts[key] ?? "");
    h.update("\0");
  }
  return h.digest("hex");
}

export function fingerprintsCompatible(expected: BuildFingerprint, actual: BuildFingerprint): boolean {
  return (
    expected.sourceHash === actual.sourceHash &&
    expected.configHash === actual.configHash &&
    expected.sdk === actual.sdk &&
    expected.targetFramework === actual.targetFramework &&
    expected.lockfileHash === actual.lockfileHash
  );
}

export function assertCompatibleBuildReuse(expected: BuildFingerprint, actual: BuildFingerprint): void {
  if (!fingerprintsCompatible(expected, actual)) {
    throw new Error(
      "Build reuse rejected: artifact fingerprint incompatible with current sources/config/SDK/TFM/lockfile"
    );
  }
}

import { readdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { getArch, getDistUrl, getPkgxDir, getPlatform } from "./config.ts";
import {
  compareVersionOrder,
  isStableVersion,
  isValidVersion,
  maxVersion,
} from "./versions.ts";

export interface InstalledPackage {
  project: string;
  version: string;
}

export interface InstalledProject {
  project: string;
  /** Every installed version of the project, sorted from oldest to newest. */
  versions: string[];
}

/**
 * Find every installed project in the pkgx prefix along with all of its
 * installed versions. Results are sorted by project name.
 */
export async function listInstalledProjects(): Promise<InstalledProject[]> {
  const prefix = getPkgxDir();
  const projects: InstalledProject[] = [];

  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      if (isNotFound(error)) return;
      throw error;
    }

    const versions: string[] = [];

    for (const entry of entries) {
      // readdir's isDirectory() is false for symlinks, so version aliases
      // such as `v*`, `v1`, and `v1.4` are ignored.
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith(".")) continue;

      const path = join(dir, entry.name);

      if (entry.name.startsWith("v")) {
        const version = entry.name.slice(1);
        if (isValidVersion(version)) {
          versions.push(version);
          continue;
        }
      }

      await walk(path);
    }

    // The prefix root is not itself a project. Version-shaped directories
    // directly under it (an anomalous layout or a misconfigured PKGX_DIR)
    // would otherwise emit a phantom "" project whose versions `prune`
    // deletes from the prefix root.
    if (dir !== prefix && versions.length > 0) {
      versions.sort(compareVersionOrder);
      const project = relative(prefix, dir).split(sep).join("/");
      projects.push({ project, versions });
    }
  }

  await walk(prefix);
  projects.sort((a, b) => a.project.localeCompare(b.project));
  return projects;
}

/**
 * Find every installed project in the pkgx prefix along with its newest
 * installed version. Results are sorted by project name.
 */
export async function listInstalledPackages(): Promise<InstalledPackage[]> {
  const projects = await listInstalledProjects();
  return projects.map(({ project, versions }) => ({
    project,
    version: versions[versions.length - 1],
  }));
}

/**
 * Abort a stalled inventory fetch after this long. Without a timeout, a
 * wedged connection hangs `outdated`/`upgrade` forever, which silently
 * wedges CI jobs.
 */
const FETCH_TIMEOUT_MS = 30_000;

/**
 * Fetch the newest available version of a project from the pkgx dist server.
 * `timeoutMs` overrides the default abort timeout (exposed for tests).
 */
export async function fetchLatestVersion(
  project: string,
  timeoutMs = FETCH_TIMEOUT_MS,
): Promise<string | undefined> {
  const distUrl = getDistUrl();
  const platform = getPlatform();
  const arch = getArch();
  const encodedProject = project.split("/").map(encodeURIComponent).join("/");
  const url = `${distUrl}/${encodedProject}/${platform}/${arch}/versions.txt`;

  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) {
      throw new Error(`failed to fetch inventory for ${project}: HTTP ${response.status}`);
    }

    const text = await response.text();
    const versions = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    return maxVersion(versions.filter((version) => isValidVersion(version) && isStableVersion(version)));
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new Error(`failed to fetch inventory for ${project}: timed out after ${timeoutMs}ms`);
    }
    // The HTTP error thrown above already carries the project name.
    if (
      error instanceof Error &&
      error.message.startsWith(`failed to fetch inventory for ${project}:`)
    ) {
      throw error;
    }
    throw new Error(`failed to fetch inventory for ${project}: ${errorDetail(error)}`, {
      cause: error,
    });
  }
}

/**
 * Describe a fetch failure, surfacing the underlying reason when the runtime
 * nests it on `cause` (undici reports a bare "fetch failed" with the real
 * error, e.g. ECONNREFUSED, underneath). Bun's messages are already
 * descriptive and carry no cause, so they pass through unchanged.
 */
function errorDetail(error: unknown): string {
  if (!(error instanceof Error)) return String(error);

  const causeMessage =
    error.cause instanceof Error
      ? error.cause.message
      : typeof error.cause === "string"
        ? error.cause
        : "";
  if (!causeMessage) return error.message;
  if (!error.message) return causeMessage;
  return error.message.includes(causeMessage) ? error.message : `${error.message}: ${causeMessage}`;
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "ENOENT"
  );
}

/**
 * Detect an abort caused by `AbortSignal.timeout(...)`. Bun rejects with a
 * DOMException named "TimeoutError"; Node's fetch rejects with one named
 * "AbortError". Both mean the timeout fired, and either way the fetch was
 * aborted by us, not by the network.
 */
function isTimeoutError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    ((error as { name?: string }).name === "TimeoutError" ||
      (error as { name?: string }).name === "AbortError")
  );
}

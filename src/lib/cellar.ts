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
 * Fetch the newest available version of a project from the pkgx dist server.
 */
export async function fetchLatestVersion(project: string): Promise<string | undefined> {
  const distUrl = getDistUrl();
  const platform = getPlatform();
  const arch = getArch();
  const encodedProject = project.split("/").map(encodeURIComponent).join("/");
  const url = `${distUrl}/${encodedProject}/${platform}/${arch}/versions.txt`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`failed to fetch inventory for ${project}: HTTP ${response.status}`);
  }

  const text = await response.text();
  const versions = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return maxVersion(versions.filter((version) => isValidVersion(version) && isStableVersion(version)));
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "ENOENT"
  );
}

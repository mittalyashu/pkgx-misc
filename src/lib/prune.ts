import { readdir, readlink, rm, symlink, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { listInstalledProjects } from "./cellar.ts";
import { getPkgxDir } from "./config.ts";
import {
  compareVersionOrder,
  isStableVersion,
  isValidVersion,
  parseVersion,
} from "./versions.ts";

export interface PrunableProject {
  project: string;
  /** Installed versions to keep, sorted from oldest to newest. */
  keep: string[];
  /** Installed versions to remove, sorted from oldest to newest. */
  prune: string[];
}

export interface PruneResult {
  removed: string[];
  errors: string[];
}

const ALIAS_PATTERN = /^v(?:\*|\d+(?:\.\d+)?)$/;

export interface FindPrunableOptions {
  allowPrerelease?: boolean;
}

/**
 * Find installed projects that have prunable older versions. Results are
 * sorted by project name.
 */
export async function findPrunableProjects(
  options: FindPrunableOptions = {},
): Promise<PrunableProject[]> {
  const installed = await listInstalledProjects();
  const prunable: PrunableProject[] = [];

  for (const pkg of installed) {
    const newest = pkg.versions[pkg.versions.length - 1];
    const newestStable = pkg.versions.findLast(isStableVersion);

    const keepDual =
      !options.allowPrerelease && !isStableVersion(newest) && newestStable !== undefined;

    const keep = keepDual ? [newestStable, newest] : [newest];
    const prune = keepDual
      ? pkg.versions.filter((version) => version !== newestStable && version !== newest)
      : pkg.versions.slice(0, -1);

    if (prune.length > 0) {
      prunable.push({ project: pkg.project, keep, prune });
    }
  }

  return prunable;
}

/**
 * Delete the older installed versions of a project and rebuild its version
 * aliases. Removals that fail are reported in `errors` while the remaining
 * versions are still processed.
 */
export async function pruneProject(target: PrunableProject): Promise<PruneResult> {
  const projectDir = join(getPkgxDir(), ...target.project.split("/"));
  const removed: string[] = [];
  const errors: string[] = [];

  for (const version of target.prune) {
    try {
      await rm(join(projectDir, `v${version}`), { recursive: true, force: true });
      removed.push(version);
    } catch (error) {
      errors.push(`failed to prune ${target.project} ${version}: ${errorMessage(error)}`);
    }
  }

  if (removed.length > 0) {
    try {
      await repairAliases(projectDir);
    } catch (error) {
      errors.push(`failed to repair version aliases for ${target.project}: ${errorMessage(error)}`);
    }
  }

  return { removed, errors };
}

/**
 * Recreate the `v*`, `v<major>`, and `v<major>.<minor>` symlinks for the
 * versions that remain in a project shelf.
 */
async function repairAliases(projectDir: string): Promise<void> {
  const entries = await readdir(projectDir, { withFileTypes: true });

  const versions: string[] = [];
  const aliases: string[] = [];

  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!entry.name.startsWith("v")) continue;
      const version = entry.name.slice(1);
      if (isValidVersion(version)) versions.push(version);
    } else if (entry.isSymbolicLink() && ALIAS_PATTERN.test(entry.name)) {
      aliases.push(entry.name);
    }
  }

  versions.sort(compareVersionOrder);

  const desired = new Map<string, string>();
  for (const version of versions) {
    const parsed = parseVersion(version);
    if (!parsed) continue;

    desired.set("v*", version);
    desired.set(`v${parsed.major}`, version);
    desired.set(`v${parsed.major}.${parsed.minor}`, version);
  }

  const upToDate = new Set<string>();

  for (const alias of aliases) {
    const path = join(projectDir, alias);
    const target = desired.get(alias);

    if (target !== undefined) {
      const current = await readlink(path).catch(() => undefined);
      if (
        current !== undefined &&
        resolve(projectDir, current) === join(projectDir, `v${target}`)
      ) {
        upToDate.add(alias);
        continue;
      }
    }

    await unlink(path);
  }

  for (const [alias, version] of desired) {
    if (upToDate.has(alias)) continue;
    await symlink(`v${version}`, join(projectDir, alias));
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

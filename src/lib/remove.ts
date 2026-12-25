import { rmdir, rm } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { getPkgxDir } from "./config.ts";

export interface RemoveResult {
  errors: string[];
}

/**
 * A project identifier is a `/`-separated relative path with no empty
 * segments, `.`/`..` segments, backslashes, or leading slash. Rejecting these
 * keeps `remove` confined to the configured cellar.
 */
export function isValidProjectName(project: string): boolean {
  if (project.length === 0 || isAbsolute(project) || project.includes("\\")) {
    return false;
  }

  return project
    .split("/")
    .every((segment) => segment.length > 0 && segment !== "." && segment !== "..");
}

/**
 * Remove a project shelf from the cellar, including every installed version
 * and version alias, then remove any ancestor directories that became empty.
 * Empty ancestors are only removed up to (never including) the cellar root.
 */
export async function removeProject(project: string): Promise<RemoveResult> {
  const errors: string[] = [];
  const prefix = resolve(getPkgxDir());

  if (!isValidProjectName(project)) {
    return { errors: [`invalid project name: ${project}`] };
  }

  const projectDir = resolve(prefix, ...project.split("/"));
  if (!isInside(prefix, projectDir)) {
    return { errors: [`refusing to remove path outside the cellar: ${project}`] };
  }

  try {
    await rm(projectDir, { recursive: true, force: true });
  } catch (error) {
    return { errors: [`failed to remove ${project}: ${errorMessage(error)}`] };
  }

  let current = dirname(projectDir);
  while (current !== prefix && isInside(prefix, current)) {
    try {
      await rmdir(current);
    } catch (error) {
      if (isDirectoryNotEmpty(error)) break;
      errors.push(`failed to clean up empty directory for ${project}: ${errorMessage(error)}`);
      break;
    }

    current = dirname(current);
  }

  return { errors };
}

function isInside(prefix: string, path: string): boolean {
  const rel = relative(prefix, path);
  return rel !== "" && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

function isDirectoryNotEmpty(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return false;
  }

  const code = (error as { code?: string }).code;
  return code === "ENOTEMPTY" || code === "EEXIST" || code === "ENOENT";
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

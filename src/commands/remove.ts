import { listInstalledProjects, type InstalledProject } from "../lib/cellar.ts";
import { removeProject } from "../lib/remove.ts";
import { multiSelect } from "../lib/select.ts";

export interface RemoveOptions {
  projects: string[];
  interactive: boolean;
  dryRun: boolean;
}

export async function runRemove(options: RemoveOptions): Promise<number> {
  const installed = await listInstalledProjects();

  let targets: InstalledProject[];

  if (options.interactive) {
    if (installed.length === 0) {
      console.log("No packages to remove.");
      return 0;
    }

    let selected: InstalledProject[] | undefined;
    try {
      selected = await multiSelect(
        installed.map((pkg) => ({
          label: `${pkg.project}  ${pkg.versions.join(", ")}`,
          value: pkg,
        })),
        { message: "Select projects to remove:" },
      );
    } catch (error) {
      console.error(`error: ${error instanceof Error ? error.message : String(error)}`);
      return 1;
    }

    if (selected === undefined) {
      console.log("Aborted.");
      return 0;
    }

    if (selected.length === 0) {
      console.log("No packages selected.");
      return 0;
    }

    targets = selected;
  } else {
    const byProject = new Map(installed.map((pkg) => [pkg.project, pkg]));
    const seen = new Set<string>();
    targets = [];

    for (const project of options.projects) {
      if (seen.has(project)) continue;
      seen.add(project);

      const found = byProject.get(project);
      if (found === undefined) {
        console.log(`${project} is not installed.`);
        continue;
      }
      targets.push(found);
    }

    if (targets.length === 0) {
      return 0;
    }
  }

  let failed = false;

  for (const pkg of targets) {
    const versions = pkg.versions.join(", ");

    if (options.dryRun) {
      console.log(`would remove ${pkg.project} ${versions}`);
      continue;
    }

    console.log(`removing ${pkg.project} ${versions}`);

    const result = await removeProject(pkg.project);
    for (const error of result.errors) {
      console.error(`error: ${error}`);
    }

    if (result.errors.length > 0) {
      failed = true;
    } else {
      console.log(`removed ${pkg.project}`);
    }
  }

  return failed ? 1 : 0;
}

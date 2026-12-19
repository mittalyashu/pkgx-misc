import { findPrunableProjects, pruneProject, type PrunableProject } from "../lib/prune.ts";
import { multiSelect } from "../lib/select.ts";

export interface PruneOptions {
  interactive: boolean;
  dryRun: boolean;
  allowPrerelease: boolean;
}

export async function runPrune(options: PruneOptions): Promise<number> {
  const prunable = await findPrunableProjects({ allowPrerelease: options.allowPrerelease });

  if (prunable.length === 0) {
    console.log("No packages to prune.");
    return 0;
  }

  let targets = prunable;

  if (options.interactive) {
    let selected: PrunableProject[] | undefined;
    try {
      selected = await multiSelect(
        prunable.map((pkg) => ({
          label: `${pkg.project}  prune ${pkg.prune.join(", ")} (keep ${pkg.keep.join(", ")})`,
          value: pkg,
        })),
        { message: "Select packages to prune:" },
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
  }

  let failed = false;

  for (const pkg of targets) {
    const versions = pkg.prune.join(", ");
    const kept = pkg.keep.join(", ");

    if (options.dryRun) {
      console.log(`would prune ${pkg.project} ${versions} (keeping ${kept})`);
      continue;
    }

    console.log(`pruning ${pkg.project} ${versions} (keeping ${kept})`);

    const result = await pruneProject(pkg);
    for (const error of result.errors) {
      console.error(`error: ${error}`);
    }

    if (result.errors.length > 0) {
      failed = true;
    } else {
      console.log(`pruned ${pkg.project} (kept ${kept})`);
    }
  }

  return failed ? 1 : 0;
}

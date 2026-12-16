import { getPkgxDir } from "../lib/config.ts";
import { findOutdatedPackages, type OutdatedPackage } from "../lib/outdated.ts";
import { multiSelect } from "../lib/select.ts";

export interface UpgradeOptions {
  interactive: boolean;
}

export async function runUpgrade(options: UpgradeOptions): Promise<number> {
  const { packages, errors } = await findOutdatedPackages();

  for (const error of errors) {
    console.error(`warning: ${error}`);
  }

  if (packages.length === 0) {
    console.log("All installed packages are up to date.");
    return errors.length > 0 ? 1 : 0;
  }

  let targets = packages;

  if (options.interactive) {
    let selected: OutdatedPackage[] | undefined;
    try {
      selected = await multiSelect(
        packages.map((pkg) => ({
          label: `${pkg.project}  ${pkg.current} -> ${pkg.latest}`,
          value: pkg,
        })),
        { message: "Select packages to upgrade:" },
      );
    } catch (error) {
      console.error(`error: ${error instanceof Error ? error.message : String(error)}`);
      return 1;
    }

    if (selected === undefined) {
      console.log("Aborted.");
      return errors.length > 0 ? 1 : 0;
    }

    if (selected.length === 0) {
      console.log("No packages selected.");
      return errors.length > 0 ? 1 : 0;
    }

    targets = selected;
  }

  const pkgx = Bun.which("pkgx");
  if (!pkgx) {
    console.error("error: pkgx executable not found in PATH");
    return 1;
  }

  let failed = 0;
  for (const pkg of targets) {
    console.log(`upgrading ${pkg.project} ${pkg.current} -> ${pkg.latest}`);
    if (await upgradePackage(pkgx, pkg)) {
      console.log(`upgraded ${pkg.project} to ${pkg.latest}`);
    } else {
      failed++;
    }
  }

  return failed > 0 || errors.length > 0 ? 1 : 0;
}

async function upgradePackage(pkgx: string, pkg: OutdatedPackage): Promise<boolean> {
  try {
    const child = Bun.spawn([pkgx, `+${pkg.project}@${pkg.latest}`, "--", "true"], {
      stdin: "ignore",
      stdout: "inherit",
      stderr: "inherit",
      env: { ...process.env, PKGX_DIR: getPkgxDir() },
    });

    const code = await child.exited;
    if (code !== 0) {
      console.error(
        `error: failed to upgrade ${pkg.project} to ${pkg.latest} (exit code ${code})`,
      );
      return false;
    }
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`error: failed to upgrade ${pkg.project} to ${pkg.latest}: ${message}`);
    return false;
  }
}

import { fetchLatestVersion, listInstalledPackages } from "./cellar.ts";
import { compareVersions } from "./versions.ts";

export interface OutdatedPackage {
  project: string;
  current: string;
  latest: string;
}

export interface OutdatedResult {
  packages: OutdatedPackage[];
  errors: string[];
}

const CONCURRENCY = 10;

export async function findOutdatedPackages(): Promise<OutdatedResult> {
  const installed = await listInstalledPackages();
  const errors: string[] = [];

  const results = await mapLimit(installed, CONCURRENCY, async (pkg) => {
    try {
      const latest = await fetchLatestVersion(pkg.project);
      if (!latest) return undefined;
      if (compareVersions(latest, pkg.version) <= 0) return undefined;

      return {
        project: pkg.project,
        current: pkg.version,
        latest,
      } satisfies OutdatedPackage;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // Fetch failures already name the project (see fetchLatestVersion);
      // attribute anything else so concurrent warnings stay attributable.
      errors.push(
        message.startsWith(`failed to fetch inventory for ${pkg.project}:`)
          ? message
          : `${pkg.project}: ${message}`,
      );
      return undefined;
    }
  });

  const packages = results
    .filter((pkg): pkg is OutdatedPackage => pkg !== undefined)
    .sort((a, b) => a.project.localeCompare(b.project));

  errors.sort();
  return { packages, errors };
}

async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

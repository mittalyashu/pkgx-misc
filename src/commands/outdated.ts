import { fetchLatestVersion, listInstalledPackages } from "../lib/cellar.ts";
import { compareVersions } from "../lib/versions.ts";

interface OutdatedPackage {
  project: string;
  current: string;
  latest: string;
}

const CONCURRENCY = 10;

export async function runOutdated(): Promise<number> {
  const installed = await listInstalledPackages();
  let hadErrors = false;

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
      hadErrors = true;
      const message = error instanceof Error ? error.message : String(error);
      console.error(`warning: ${message}`);
      return undefined;
    }
  });

  const outdated = results
    .filter((pkg): pkg is OutdatedPackage => pkg !== undefined)
    .sort((a, b) => a.project.localeCompare(b.project));

  if (outdated.length > 0) {
    printTable(outdated);
  }

  return hadErrors ? 1 : 0;
}

function printTable(packages: OutdatedPackage[]): void {
  const headers = ["PROJECT", "CURRENT", "LATEST"] as const;
  const rows = packages.map((pkg) => [pkg.project, pkg.current, pkg.latest]);
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...rows.map((row) => row[index].length)),
  );

  const formatRow = (row: readonly string[]) =>
    row.map((value, index) => value.padEnd(widths[index])).join("  ").trimEnd();

  console.log(formatRow(headers));
  for (const row of rows) {
    console.log(formatRow(row));
  }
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

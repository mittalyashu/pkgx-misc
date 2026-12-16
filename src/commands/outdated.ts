import { findOutdatedPackages, type OutdatedPackage } from "../lib/outdated.ts";

export async function runOutdated(): Promise<number> {
  const { packages, errors } = await findOutdatedPackages();

  for (const error of errors) {
    console.error(`warning: ${error}`);
  }

  if (packages.length > 0) {
    printTable(packages);
  }

  return errors.length > 0 ? 1 : 0;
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

import { listInstalledProjects } from "../lib/cellar.ts";

export async function runLs(): Promise<number> {
  const projects = await listInstalledProjects();
  const rows = projects.flatMap((project) =>
    project.versions.map((version) => [project.project, version] as const),
  );

  if (rows.length > 0) {
    printTable(rows);
  }

  return 0;
}

function printTable(rows: readonly (readonly [string, string])[]): void {
  const headers = ["PROJECT", "VERSION"] as const;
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

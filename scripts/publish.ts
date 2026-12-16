import { existsSync } from "node:fs";
import { join } from "node:path";
import pkg from "../package.json";
import { TARGETS } from "./build.ts";

const ROOT = join(import.meta.dir, "..");
const OUTPUT_ROOT = join(ROOT, "dist", "npm");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const publishArgs = args.filter((arg) => arg !== "--dry-run");

async function run(command: string[], cwd = ROOT): Promise<void> {
  const proc = Bun.spawn(command, {
    cwd,
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  });
  const code = await proc.exited;
  if (code !== 0) {
    throw new Error(`command failed with exit code ${code}: ${command.join(" ")}`);
  }
}

async function publish(directory: string): Promise<void> {
  await run(
    [
      process.execPath,
      "publish",
      "--access",
      "public",
      ...(dryRun ? ["--dry-run"] : []),
      ...publishArgs,
    ],
    directory,
  );
}

async function main(): Promise<void> {
  await run([process.execPath, join(ROOT, "scripts", "build.ts")]);

  for (const target of TARGETS) {
    const packageDir = join(OUTPUT_ROOT, target.packageName);
    if (!existsSync(join(packageDir, "package.json"))) {
      throw new Error(`missing built package for ${target.packageName}`);
    }
    await publish(packageDir);
  }

  await publish(ROOT);
  console.log(`published pkgx-misc@${pkg.version}`);
}

await main();

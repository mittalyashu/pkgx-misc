import { chmod, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import pkg from "../package.json";

export interface BuildTarget {
  id: string;
  bunTarget: string;
  os: "darwin" | "linux" | "win32";
  cpu: "arm64" | "x64";
  executable: string;
  packageName: string;
}

export const TARGETS: BuildTarget[] = [
  {
    id: "darwin-arm64",
    bunTarget: "bun-darwin-arm64",
    os: "darwin",
    cpu: "arm64",
    executable: "pkgx-misc",
    packageName: "pkgx-misc-darwin-arm64",
  },
  {
    id: "darwin-x64",
    bunTarget: "bun-darwin-x64",
    os: "darwin",
    cpu: "x64",
    executable: "pkgx-misc",
    packageName: "pkgx-misc-darwin-x64",
  },
  {
    id: "linux-arm64",
    bunTarget: "bun-linux-arm64",
    os: "linux",
    cpu: "arm64",
    executable: "pkgx-misc",
    packageName: "pkgx-misc-linux-arm64",
  },
  {
    id: "linux-x64",
    bunTarget: "bun-linux-x64",
    os: "linux",
    cpu: "x64",
    executable: "pkgx-misc",
    packageName: "pkgx-misc-linux-x64",
  },
  {
    id: "windows-x64",
    bunTarget: "bun-windows-x64",
    os: "win32",
    cpu: "x64",
    executable: "pkgx-misc.exe",
    packageName: "pkgx-misc-windows-x64",
  },
];

const ROOT = join(import.meta.dir, "..");
const OUTPUT_ROOT = join(ROOT, "dist", "npm");

function parseArgs(args: string[]): { targets: BuildTarget[] } {
  if (args.length === 0) {
    return { targets: TARGETS };
  }

  if (args.length === 1 && args[0] === "--current") {
    const current = TARGETS.find(
      (target) => target.os === process.platform && target.cpu === process.arch,
    );
    if (!current) {
      throw new Error(`no build target for ${process.platform}-${process.arch}`);
    }
    return { targets: [current] };
  }

  if (args[0] === "--target" && args[1]) {
    const requested = args[1];
    const target = TARGETS.find((item) => item.id === requested);
    if (!target) {
      throw new Error(`unknown target: ${requested}`);
    }
    return { targets: [target] };
  }

  throw new Error("usage: bun scripts/build.ts [--current | --target <platform>-<arch>]");
}

async function buildTarget(target: BuildTarget): Promise<void> {
  const packageDir = join(OUTPUT_ROOT, target.packageName);
  const binaryDir = join(packageDir, "bin");
  const binaryPath = join(binaryDir, target.executable);

  await mkdir(binaryDir, { recursive: true });

  const proc = Bun.spawn(
    [
      process.execPath,
      "build",
      join(ROOT, "src", "index.ts"),
      "--compile",
      "--target",
      target.bunTarget,
      "--outfile",
      binaryPath,
    ],
    {
      cwd: ROOT,
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit",
    },
  );

  const code = await proc.exited;
  if (code !== 0) {
    throw new Error(`bun build failed for ${target.id} with exit code ${code}`);
  }

  if (target.os !== "win32") {
    await chmod(binaryPath, 0o755);
  }

  const platformPackageJson = {
    name: target.packageName,
    version: pkg.version,
    description: `Prebuilt pkgx-misc binary for ${target.os}-${target.cpu}`,
    license: pkg.license,
    author: pkg.author,
    homepage: pkg.homepage,
    bugs: pkg.bugs,
    repository: pkg.repository,
    os: [target.os],
    cpu: [target.cpu],
    files: ["bin"],
  };

  await writeFile(
    join(packageDir, "package.json"),
    `${JSON.stringify(platformPackageJson, null, 2)}\n`,
  );
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const { targets } = parseArgs(args);
  const expected = TARGETS.map((target) => target.packageName);
  const optionalDependencies: Record<string, string> = pkg.optionalDependencies ?? {};

  for (const packageName of expected) {
    const version = optionalDependencies[packageName];
    if (version !== pkg.version) {
      throw new Error(`optionalDependencies.${packageName} must be ${pkg.version}, got ${version}`);
    }
  }

  if (args.length === 0) {
    await rm(OUTPUT_ROOT, { recursive: true, force: true });
  } else {
    for (const target of targets) {
      await rm(join(OUTPUT_ROOT, target.packageName), { recursive: true, force: true });
    }
  }

  for (const target of targets) {
    console.log(`building ${target.packageName} (${target.bunTarget})`);
    await buildTarget(target);
  }
}

if (import.meta.main) {
  await main();
}

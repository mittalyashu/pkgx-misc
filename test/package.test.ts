import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import pkg from "../package.json";
import { TARGETS } from "../scripts/build.ts";

const ROOT = join(import.meta.dir, "..");

describe("npm package", () => {
  test("bin launcher exists and has a node shebang", async () => {
    const launcher = join(ROOT, pkg.bin["pkgx-misc"]);
    expect(existsSync(launcher)).toBe(true);

    const contents = await Bun.file(launcher).text();
    expect(contents.startsWith("#!/usr/bin/env node\n")).toBe(true);
  });

  test("has a platform package at the current version for every build target", () => {
    const optionalDependencies: Record<string, string> = pkg.optionalDependencies;
    for (const target of TARGETS) {
      expect(optionalDependencies[target.packageName]).toBe(pkg.version);
    }
  });
});

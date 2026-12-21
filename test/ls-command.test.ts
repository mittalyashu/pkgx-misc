import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { addAlias, makeTempDir, removeDir, runCli, seedCellar } from "./helpers.ts";

let root: string;
let cellar: string;

function env(): Record<string, string> {
  return { PKGX_DIR: cellar };
}

beforeEach(async () => {
  root = await makeTempDir("pkgx-misc-ls-cli-");
  cellar = join(root, "cellar");
});

afterEach(async () => {
  await removeDir(root);
});

describe("pkgx-misc ls", () => {
  test("prints every installed version sorted by project and version", async () => {
    await seedCellar(cellar, {
      "foo.com": ["1.10.0", "1.9.0", "1.0.0"],
      "zeta.dev": ["0.1.0"],
      "bar.org/tool": ["2.0.1", "2.0.0"],
    });

    const { stdout, stderr, code } = await runCli(["ls"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trimEnd().split("\n")).toEqual([
      "PROJECT       VERSION",
      "bar.org/tool  2.0.0",
      "bar.org/tool  2.0.1",
      "foo.com       1.0.0",
      "foo.com       1.9.0",
      "foo.com       1.10.0",
      "zeta.dev      0.1.0",
    ]);
  });

  test("prints nothing when no packages are installed", async () => {
    const { stdout, stderr, code } = await runCli(["ls"], env());

    expect(code).toBe(0);
    expect(stdout).toBe("");
    expect(stderr).toBe("");
  });

  test("lists prerelease versions", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0", "2.0.0-rc.1"] });

    const { stdout, stderr, code } = await runCli(["ls"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trimEnd().split("\n")).toEqual([
      "PROJECT  VERSION",
      "foo.com  1.0.0",
      "foo.com  2.0.0-rc.1",
    ]);
  });

  test("ignores version alias symlinks", async () => {
    await seedCellar(cellar, { "foo.com": ["1.4.0", "1.3.0"] });
    await addAlias(cellar, "foo.com", "v1", "v1.4.0");
    await addAlias(cellar, "foo.com", "v1.3", "v1.3.0");
    await addAlias(cellar, "foo.com", "v*", "v1.4.0");

    const { stdout, stderr, code } = await runCli(["ls"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trimEnd().split("\n")).toEqual([
      "PROJECT  VERSION",
      "foo.com  1.3.0",
      "foo.com  1.4.0",
    ]);
  });

  test("ignores hidden directories and version directories at the cellar root", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"], ".hidden/bad": ["9.9.9"] });
    await mkdir(join(cellar, "v9.9.9"), { recursive: true });

    const { stdout, stderr, code } = await runCli(["ls"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trimEnd().split("\n")).toEqual(["PROJECT  VERSION", "foo.com  1.0.0"]);
  });
});

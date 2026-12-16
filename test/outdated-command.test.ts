import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import {
  inventoryPath,
  makeTempDir,
  removeDir,
  runCli,
  seedCellar,
  startDistServer,
  type DistServer,
} from "./helpers.ts";

let root: string;
let cellar: string;
let server: DistServer | undefined;

function env(): Record<string, string> {
  return {
    PKGX_DIR: cellar,
    PKGX_DIST_URL: server!.url,
  };
}

beforeEach(async () => {
  root = await makeTempDir("pkgx-misc-outdated-cli-");
  cellar = join(root, "cellar");
});

afterEach(async () => {
  server?.stop();
  server = undefined;
  await removeDir(root);
});

describe("pkgx-misc outdated", () => {
  test("prints a table of outdated packages", async () => {
    await seedCellar(cellar, {
      "foo.com": ["1.0.0"],
      "bar.org": ["2.0.0"],
      "current.dev": ["3.0.0"],
    });
    server = startDistServer({
      [inventoryPath("foo.com")]: "1.1.0\n2.0.0-rc.1\n",
      [inventoryPath("bar.org")]: "2.5.0\n",
      [inventoryPath("current.dev")]: "3.0.0\n",
    });

    const { stdout, stderr, code } = await runCli(["outdated"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trimEnd().split("\n")).toEqual([
      "PROJECT  CURRENT  LATEST",
      "bar.org  2.0.0    2.5.0",
      "foo.com  1.0.0    1.1.0",
    ]);
  });

  test("prints nothing when every package is up to date", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"] });
    server = startDistServer({ [inventoryPath("foo.com")]: "1.0.0\n" });

    const { stdout, stderr, code } = await runCli(["outdated"], env());

    expect(code).toBe(0);
    expect(stdout).toBe("");
    expect(stderr).toBe("");
  });

  test("warns about failed inventory requests and exits 1", async () => {
    await seedCellar(cellar, { "broken.dev": ["1.0.0"] });
    server = startDistServer({});

    const { stdout, stderr, code } = await runCli(["outdated"], env());

    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain(
      "warning: failed to fetch inventory for broken.dev: HTTP 404",
    );
  });

  test("still prints available updates when another request fails", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"], "broken.dev": ["1.0.0"] });
    server = startDistServer({ [inventoryPath("foo.com")]: "1.2.0\n" });

    const { stdout, stderr, code } = await runCli(["outdated"], env());

    expect(code).toBe(1);
    expect(stdout).toContain("foo.com");
    expect(stdout).toContain("1.2.0");
    expect(stderr).toContain("warning: failed to fetch inventory for broken.dev");
  });

  test("does not report prereleases as updates", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"] });
    server = startDistServer({
      [inventoryPath("foo.com")]: "1.0.0\n2.0.0-beta.1\n",
    });

    const { stdout, code } = await runCli(["outdated"], env());

    expect(code).toBe(0);
    expect(stdout).toBe("");
  });
});

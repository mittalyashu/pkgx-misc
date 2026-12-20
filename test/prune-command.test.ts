import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, readdir, readlink, symlink } from "node:fs/promises";
import { join } from "node:path";
import { addAlias, makeTempDir, removeDir, runCli, seedCellar } from "./helpers.ts";

let root: string;
let cellar: string;

function env(): Record<string, string> {
  return { PKGX_DIR: cellar };
}

beforeEach(async () => {
  root = await makeTempDir("pkgx-misc-prune-cli-");
  cellar = join(root, "cellar");
});

afterEach(async () => {
  await removeDir(root);
});

describe("pkgx-misc prune", () => {
  test("removes older versions and keeps the newest version", async () => {
    await seedCellar(cellar, {
      "foo.com": ["1.0.0", "1.1.0", "2.0.0"],
      "bar.org": ["1.0.0"],
    });

    const { stdout, stderr, code } = await runCli(["prune"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trimEnd().split("\n")).toEqual([
      "pruning foo.com 1.0.0, 1.1.0 (keeping 2.0.0)",
      "pruned foo.com (kept 2.0.0)",
    ]);
    expect((await readdir(join(cellar, "foo.com"))).sort()).toEqual(["v*", "v2", "v2.0", "v2.0.0"]);
    expect(existsSync(join(cellar, "foo.com", "v1.0.0"))).toBe(false);
    expect(existsSync(join(cellar, "foo.com", "v1.1.0"))).toBe(false);
    expect(existsSync(join(cellar, "bar.org", "v1.0.0"))).toBe(true);
  });

  test("repairs version aliases and removes stale ones", async () => {
    await seedCellar(cellar, {
      "foo.com": ["1.2.0", "1.3.0", "2.0.0"],
    });
    await addAlias(cellar, "foo.com", "v*", "v1.3.0");
    await addAlias(cellar, "foo.com", "v1", "v1.3.0");
    await addAlias(cellar, "foo.com", "v1.3", "v1.3.0");
    await symlink("somewhere", join(cellar, "foo.com", "custom-link"));

    const { stderr, code } = await runCli(["prune"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");

    const projectDir = join(cellar, "foo.com");
    expect((await readdir(projectDir)).sort()).toEqual([
      "custom-link",
      "v*",
      "v2",
      "v2.0",
      "v2.0.0",
    ]);
    expect(await readlink(join(projectDir, "v*"))).toBe("v2.0.0");
    expect(await readlink(join(projectDir, "v2"))).toBe("v2.0.0");
    expect(await readlink(join(projectDir, "v2.0"))).toBe("v2.0.0");
  });

  test("prunes nested projects", async () => {
    await seedCellar(cellar, {
      "bar.org/tool": ["2.0.0", "2.0.1"],
    });

    const { stdout, stderr, code } = await runCli(["prune"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trim()).toBe(
      ["pruning bar.org/tool 2.0.0 (keeping 2.0.1)", "pruned bar.org/tool (kept 2.0.1)"].join("\n"),
    );

    const projectDir = join(cellar, "bar.org", "tool");
    expect((await readdir(projectDir)).sort()).toEqual(["v*", "v2", "v2.0", "v2.0.1"]);
  });

  test("reports when there is nothing to prune", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"], "bar.org": ["2.0.0"] });

    const { stdout, stderr, code } = await runCli(["prune"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trim()).toBe("No packages to prune.");
    expect((await readdir(join(cellar, "foo.com"))).sort()).toEqual(["v1.0.0"]);
  });

  test("--dry-run reports what would be pruned without changing the cellar", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0", "1.1.0", "2.0.0"] });
    await addAlias(cellar, "foo.com", "v*", "v2.0.0");

    const { stdout, stderr, code } = await runCli(["prune", "--dry-run"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trim()).toBe("would prune foo.com 1.0.0, 1.1.0 (keeping 2.0.0)");
    expect((await readdir(join(cellar, "foo.com"))).sort()).toEqual([
      "v*",
      "v1.0.0",
      "v1.1.0",
      "v2.0.0",
    ]);
    expect(await readlink(join(cellar, "foo.com", "v*"))).toBe("v2.0.0");
  });

  test("-d is an alias for --dry-run", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0", "2.0.0"] });

    const { stdout, stderr, code } = await runCli(["prune", "-d"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trim()).toBe("would prune foo.com 1.0.0 (keeping 2.0.0)");
    expect(existsSync(join(cellar, "foo.com", "v1.0.0"))).toBe(true);
  });

  test("--interactive without a TTY reports an error and does not prune", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0", "2.0.0"] });

    const { stdout, stderr, code } = await runCli(["prune", "--interactive"], env());

    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("error: interactive mode requires a TTY");
    expect(existsSync(join(cellar, "foo.com", "v1.0.0"))).toBe(true);
  });

  test("-i without a TTY reports an error and does not prune", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0", "2.0.0"] });

    const { stdout, stderr, code } = await runCli(["prune", "-i"], env());

    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("error: interactive mode requires a TTY");
    expect(existsSync(join(cellar, "foo.com", "v1.0.0"))).toBe(true);
  });

  test("-i with nothing to prune does not prompt", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"] });

    const { stdout, stderr, code } = await runCli(["prune", "-i"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trim()).toBe("No packages to prune.");
  });

  test("rejects unknown options before doing any work", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0", "2.0.0"] });

    const { stdout, stderr, code } = await runCli(["prune", "--force"], env());

    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("pkgx-misc: unknown option for prune: --force");
    expect(stderr).toContain("Usage: pkgx-misc prune [options]");
    expect(existsSync(join(cellar, "foo.com", "v1.0.0"))).toBe(true);
  });

  test("handles an empty cellar", async () => {
    await mkdir(cellar, { recursive: true });

    const { stdout, stderr, code } = await runCli(["prune"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trim()).toBe("No packages to prune.");
  });

  test("leaves version-shaped directories at the prefix root alone", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0", "2.0.0"] });
    // Anomalous layout (e.g. a misconfigured PKGX_DIR): version-shaped dirs
    // directly under the prefix root are not project versions and must survive.
    await mkdir(join(cellar, "v1.0.0"), { recursive: true });
    await mkdir(join(cellar, "v2.0.0"), { recursive: true });
    await mkdir(join(cellar, "v3.0.0"), { recursive: true });

    const { stdout, stderr, code } = await runCli(["prune"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trimEnd().split("\n")).toEqual([
      "pruning foo.com 1.0.0 (keeping 2.0.0)",
      "pruned foo.com (kept 2.0.0)",
    ]);
    expect((await readdir(cellar)).sort()).toEqual([
      "foo.com",
      "v1.0.0",
      "v2.0.0",
      "v3.0.0",
    ]);
  });

  test("keeps newest stable alongside newest prerelease by default", async () => {
    await seedCellar(cellar, {
      "foo.com": ["1.0.0", "1.1.0", "2.0.0-beta.1"],
    });

    const { stdout, stderr, code } = await runCli(["prune"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trimEnd().split("\n")).toEqual([
      "pruning foo.com 1.0.0 (keeping 1.1.0, 2.0.0-beta.1)",
      "pruned foo.com (kept 1.1.0, 2.0.0-beta.1)",
    ]);

    const projectDir = join(cellar, "foo.com");
    expect((await readdir(projectDir)).sort()).toEqual([
      "v*",
      "v1",
      "v1.1",
      "v1.1.0",
      "v2",
      "v2.0",
      "v2.0.0-beta.1",
    ]);
    expect(await readlink(join(projectDir, "v*"))).toBe("v2.0.0-beta.1");
    expect(await readlink(join(projectDir, "v1"))).toBe("v1.1.0");
    expect(await readlink(join(projectDir, "v1.1"))).toBe("v1.1.0");
    expect(await readlink(join(projectDir, "v2"))).toBe("v2.0.0-beta.1");
    expect(await readlink(join(projectDir, "v2.0"))).toBe("v2.0.0-beta.1");
  });

  test("prunes nothing by default when only one stable and one prerelease are installed", async () => {
    await seedCellar(cellar, {
      "foo.com": ["1.0.0", "2.0.0-beta.1"],
    });

    const { stdout, stderr, code } = await runCli(["prune"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trim()).toBe("No packages to prune.");
    expect(existsSync(join(cellar, "foo.com", "v1.0.0"))).toBe(true);
    expect(existsSync(join(cellar, "foo.com", "v2.0.0-beta.1"))).toBe(true);
  });

  test("--allow-prerelease removes stable versions when newest is a prerelease", async () => {
    await seedCellar(cellar, {
      "foo.com": ["1.0.0", "2.0.0-beta.1"],
    });

    const { stdout, stderr, code } = await runCli(["prune", "--allow-prerelease"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trimEnd().split("\n")).toEqual([
      "pruning foo.com 1.0.0 (keeping 2.0.0-beta.1)",
      "pruned foo.com (kept 2.0.0-beta.1)",
    ]);

    const projectDir = join(cellar, "foo.com");
    expect((await readdir(projectDir)).sort()).toEqual([
      "v*",
      "v2",
      "v2.0",
      "v2.0.0-beta.1",
    ]);
    expect(await readlink(join(projectDir, "v*"))).toBe("v2.0.0-beta.1");
  });

  test.each(["--dry-run", "-d"])(
    "%s formats two kept versions without changing the cellar",
    async (flag) => {
      await seedCellar(cellar, {
        "foo.com": ["1.0.0", "1.1.0", "2.0.0-beta.1"],
      });

      const { stdout, stderr, code } = await runCli(["prune", flag], env());

      expect(code).toBe(0);
      expect(stderr).toBe("");
      expect(stdout.trim()).toBe("would prune foo.com 1.0.0 (keeping 1.1.0, 2.0.0-beta.1)");
      expect((await readdir(join(cellar, "foo.com"))).sort()).toEqual([
        "v1.0.0",
        "v1.1.0",
        "v2.0.0-beta.1",
      ]);
    },
  );
});

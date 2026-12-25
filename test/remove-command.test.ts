import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, readdir, readlink } from "node:fs/promises";
import { join } from "node:path";
import { CLI_PATH, makeTempDir, removeDir, runCli, seedCellar, addAlias } from "./helpers.ts";

let root: string;
let cellar: string;

const hasLinuxScript = process.platform === "linux" && Bun.which("script") !== null;

function env(): Record<string, string> {
  return { PKGX_DIR: cellar };
}

async function runInteractive(keys: string): Promise<{
  stdout: string;
  stderr: string;
  code: number;
}> {
  const command = `${shellQuote(process.execPath)} ${shellQuote(CLI_PATH)} remove --interactive`;
  const proc = Bun.spawn(["script", "-qec", command, "/dev/null"], {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, PKGX_DIR: cellar },
  });
  proc.stdin.write(keys);
  proc.stdin.end();

  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);

  return { stdout, stderr, code };
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

beforeEach(async () => {
  root = await makeTempDir("pkgx-misc-remove-cli-");
  cellar = join(root, "cellar");
});

afterEach(async () => {
  await removeDir(root);
});

describe("pkgx-misc remove", () => {
  test("removes every version and alias of a named project and preserves siblings", async () => {
    await seedCellar(cellar, {
      "foo.com": ["1.0.0", "1.1.0", "2.0.0"],
      "bar.org": ["3.0.0"],
    });
    await addAlias(cellar, "foo.com", "v*", "v2.0.0");
    await addAlias(cellar, "foo.com", "v1", "v1.1.0");
    await addAlias(cellar, "foo.com", "v2", "v2.0.0");

    const { stdout, stderr, code } = await runCli(["remove", "foo.com"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trimEnd().split("\n")).toEqual([
      "removing foo.com 1.0.0, 1.1.0, 2.0.0",
      "removed foo.com",
    ]);
    expect(existsSync(join(cellar, "foo.com"))).toBe(false);
    expect((await readdir(join(cellar, "bar.org"))).sort()).toEqual(["v3.0.0"]);
    expect(existsSync(cellar)).toBe(true);
  });

  test("removes nested shelves and cleans up empty ancestors up to the cellar root", async () => {
    await seedCellar(cellar, {
      "github.com/foo/bar": ["1.0.0", "2.0.0"],
      "unrelated.dev": ["1.0.0"],
    });
    await addAlias(cellar, "github.com/foo/bar", "v*", "v2.0.0");

    const { stdout, stderr, code } = await runCli(["remove", "github.com/foo/bar"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trimEnd().split("\n")).toEqual([
      "removing github.com/foo/bar 1.0.0, 2.0.0",
      "removed github.com/foo/bar",
    ]);
    expect(existsSync(join(cellar, "github.com"))).toBe(false);
    expect((await readdir(join(cellar, "unrelated.dev"))).sort()).toEqual(["v1.0.0"]);
    expect(existsSync(cellar)).toBe(true);
  });

  test("preserves non-empty parent directories and neighboring projects", async () => {
    await seedCellar(cellar, {
      "github.com/foo/bar": ["1.0.0"],
      "github.com/foo/baz": ["2.0.0"],
      "github.com/other": ["3.0.0"],
    });

    const { stderr, code } = await runCli(["remove", "github.com/foo/bar"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(existsSync(join(cellar, "github.com", "foo", "bar"))).toBe(false);
    expect((await readdir(join(cellar, "github.com", "foo"))).sort()).toEqual(["baz"]);
    expect((await readdir(join(cellar, "github.com"))).sort()).toEqual(["foo", "other"]);
    expect(existsSync(join(cellar, "github.com", "foo", "baz", "v2.0.0"))).toBe(true);
    expect(existsSync(join(cellar, "github.com", "other", "v3.0.0"))).toBe(true);
  });

  test("removes multiple projects in argument order", async () => {
    await seedCellar(cellar, {
      "foo.com": ["1.0.0"],
      "bar.org/tool": ["2.0.0"],
      "keep.dev": ["3.0.0"],
    });

    const { stdout, stderr, code } = await runCli(["remove", "foo.com", "bar.org/tool"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trimEnd().split("\n")).toEqual([
      "removing foo.com 1.0.0",
      "removed foo.com",
      "removing bar.org/tool 2.0.0",
      "removed bar.org/tool",
    ]);
    expect(existsSync(join(cellar, "foo.com"))).toBe(false);
    expect(existsSync(join(cellar, "bar.org"))).toBe(false);
    expect(existsSync(join(cellar, "keep.dev", "v3.0.0"))).toBe(true);
  });

  test("--dry-run reports intended removals without changing the cellar", async () => {
    await seedCellar(cellar, {
      "github.com/foo/bar": ["1.0.0", "2.0.0"],
      "other.dev": ["1.0.0"],
    });
    await addAlias(cellar, "github.com/foo/bar", "v*", "v2.0.0");

    const { stdout, stderr, code } = await runCli(
      ["remove", "--dry-run", "github.com/foo/bar"],
      env(),
    );

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trim()).toBe("would remove github.com/foo/bar 1.0.0, 2.0.0");
    expect((await readdir(join(cellar, "github.com", "foo", "bar"))).sort()).toEqual([
      "v*",
      "v1.0.0",
      "v2.0.0",
    ]);
    expect(await readlink(join(cellar, "github.com", "foo", "bar", "v*"))).toBe("v2.0.0");
    expect((await readdir(join(cellar, "github.com", "foo"))).sort()).toEqual(["bar"]);
    expect(existsSync(join(cellar, "github.com"))).toBe(true);
    expect(existsSync(join(cellar, "other.dev", "v1.0.0"))).toBe(true);
  });

  test("-d is an alias for --dry-run", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"] });

    const { stdout, stderr, code } = await runCli(["remove", "-d", "foo.com"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trim()).toBe("would remove foo.com 1.0.0");
    expect(existsSync(join(cellar, "foo.com", "v1.0.0"))).toBe(true);
  });

  test("reports absent projects without changing the cellar", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"] });

    const { stdout, stderr, code } = await runCli(["remove", "missing.dev"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trim()).toBe("missing.dev is not installed.");
    expect((await readdir(join(cellar, "foo.com"))).sort()).toEqual(["v1.0.0"]);
  });

  test("reports absent projects alongside removed ones", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"] });

    const { stdout, stderr, code } = await runCli(["remove", "missing.dev", "foo.com"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trimEnd().split("\n")).toEqual([
      "missing.dev is not installed.",
      "removing foo.com 1.0.0",
      "removed foo.com",
    ]);
    expect(existsSync(join(cellar, "foo.com"))).toBe(false);
  });

  test("does not report duplicates twice", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"] });

    const { stdout, stderr, code } = await runCli(["remove", "foo.com", "foo.com"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trimEnd().split("\n")).toEqual(["removing foo.com 1.0.0", "removed foo.com"]);
  });

  test("--interactive without a TTY reports an error and does not remove", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"] });

    const { stdout, stderr, code } = await runCli(["remove", "--interactive"], env());

    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("error: interactive mode requires a TTY");
    expect(existsSync(join(cellar, "foo.com", "v1.0.0"))).toBe(true);
  });

  test("-i without a TTY reports an error and does not remove", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"] });

    const { stdout, stderr, code } = await runCli(["remove", "-i"], env());

    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("error: interactive mode requires a TTY");
    expect(existsSync(join(cellar, "foo.com", "v1.0.0"))).toBe(true);
  });

  test("--interactive with an empty cellar reports there is nothing to remove", async () => {
    await mkdir(cellar, { recursive: true });

    const { stdout, stderr, code } = await runCli(["remove", "--interactive"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trim()).toBe("No packages to remove.");
  });

  test.skipIf(!hasLinuxScript)(
    "--interactive cancellation leaves the cellar untouched",
    async () => {
      await seedCellar(cellar, {
        "bar.org": ["2.0.0"],
        "foo.com": ["1.0.0"],
      });

      const { stdout, stderr, code } = await runInteractive("q");

      expect(code).toBe(0);
      expect(stderr).toBe("");
      expect(stdout).toContain("Aborted.");
      expect(existsSync(join(cellar, "bar.org", "v2.0.0"))).toBe(true);
      expect(existsSync(join(cellar, "foo.com", "v1.0.0"))).toBe(true);
    },
  );

  test.skipIf(!hasLinuxScript)(
    "--interactive confirms an empty selection without removing anything",
    async () => {
      await seedCellar(cellar, {
        "bar.org": ["2.0.0"],
        "foo.com": ["1.0.0"],
      });

      const { stdout, stderr, code } = await runInteractive("\r");

      expect(code).toBe(0);
      expect(stderr).toBe("");
      expect(stdout).toContain("No packages selected.");
      expect(existsSync(join(cellar, "bar.org", "v2.0.0"))).toBe(true);
      expect(existsSync(join(cellar, "foo.com", "v1.0.0"))).toBe(true);
    },
  );

  test.skipIf(!hasLinuxScript)("--interactive removes only the selected project", async () => {
    await seedCellar(cellar, {
      "bar.org": ["2.0.0"],
      "foo.com": ["1.0.0"],
    });

    const { stdout, stderr, code } = await runInteractive(" \r");

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout).toContain("removing bar.org 2.0.0");
    expect(stdout).toContain("removed bar.org");
    expect(existsSync(join(cellar, "bar.org"))).toBe(false);
    expect(existsSync(join(cellar, "foo.com", "v1.0.0"))).toBe(true);
  });

  test("errors when no project is given", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"] });

    const { stdout, stderr, code } = await runCli(["remove"], env());

    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("pkgx-misc: missing project for remove");
    expect(stderr).toContain("Usage: pkgx-misc remove [options] <project>...");
    expect(existsSync(join(cellar, "foo.com", "v1.0.0"))).toBe(true);
  });

  test("rejects unknown options before doing any work", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"] });

    const { stdout, stderr, code } = await runCli(["remove", "--force", "foo.com"], env());

    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("pkgx-misc: unknown option for remove: --force");
    expect(stderr).toContain("Usage: pkgx-misc remove [options] <project>...");
    expect(existsSync(join(cellar, "foo.com", "v1.0.0"))).toBe(true);
  });

  test("rejects --interactive combined with project arguments", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"] });

    const { stdout, stderr, code } = await runCli(["remove", "--interactive", "foo.com"], env());

    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("pkgx-misc: cannot specify projects with --interactive");
    expect(existsSync(join(cellar, "foo.com", "v1.0.0"))).toBe(true);
  });

  test.each(["../outside", "/absolute", "foo//bar", "foo/./bar", "foo\\bar"])(
    "rejects invalid project path %s",
    async (project) => {
      await seedCellar(cellar, { "foo.com": ["1.0.0"] });
      await mkdir(join(root, "outside", "v1.0.0"), { recursive: true });

      const { stdout, stderr, code } = await runCli(["remove", project], env());

      expect(code).toBe(1);
      expect(stdout).toBe("");
      expect(stderr).toContain(`pkgx-misc: invalid project for remove: ${project}`);
      expect(existsSync(join(cellar, "foo.com", "v1.0.0"))).toBe(true);
      expect(existsSync(join(root, "outside", "v1.0.0"))).toBe(true);
    },
  );

  test("does not treat a parent directory holding nested projects as a project", async () => {
    await seedCellar(cellar, { "github.com/foo/bar": ["1.0.0"] });

    const { stdout, stderr, code } = await runCli(["remove", "github.com/foo"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trim()).toBe("github.com/foo is not installed.");
    expect(existsSync(join(cellar, "github.com", "foo", "bar", "v1.0.0"))).toBe(true);
  });

  test("handles an empty cellar", async () => {
    await mkdir(cellar, { recursive: true });

    const { stdout, stderr, code } = await runCli(["remove", "foo.com"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trim()).toBe("foo.com is not installed.");
    expect(existsSync(cellar)).toBe(true);
  });
});

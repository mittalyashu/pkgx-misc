import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  installFakePkgx,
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
let binDir: string;
let logPath: string;
let server: DistServer | undefined;

function env(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    PKGX_DIR: cellar,
    PKGX_DIST_URL: server!.url,
    PATH: `${binDir}:/usr/bin:/bin`,
    FAKE_PKGX_LOG: logPath,
    ...overrides,
  };
}

async function readLog(): Promise<string> {
  try {
    return await readFile(logPath, "utf8");
  } catch {
    return "";
  }
}

beforeEach(async () => {
  root = await makeTempDir("pkgx-misc-upgrade-cli-");
  cellar = join(root, "cellar");
  binDir = join(root, "bin");
  logPath = join(root, "pkgx.log");
  await mkdir(binDir, { recursive: true });
  await installFakePkgx(binDir);
});

afterEach(async () => {
  server?.stop();
  server = undefined;
  await removeDir(root);
});

describe("pkgx-misc upgrade", () => {
  test("reports when all packages are up to date", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"] });
    server = startDistServer({ [inventoryPath("foo.com")]: "1.0.0\n" });

    const { stdout, stderr, code } = await runCli(["upgrade"], env());

    expect(code).toBe(0);
    expect(stdout.trim()).toBe("All installed packages are up to date.");
    expect(stderr).toBe("");
    expect(await readLog()).toBe("");
  });

  test("upgrades every outdated package through pkgx", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"], "bar.org": ["2.0.0"] });
    server = startDistServer({
      [inventoryPath("foo.com")]: "1.2.0\n",
      [inventoryPath("bar.org")]: "2.0.1\n",
    });

    const { stdout, stderr, code } = await runCli(["upgrade"], env());

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout).toContain("upgrading bar.org 2.0.0 -> 2.0.1");
    expect(stdout).toContain("upgraded bar.org to 2.0.1");
    expect(stdout).toContain("upgrading foo.com 1.0.0 -> 1.2.0");
    expect(stdout).toContain("upgraded foo.com to 1.2.0");
    expect((await readLog()).trimEnd().split("\n")).toEqual([
      "+bar.org@2.0.1 -- true",
      "+foo.com@1.2.0 -- true",
    ]);
  });

  test("passes PKGX_DIR through to the pkgx invocation", async () => {
    await installFakePkgx(binDir, [
      'printf "dir=%s\\n" "$PKGX_DIR" >> "${FAKE_PKGX_LOG:-/dev/null}"',
    ]);
    await seedCellar(cellar, { "foo.com": ["1.0.0"] });
    server = startDistServer({ [inventoryPath("foo.com")]: "1.1.0\n" });

    const { code } = await runCli(["upgrade"], env());

    expect(code).toBe(0);
    expect((await readLog()).trimEnd().split("\n")).toEqual([
      "+foo.com@1.1.0 -- true",
      `dir=${cellar}`,
    ]);
  });

  test("reports a failed upgrade and exits 1", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"] });
    server = startDistServer({ [inventoryPath("foo.com")]: "1.1.0\n" });

    const { stdout, stderr, code } = await runCli(
      ["upgrade"],
      env({ FAKE_PKGX_EXIT: "1" }),
    );

    expect(code).toBe(1);
    expect(stdout).toContain("upgrading foo.com 1.0.0 -> 1.1.0");
    expect(stdout).not.toContain("upgraded foo.com");
    expect(stderr).toContain(
      "error: failed to upgrade foo.com to 1.1.0 (exit code 1)",
    );
  });

  test("continues after a failed upgrade and exits 1", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"], "bar.org": ["2.0.0"] });
    server = startDistServer({
      [inventoryPath("foo.com")]: "1.1.0\n",
      [inventoryPath("bar.org")]: "2.1.0\n",
    });

    const { stdout, stderr, code } = await runCli(
      ["upgrade"],
      env({ FAKE_PKGX_EXIT: "1" }),
    );

    expect(code).toBe(1);
    expect(stdout).toContain("upgrading bar.org 2.0.0 -> 2.1.0");
    expect(stdout).toContain("upgrading foo.com 1.0.0 -> 1.1.0");
    expect(stderr).toContain("error: failed to upgrade bar.org to 2.1.0");
    expect(stderr).toContain("error: failed to upgrade foo.com to 1.1.0");
    expect((await readLog()).trimEnd().split("\n")).toEqual([
      "+bar.org@2.1.0 -- true",
      "+foo.com@1.1.0 -- true",
    ]);
  });

  test("warns about inventory failures and exits 1", async () => {
    await seedCellar(cellar, { "broken.dev": ["1.0.0"] });
    server = startDistServer({});

    const { stdout, stderr, code } = await runCli(["upgrade"], env());

    expect(code).toBe(1);
    expect(stdout.trim()).toBe("All installed packages are up to date.");
    expect(stderr).toContain(
      "warning: failed to fetch inventory for broken.dev: HTTP 404",
    );
  });

  test("upgrades reachable packages and exits 1 when another inventory fails", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"], "broken.dev": ["1.0.0"] });
    server = startDistServer({ [inventoryPath("foo.com")]: "1.1.0\n" });

    const { stdout, stderr, code } = await runCli(["upgrade"], env());

    expect(code).toBe(1);
    expect(stderr).toContain("warning: failed to fetch inventory for broken.dev");
    expect(stdout).toContain("upgraded foo.com to 1.1.0");
  });

  test("errors when pkgx is not on PATH", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"] });
    server = startDistServer({ [inventoryPath("foo.com")]: "1.1.0\n" });
    const emptyBin = join(root, "empty-bin");
    await mkdir(emptyBin, { recursive: true });

    const { stdout, stderr, code } = await runCli(
      ["upgrade"],
      env({ PATH: emptyBin }),
    );

    expect(code).toBe(1);
    expect(stdout).not.toContain("upgraded foo.com");
    expect(stderr).toContain("error: pkgx executable not found in PATH");
  });

  test("--interactive without a TTY reports an error and does not upgrade", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"] });
    server = startDistServer({ [inventoryPath("foo.com")]: "1.1.0\n" });

    const { stdout, stderr, code } = await runCli(
      ["upgrade", "--interactive"],
      env(),
    );

    expect(code).toBe(1);
    expect(stdout).not.toContain("upgrading foo.com");
    expect(stderr).toContain("error: interactive mode requires a TTY");
    expect(await readLog()).toBe("");
  });

  test("-i without a TTY reports an error and does not upgrade", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"] });
    server = startDistServer({ [inventoryPath("foo.com")]: "1.1.0\n" });

    const { stdout, stderr, code } = await runCli(["upgrade", "-i"], env());

    expect(code).toBe(1);
    expect(stdout).not.toContain("upgrading foo.com");
    expect(stderr).toContain("error: interactive mode requires a TTY");
    expect(await readLog()).toBe("");
  });

  test("-i with everything up to date does not prompt", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"] });
    server = startDistServer({ [inventoryPath("foo.com")]: "1.0.0\n" });

    const { stdout, stderr, code } = await runCli(["upgrade", "-i"], env());

    expect(code).toBe(0);
    expect(stdout.trim()).toBe("All installed packages are up to date.");
    expect(stderr).toBe("");
  });

  test("rejects unknown options before doing any work", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"] });
    server = startDistServer({ [inventoryPath("foo.com")]: "1.1.0\n" });

    const { stdout, stderr, code } = await runCli(
      ["upgrade", "--force"],
      env(),
    );

    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("pkgx-misc: unknown option for upgrade: --force");
    expect(await readLog()).toBe("");
    expect(server.requests).toEqual([]);
  });
});

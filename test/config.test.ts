import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import {
  getArch,
  getDistUrl,
  getPkgxDir,
  getPlatform,
} from "../src/lib/config.ts";
import { makeTempDir, removeDir } from "./helpers.ts";

const ENV_KEYS = ["PKGX_DIR", "SUDO_HOME", "HOME", "XDG_DATA_HOME", "PKGX_DIST_URL"] as const;

const CONFIG_PATH = join(import.meta.dir, "..", "src", "lib", "config.ts");

let savedEnv: Record<string, string | undefined>;
let tempDirs: string[] = [];

/**
 * Resolve getPkgxDir in a fresh process. Bun caches the home directory for the
 * lifetime of a process, so HOME overrides must be present at startup.
 */
async function getPkgxDirWithEnv(env: Record<string, string>): Promise<string> {
  const script = `import { getPkgxDir } from ${JSON.stringify(CONFIG_PATH)}; console.log(getPkgxDir());`;
  const proc = Bun.spawn([process.execPath, "-e", script], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    env: { PATH: process.env.PATH ?? "", ...env },
  });

  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);

  if (code !== 0) {
    throw new Error(`getPkgxDir subprocess failed: ${stderr}`);
  }
  return stdout.trim();
}

async function tempDir(): Promise<string> {
  const dir = await makeTempDir("pkgx-misc-config-");
  tempDirs.push(dir);
  return dir;
}

beforeEach(() => {
  savedEnv = {};
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(async () => {
  for (const key of ENV_KEYS) {
    const value = savedEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  await Promise.all(tempDirs.map((dir) => removeDir(dir)));
  tempDirs = [];
});

describe("getPkgxDir", () => {
  test("uses an absolute PKGX_DIR", async () => {
    const dir = await tempDir();
    process.env.PKGX_DIR = dir;
    expect(getPkgxDir()).toBe(dir);
  });

  test("ignores a relative PKGX_DIR", async () => {
    const home = await tempDir();
    expect(
      await getPkgxDirWithEnv({ HOME: home, PKGX_DIR: "relative/pkgx" }),
    ).toBe(join(home, ".pkgx"));
  });

  test("uses SUDO_HOME when PKGX_DIR is not set", async () => {
    const home = await tempDir();
    const sudoHome = await tempDir();
    process.env.HOME = home;
    process.env.SUDO_HOME = sudoHome;
    expect(getPkgxDir()).toBe(join(sudoHome, ".pkgx"));
  });

  test("prefers PKGX_DIR over SUDO_HOME", async () => {
    const pkgxDir = await tempDir();
    const sudoHome = await tempDir();
    process.env.PKGX_DIR = pkgxDir;
    process.env.SUDO_HOME = sudoHome;
    expect(getPkgxDir()).toBe(pkgxDir);
  });

  test("uses ~/.pkgx when it already exists", async () => {
    const home = await tempDir();
    const defaultDir = join(home, ".pkgx");
    await mkdir(defaultDir, { recursive: true });
    expect(
      await getPkgxDirWithEnv({
        HOME: home,
        XDG_DATA_HOME: join(home, "xdg"),
      }),
    ).toBe(defaultDir);
  });

  test("falls back to XDG_DATA_HOME/pkgx when ~/.pkgx is missing", async () => {
    const home = await tempDir();
    const xdg = join(home, "xdg");
    expect(
      await getPkgxDirWithEnv({ HOME: home, XDG_DATA_HOME: xdg }),
    ).toBe(join(xdg, "pkgx"));
  });

  test("falls back to ~/.pkgx when no other location is configured", async () => {
    const home = await tempDir();
    expect(await getPkgxDirWithEnv({ HOME: home })).toBe(join(home, ".pkgx"));
  });
});

describe("getDistUrl", () => {
  test("defaults to the pkgx dist server", () => {
    expect(getDistUrl()).toBe("https://dist.pkgx.dev");
  });

  test("uses PKGX_DIST_URL and strips trailing slashes", () => {
    process.env.PKGX_DIST_URL = "https://mirror.example.com/dist///";
    expect(getDistUrl()).toBe("https://mirror.example.com/dist");
  });
});

describe("platform and architecture", () => {
  test("maps the current platform", () => {
    const expected: Record<string, string> = {
      darwin: "darwin",
      linux: "linux",
      win32: "windows",
    };
    expect(getPlatform()).toBe(expected[process.platform]);
  });

  test("maps the current architecture", () => {
    const expected: Record<string, string> = {
      arm64: "aarch64",
      x64: "x86-64",
    };
    expect(getArch()).toBe(expected[process.arch]);
  });
});

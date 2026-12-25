import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import {
  fetchLatestVersion,
  listInstalledPackages,
  listInstalledProjects,
} from "../src/lib/cellar.ts";
import {
  addAlias,
  inventoryPath,
  makeTempDir,
  removeDir,
  seedCellar,
  startDistServer,
  startStallingServer,
  type DistServer,
} from "./helpers.ts";

let root: string;
let cellar: string;
let savedPkgxDir: string | undefined;
let savedDistUrl: string | undefined;
let server: DistServer | undefined;

beforeEach(async () => {
  root = await makeTempDir("pkgx-misc-cellar-");
  cellar = join(root, "cellar");
  await mkdir(cellar, { recursive: true });
  savedPkgxDir = process.env.PKGX_DIR;
  savedDistUrl = process.env.PKGX_DIST_URL;
  process.env.PKGX_DIR = cellar;
});

afterEach(async () => {
  server?.stop();
  server = undefined;
  if (savedPkgxDir === undefined) delete process.env.PKGX_DIR;
  else process.env.PKGX_DIR = savedPkgxDir;
  if (savedDistUrl === undefined) delete process.env.PKGX_DIST_URL;
  else process.env.PKGX_DIST_URL = savedDistUrl;
  await removeDir(root);
});

describe("listInstalledPackages", () => {
  test("returns the newest installed version of each project sorted by name", async () => {
    await seedCellar(cellar, {
      "foo.com": ["1.0.0", "1.9.0", "1.10.0"],
      "zeta.dev": ["0.1.0"],
      "bar.org/tool": ["2.0.0", "2.0.1"],
    });

    expect(await listInstalledPackages()).toEqual([
      { project: "bar.org/tool", version: "2.0.1" },
      { project: "foo.com", version: "1.10.0" },
      { project: "zeta.dev", version: "0.1.0" },
    ]);
  });

  test("ignores version alias symlinks", async () => {
    await seedCellar(cellar, { "foo.com": ["1.4.0", "1.3.0"] });
    await addAlias(cellar, "foo.com", "v1", "v1.4.0");
    await addAlias(cellar, "foo.com", "v1.3", "v1.3.0");
    await addAlias(cellar, "foo.com", "v*", "v1.4.0");

    expect(await listInstalledPackages()).toEqual([
      { project: "foo.com", version: "1.4.0" },
    ]);
  });

  test("ignores hidden directories", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"], ".hidden/bad": ["9.9.9"] });

    expect(await listInstalledPackages()).toEqual([
      { project: "foo.com", version: "1.0.0" },
    ]);
  });

  test("returns an empty list when the cellar does not exist", async () => {
    process.env.PKGX_DIR = join(root, "missing");
    expect(await listInstalledPackages()).toEqual([]);
  });

  test("ignores version-shaped directories at the prefix root", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0", "2.0.0"] });
    // Anomalous layout (e.g. a misconfigured PKGX_DIR): version-shaped dirs
    // directly under the prefix root are not versions of a phantom "" project.
    await mkdir(join(cellar, "v1.0.0"), { recursive: true });
    await mkdir(join(cellar, "v2.0.0"), { recursive: true });

    expect(await listInstalledPackages()).toEqual([
      { project: "foo.com", version: "2.0.0" },
    ]);
  });
});

describe("listInstalledProjects", () => {
  test("returns every installed version of each project sorted oldest to newest", async () => {
    await seedCellar(cellar, {
      "foo.com": ["1.0.0", "1.9.0", "1.10.0"],
      "zeta.dev": ["0.1.0"],
      "bar.org/tool": ["2.0.0", "2.0.1"],
    });
    await addAlias(cellar, "foo.com", "v*", "v1.10.0");
    await seedCellar(cellar, { ".hidden/bad": ["1.0.0"] });

    expect(await listInstalledProjects()).toEqual([
      { project: "bar.org/tool", versions: ["2.0.0", "2.0.1"] },
      { project: "foo.com", versions: ["1.0.0", "1.9.0", "1.10.0"] },
      { project: "zeta.dev", versions: ["0.1.0"] },
    ]);
  });

  test("sorts build-metadata variants deterministically", async () => {
    await seedCellar(cellar, {
      "foo.com": ["1.0.0+b", "1.0.0+a"],
    });

    expect(await listInstalledProjects()).toEqual([
      { project: "foo.com", versions: ["1.0.0+a", "1.0.0+b"] },
    ]);
  });

  test("ignores version-shaped directories at the prefix root", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0", "2.0.0"] });
    // Anomalous layout (e.g. a misconfigured PKGX_DIR): version-shaped dirs
    // directly under the prefix root must not emit a phantom "" project.
    await mkdir(join(cellar, "v1.0.0"), { recursive: true });
    await mkdir(join(cellar, "v2.0.0"), { recursive: true });
    await mkdir(join(cellar, "v3.0.0"), { recursive: true });

    expect(await listInstalledProjects()).toEqual([
      { project: "foo.com", versions: ["1.0.0", "2.0.0"] },
    ]);
  });
});

describe("fetchLatestVersion", () => {
  test("returns the newest stable version from the inventory", async () => {
    server = startDistServer({
      [inventoryPath("foo.com")]: "1.0.0\n2.1.0\n2.0.0\n3.0.0-rc.1\nbogus\n\n",
    });
    process.env.PKGX_DIST_URL = server.url;

    expect(await fetchLatestVersion("foo.com")).toBe("2.1.0");
    expect(server.requests).toEqual([inventoryPath("foo.com")]);
  });

  test("returns undefined when only prereleases are published", async () => {
    server = startDistServer({
      [inventoryPath("pre.com")]: "1.0.0-beta.1\n2.0.0-rc.1\n",
    });
    process.env.PKGX_DIST_URL = server.url;

    expect(await fetchLatestVersion("pre.com")).toBeUndefined();
  });

  test("throws when the inventory request fails", async () => {
    server = startDistServer({});
    process.env.PKGX_DIST_URL = server.url;

    await expect(fetchLatestVersion("missing.dev")).rejects.toThrow(
      "failed to fetch inventory for missing.dev: HTTP 404",
    );
  });

  test("throws a timeout error when the server stalls", async () => {
    server = startStallingServer();
    process.env.PKGX_DIST_URL = server.url;

    await expect(fetchLatestVersion("foo.com", 250)).rejects.toThrow(
      "failed to fetch inventory for foo.com: timed out after 250ms",
    );
    expect(server.requests).toEqual([inventoryPath("foo.com")]);
  });

  test("wraps non-timeout fetch errors with the project name", async () => {
    // A refused connection is not an abort: it must not be mislabeled as a
    // timeout, but it still needs project context -- the raw fetch error
    // alone (e.g. a bare "fetch failed") is unattributable when several
    // inventory fetches run concurrently.
    server = startDistServer({});
    process.env.PKGX_DIST_URL = server.url;
    server.stop();
    server = undefined;

    const error = await fetchLatestVersion("foo.com", 2_000).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message.startsWith("failed to fetch inventory for foo.com: ")).toBe(true);
    expect(message).not.toContain("timed out");
    expect(message).not.toBe("failed to fetch inventory for foo.com: fetch failed");
  });

  test("surfaces the cause when a fetch error nests the underlying reason", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (() => {
      throw new TypeError("fetch failed", {
        cause: new Error("connect ECONNREFUSED 127.0.0.1:443"),
      });
    }) as unknown as typeof fetch;

    try {
      await expect(fetchLatestVersion("foo.com", 2_000)).rejects.toThrow(
        "failed to fetch inventory for foo.com: fetch failed: connect ECONNREFUSED 127.0.0.1:443",
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

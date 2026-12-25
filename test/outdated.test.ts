import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { findOutdatedPackages } from "../src/lib/outdated.ts";
import {
  inventoryPath,
  makeTempDir,
  removeDir,
  seedCellar,
  startDistServer,
  type DistServer,
} from "./helpers.ts";

let root: string;
let cellar: string;
let server: DistServer | undefined;
let savedPkgxDir: string | undefined;
let savedDistUrl: string | undefined;

beforeEach(async () => {
  root = await makeTempDir("pkgx-misc-outdated-");
  cellar = join(root, "cellar");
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

describe("findOutdatedPackages", () => {
  test("returns installed packages that have a newer version available", async () => {
    await seedCellar(cellar, {
      "foo.com": ["1.0.0"],
      "bar.org": ["2.0.0"],
      "current.dev": ["3.0.0"],
      "newer.dev": ["1.0.0"],
    });

    server = startDistServer({
      [inventoryPath("foo.com")]: "1.0.0\n1.1.0\n",
      [inventoryPath("bar.org")]: "2.0.0\n2.0.1\n3.0.0\n",
      [inventoryPath("current.dev")]: "3.0.0\n",
      [inventoryPath("newer.dev")]: "1.0.0\n0.9.0\n",
    });
    process.env.PKGX_DIST_URL = server.url;

    expect(await findOutdatedPackages()).toEqual({
      packages: [
        { project: "bar.org", current: "2.0.0", latest: "3.0.0" },
        { project: "foo.com", current: "1.0.0", latest: "1.1.0" },
      ],
      errors: [],
    });
  });

  test("collects fetch errors and keeps going", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"], "broken.dev": ["1.0.0"] });

    server = startDistServer({
      [inventoryPath("foo.com")]: "1.1.0\n",
    });
    process.env.PKGX_DIST_URL = server.url;

    const result = await findOutdatedPackages();

    expect(result.packages).toEqual([
      { project: "foo.com", current: "1.0.0", latest: "1.1.0" },
    ]);
    expect(result.errors).toEqual([
      "failed to fetch inventory for broken.dev: HTTP 404",
    ]);
  });

  test("sorts errors", async () => {
    await seedCellar(cellar, { "aaa.dev": ["1.0.0"], "zzz.dev": ["1.0.0"] });

    server = startDistServer({});
    process.env.PKGX_DIST_URL = server.url;

    const { errors } = await findOutdatedPackages();

    expect(errors).toEqual([
      "failed to fetch inventory for aaa.dev: HTTP 404",
      "failed to fetch inventory for zzz.dev: HTTP 404",
    ]);
  });

  test("attributes network errors to their project", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"], "bar.org": ["1.0.0"] });

    server = startDistServer({});
    process.env.PKGX_DIST_URL = server.url;
    server.stop();
    server = undefined;

    const { packages, errors } = await findOutdatedPackages();

    expect(packages).toEqual([]);
    expect(errors).toHaveLength(2);
    // Sorted, and each warning names its project instead of repeating a
    // bare "fetch failed" that cannot be told apart.
    expect(errors[0].startsWith("failed to fetch inventory for bar.org: ")).toBe(true);
    expect(errors[1].startsWith("failed to fetch inventory for foo.com: ")).toBe(true);
    for (const error of errors) {
      expect(error).not.toBe("fetch failed");
    }
  });

  test("checks every package when there are more than the concurrency limit", async () => {
    const projects: Record<string, string[]> = {};
    const inventory: Record<string, string> = {};
    for (let i = 0; i < 25; i++) {
      const project = `pkg${String(i).padStart(2, "0")}.dev`;
      projects[project] = ["1.0.0"];
      inventory[inventoryPath(project)] = "1.0.1\n";
    }
    await seedCellar(cellar, projects);

    server = startDistServer(inventory);
    process.env.PKGX_DIST_URL = server.url;

    const { packages, errors } = await findOutdatedPackages();

    expect(errors).toEqual([]);
    expect(packages).toHaveLength(25);
    expect(packages[0]).toEqual({ project: "pkg00.dev", current: "1.0.0", latest: "1.0.1" });
    expect(packages[24]).toEqual({ project: "pkg24.dev", current: "1.0.0", latest: "1.0.1" });
  });

  test("returns nothing for an empty cellar", async () => {
    server = startDistServer({});
    process.env.PKGX_DIST_URL = server.url;

    expect(await findOutdatedPackages()).toEqual({ packages: [], errors: [] });
    expect(server.requests).toEqual([]);
  });
});

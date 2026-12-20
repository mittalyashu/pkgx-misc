import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, readdir, readlink } from "node:fs/promises";
import { join } from "node:path";
import { findPrunableProjects, pruneProject } from "../src/lib/prune.ts";
import {
  addAlias,
  inventoryPath,
  makeTempDir,
  removeDir,
  seedCellar,
  startDistServer,
  type DistServer,
} from "./helpers.ts";

let root: string;
let cellar: string;
let savedPkgxDir: string | undefined;
let savedDistUrl: string | undefined;
let server: DistServer | undefined;

beforeEach(async () => {
  root = await makeTempDir("pkgx-misc-prune-");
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

describe("findPrunableProjects", () => {
  test("lists older versions to prune and the newest version to keep", async () => {
    await seedCellar(cellar, {
      "foo.com": ["1.9.0", "1.10.0", "2.0.0"],
      "current.dev": ["3.0.0"],
      "bar.org/tool": ["2.0.0", "2.1.0"],
    });
    await addAlias(cellar, "foo.com", "v*", "v2.0.0");
    await addAlias(cellar, "foo.com", "v1", "v1.10.0");
    await seedCellar(cellar, { ".hidden/bad": ["1.0.0", "2.0.0"] });

    expect(await findPrunableProjects()).toEqual([
      {
        project: "bar.org/tool",
        keep: ["2.1.0"],
        prune: ["2.0.0"],
      },
      {
        project: "foo.com",
        keep: ["2.0.0"],
        prune: ["1.9.0", "1.10.0"],
      },
    ]);
  });

  test("returns an empty list when nothing has multiple versions", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0"], "bar.org": ["2.0.0"] });
    expect(await findPrunableProjects()).toEqual([]);
  });

  test("keeps newest stable alongside newest prerelease by default", async () => {
    await seedCellar(cellar, {
      "foo.com": ["1.0.0", "1.1.0", "2.0.0-beta.1"],
    });

    expect(await findPrunableProjects()).toEqual([
      {
        project: "foo.com",
        keep: ["1.1.0", "2.0.0-beta.1"],
        prune: ["1.0.0"],
      },
    ]);
  });

  test("returns nothing when only one stable and one newer prerelease are installed", async () => {
    await seedCellar(cellar, {
      "foo.com": ["1.0.0", "2.0.0-beta.1"],
    });

    expect(await findPrunableProjects()).toEqual([]);
  });

  test("prunes stable versions when allowPrerelease is true", async () => {
    await seedCellar(cellar, {
      "foo.com": ["1.0.0", "1.1.0", "2.0.0-beta.1"],
      "bar.org": ["1.0.0", "2.0.0-beta.1"],
    });

    expect(await findPrunableProjects({ allowPrerelease: true })).toEqual([
      {
        project: "bar.org",
        keep: ["2.0.0-beta.1"],
        prune: ["1.0.0"],
      },
      {
        project: "foo.com",
        keep: ["2.0.0-beta.1"],
        prune: ["1.0.0", "1.1.0"],
      },
    ]);
  });

  test("prunes older prereleases when only prereleases or a newer stable are installed", async () => {
    await seedCellar(cellar, {
      "only-pre.dev": ["2.0.0-beta.1", "2.0.0-beta.2"],
      "same-release.dev": ["1.1.0-beta.1", "1.1.0"],
      "newer-stable.dev": ["1.0.0", "1.1.0-beta.1", "1.2.0"],
    });

    expect(await findPrunableProjects()).toEqual([
      {
        project: "newer-stable.dev",
        keep: ["1.2.0"],
        prune: ["1.0.0", "1.1.0-beta.1"],
      },
      {
        project: "only-pre.dev",
        keep: ["2.0.0-beta.2"],
        prune: ["2.0.0-beta.1"],
      },
      {
        project: "same-release.dev",
        keep: ["1.1.0"],
        prune: ["1.1.0-beta.1"],
      },
    ]);
  });

  test("breaks build-metadata ties deterministically regardless of creation order", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0+a", "1.0.0+b"] });
    expect(await findPrunableProjects()).toEqual([
      {
        project: "foo.com",
        keep: ["1.0.0+b"],
        prune: ["1.0.0+a"],
      },
    ]);

    await removeDir(cellar);
    await seedCellar(cellar, { "foo.com": ["1.0.0+b", "1.0.0+a"] });
    expect(await findPrunableProjects()).toEqual([
      {
        project: "foo.com",
        keep: ["1.0.0+b"],
        prune: ["1.0.0+a"],
      },
    ]);
  });

  test("ignores version-shaped directories at the prefix root", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0", "2.0.0"] });
    // Anomalous layout (e.g. a misconfigured PKGX_DIR): version-shaped dirs
    // directly under the prefix root must not surface as a phantom "" project.
    await mkdir(join(cellar, "v1.0.0"), { recursive: true });
    await mkdir(join(cellar, "v2.0.0"), { recursive: true });
    await mkdir(join(cellar, "v3.0.0"), { recursive: true });

    expect(await findPrunableProjects()).toEqual([
      {
        project: "foo.com",
        keep: ["2.0.0"],
        prune: ["1.0.0"],
      },
    ]);
  });
});

describe("pruneProject", () => {
  test("removes older versions and updates version aliases", async () => {
    await seedCellar(cellar, {
      "foo.com": ["1.2.0", "1.3.0", "2.0.0"],
    });
    await addAlias(cellar, "foo.com", "v*", "v1.3.0");
    await addAlias(cellar, "foo.com", "v1", "v1.3.0");
    await addAlias(cellar, "foo.com", "v1.2", "v1.2.0");

    const [target] = await findPrunableProjects();
    expect(await pruneProject(target)).toEqual({
      removed: ["1.2.0", "1.3.0"],
      errors: [],
    });

    const projectDir = join(cellar, "foo.com");
    expect((await readdir(projectDir)).sort()).toEqual(["v*", "v2", "v2.0", "v2.0.0"]);
    for (const alias of ["v*", "v2", "v2.0"]) {
      expect(await readlink(join(projectDir, alias))).toBe("v2.0.0");
    }
  });

  test("keeps aliases for every remaining major and minor version", async () => {
    await seedCellar(cellar, {
      "foo.com": ["1.2.0", "1.3.0", "2.0.0"],
    });

    const [target] = await findPrunableProjects();
    await pruneProject({ ...target, prune: ["1.2.0"] });

    const projectDir = join(cellar, "foo.com");
    expect((await readdir(projectDir)).sort()).toEqual([
      "v*",
      "v1",
      "v1.3",
      "v1.3.0",
      "v2",
      "v2.0",
      "v2.0.0",
    ]);
    expect(await readlink(join(projectDir, "v*"))).toBe("v2.0.0");
    expect(await readlink(join(projectDir, "v1"))).toBe("v1.3.0");
    expect(await readlink(join(projectDir, "v1.3"))).toBe("v1.3.0");
    expect(await readlink(join(projectDir, "v2"))).toBe("v2.0.0");
    expect(await readlink(join(projectDir, "v2.0"))).toBe("v2.0.0");
  });

  test("rebuilds aliases from both kept versions when newest is a prerelease", async () => {
    await seedCellar(cellar, {
      "foo.com": ["1.0.0", "1.1.0", "2.0.0-beta.1"],
    });

    const [target] = await findPrunableProjects();
    expect(await pruneProject(target)).toEqual({
      removed: ["1.0.0"],
      errors: [],
    });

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
});

describe("outdated inventory is unaffected", () => {
  test("does not fetch dist inventories while pruning", async () => {
    await seedCellar(cellar, { "foo.com": ["1.0.0", "1.1.0"] });
    server = startDistServer({ [inventoryPath("foo.com")]: "2.0.0\n" });
    process.env.PKGX_DIST_URL = server.url;

    const [target] = await findPrunableProjects();
    await pruneProject(target);

    expect(server.requests).toEqual([]);
  });
});

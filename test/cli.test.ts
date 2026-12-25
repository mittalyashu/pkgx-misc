import { describe, expect, test } from "bun:test";
import pkg from "../package.json";
import { runCli } from "./helpers.ts";

describe("pkgx-misc", () => {
  test("prints help and exits 1 when no command is given", async () => {
    const { stdout, stderr, code } = await runCli([]);

    expect(code).toBe(1);
    expect(stderr).toBe("");
    expect(stdout).toContain("Usage: pkgx-misc <command>");
    expect(stdout).toContain("ls");
    expect(stdout).toContain("outdated");
    expect(stdout).toContain("upgrade");
    expect(stdout).toContain("prune");
    expect(stdout).toContain("remove");
    expect(stdout).toContain("-h, --help");
    expect(stdout).toContain("-v, --version");
  });

  test.each(["-h", "--help"])("prints help and exits 0 for %s", async (flag) => {
    const { stdout, stderr, code } = await runCli([flag]);

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout).toContain("Usage: pkgx-misc <command>");
  });

  test.each(["-v", "--version"])("prints the package version for %s", async (flag) => {
    const { stdout, stderr, code } = await runCli([flag]);

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trim()).toBe(pkg.version);
  });

  test("rejects an unknown command", async () => {
    const { stdout, stderr, code } = await runCli(["nope"]);

    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("pkgx-misc: unknown command: nope");
    expect(stderr).toContain("Usage: pkgx-misc <command>");
  });

  test.each(["-h", "--help"])("prints ls help for %s", async (flag) => {
    const { stdout, stderr, code } = await runCli(["ls", flag]);

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout).toContain("Usage: pkgx-misc ls");
    expect(stdout).toContain("List every installed version of each package.");
    expect(stdout).toContain("-h, --help");
  });

  test("rejects an unknown option for ls", async () => {
    const { stdout, stderr, code } = await runCli(["ls", "--bogus"]);

    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("pkgx-misc: unknown option for ls: --bogus");
    expect(stderr).toContain("Usage: pkgx-misc ls");
  });

  test("reports the first unknown option for ls when several are given", async () => {
    const { stderr, code } = await runCli(["ls", "foo", "--bogus"]);

    expect(code).toBe(1);
    expect(stderr).toContain("pkgx-misc: unknown option for ls: foo");
  });

  test.each(["-h", "--help"])("prints outdated help for %s", async (flag) => {
    const { stdout, stderr, code } = await runCli(["outdated", flag]);

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.trim()).toBe("Usage: pkgx-misc outdated");
  });

  test("rejects an unknown option for outdated", async () => {
    const { stdout, stderr, code } = await runCli(["outdated", "--allow-prerelease"]);

    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("pkgx-misc: unknown option for outdated: --allow-prerelease");
    expect(stderr).toContain("Usage: pkgx-misc outdated");
  });

  test("reports the first unknown option for outdated when several are given", async () => {
    const { stderr, code } = await runCli(["outdated", "foo", "--bogus"]);

    expect(code).toBe(1);
    expect(stderr).toContain("pkgx-misc: unknown option for outdated: foo");
  });

  test.each(["-h", "--help"])("prints upgrade help for %s", async (flag) => {
    const { stdout, stderr, code } = await runCli(["upgrade", flag]);

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout).toContain("Usage: pkgx-misc upgrade [options]");
    expect(stdout).toContain("-i, --interactive");
    expect(stdout).toContain("-h, --help");
  });

  test("rejects an unknown option for upgrade", async () => {
    const { stdout, stderr, code } = await runCli(["upgrade", "--bogus"]);

    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("pkgx-misc: unknown option for upgrade: --bogus");
    expect(stderr).toContain("Usage: pkgx-misc upgrade [options]");
  });

  test("reports the first unknown option when several are given", async () => {
    const { stderr, code } = await runCli(["upgrade", "-x", "-i", "--bogus"]);

    expect(code).toBe(1);
    expect(stderr).toContain("pkgx-misc: unknown option for upgrade: -x");
  });

  test.each(["-h", "--help"])("prints prune help for %s", async (flag) => {
    const { stdout, stderr, code } = await runCli(["prune", flag]);

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout).toContain("Usage: pkgx-misc prune [options]");
    expect(stdout).toContain("-i, --interactive");
    expect(stdout).toContain("-d, --dry-run");
    expect(stdout).toContain("--allow-prerelease");
    expect(stdout).toContain("-h, --help");
  });

  test("rejects an unknown option for prune", async () => {
    const { stdout, stderr, code } = await runCli(["prune", "--bogus"]);

    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("pkgx-misc: unknown option for prune: --bogus");
    expect(stderr).toContain("Usage: pkgx-misc prune [options]");
  });

  test("reports the first unknown option for prune when several are given", async () => {
    const { stderr, code } = await runCli(["prune", "--bogus", "-i", "--bogus2"]);

    expect(code).toBe(1);
    expect(stderr).toContain("pkgx-misc: unknown option for prune: --bogus");
  });

  test.each(["-h", "--help"])("prints remove help for %s", async (flag) => {
    const { stdout, stderr, code } = await runCli(["remove", flag]);

    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout).toContain("Usage: pkgx-misc remove [options] <project>...");
    expect(stdout).toContain("-i, --interactive");
    expect(stdout).toContain("-d, --dry-run");
    expect(stdout).toContain("-h, --help");
  });

  test("rejects an unknown option for remove", async () => {
    const { stdout, stderr, code } = await runCli(["remove", "--bogus"]);

    expect(code).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("pkgx-misc: unknown option for remove: --bogus");
    expect(stderr).toContain("Usage: pkgx-misc remove [options] <project>...");
  });
});

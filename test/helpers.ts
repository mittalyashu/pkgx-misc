import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getArch, getPlatform } from "../src/lib/config.ts";

export const CLI_PATH = join(import.meta.dir, "..", "src", "index.ts");

export interface CliResult {
  stdout: string;
  stderr: string;
  code: number;
}

export async function makeTempDir(prefix = "pkgx-misc-"): Promise<string> {
  return await mkdtemp(join(tmpdir(), prefix));
}

export async function removeDir(dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true });
}

/** Run the CLI in a child process so `process.exit` and stdio behave like the real command. */
export async function runCli(
  args: string[],
  env: Record<string, string> = {},
): Promise<CliResult> {
  const proc = Bun.spawn([process.execPath, CLI_PATH, ...args], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, ...env },
  });

  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);

  return { stdout, stderr, code };
}

/** Create `v<version>` directories for each project, like a pkgx cellar. */
export async function seedCellar(
  root: string,
  packages: Record<string, string[]>,
): Promise<void> {
  for (const [project, versions] of Object.entries(packages)) {
    for (const version of versions) {
      await mkdir(join(root, ...project.split("/"), `v${version}`), { recursive: true });
    }
  }
}

/** Add a version alias symlink (`v1`, `v1.4`, ...) inside a project directory. */
export async function addAlias(
  root: string,
  project: string,
  alias: string,
  target: string,
): Promise<void> {
  await symlink(target, join(root, ...project.split("/"), alias));
}

export interface DistServer {
  url: string;
  requests: string[];
  stop(): void;
}

/** Path of the inventory file the CLI requests for a project. */
export function inventoryPath(project: string): string {
  const encoded = project.split("/").map(encodeURIComponent).join("/");
  return `/${encoded}/${getPlatform()}/${getArch()}/versions.txt`;
}

/**
 * Serve pkgx dist inventories from localhost. Paths that are absent from
 * `inventory` respond with 404 so fetch failures can be exercised offline.
 */
export function startDistServer(inventory: Record<string, string>): DistServer {
  const requests: string[] = [];

  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(request) {
      const { pathname } = new URL(request.url);
      requests.push(pathname);

      const body = inventory[pathname];
      if (body === undefined) {
        return new Response("not found", { status: 404 });
      }
      return new Response(body);
    },
  });

  return {
    url: `http://127.0.0.1:${server.port}`,
    requests,
    stop() {
      server.stop(true);
    },
  };
}

/**
 * Serve requests that never respond, simulating a stalled connection so
 * fetch timeouts can be exercised offline.
 */
export function startStallingServer(): DistServer {
  const requests: string[] = [];

  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(request) {
      const { pathname } = new URL(request.url);
      requests.push(pathname);

      // Never resolve: only the client's abort timeout can end this.
      return new Promise<Response>(() => {});
    },
  });

  return {
    url: `http://127.0.0.1:${server.port}`,
    requests,
    stop() {
      server.stop(true);
    },
  };
}

/**
 * Put a fake `pkgx` executable on PATH. It records the arguments it was called
 * with in `$FAKE_PKGX_LOG` and exits with `$FAKE_PKGX_EXIT`.
 */
export async function installFakePkgx(
  dir: string,
  extraLines: string[] = [],
): Promise<string> {
  const path = join(dir, "pkgx");
  await writeFile(
    path,
    [
      "#!/bin/sh",
      'printf "%s\\n" "$*" >> "${FAKE_PKGX_LOG:-/dev/null}"',
      ...extraLines,
      'exit "${FAKE_PKGX_EXIT:-0}"',
      "",
    ].join("\n"),
  );
  await chmod(path, 0o755);
  return path;
}

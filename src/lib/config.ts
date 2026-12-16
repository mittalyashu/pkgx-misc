import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

const DEFAULT_DIST_URL = "https://dist.pkgx.dev";

export function getPkgxDir(): string {
  const pkgxDir = process.env.PKGX_DIR;
  if (pkgxDir && isAbsolute(pkgxDir)) {
    return pkgxDir;
  }

  const sudoHome = process.env.SUDO_HOME;
  if (sudoHome) {
    const path = join(sudoHome, ".pkgx");
    if (isAbsolute(path)) {
      return path;
    }
  }

  const defaultDir = join(homedir(), ".pkgx");
  if (existsSync(defaultDir)) {
    return defaultDir;
  }

  const xdgDataHome = process.env.XDG_DATA_HOME;
  if (xdgDataHome) {
    return join(xdgDataHome, "pkgx");
  }

  return defaultDir;
}

export function getDistUrl(): string {
  const distUrl = process.env.PKGX_DIST_URL || DEFAULT_DIST_URL;
  return distUrl.replace(/\/+$/, "");
}

export function getPlatform(): string {
  switch (process.platform) {
    case "darwin":
      return "darwin";
    case "linux":
      return "linux";
    case "win32":
      return "windows";
    default:
      throw new Error(`Unsupported platform: ${process.platform}`);
  }
}

export function getArch(): string {
  switch (process.arch) {
    case "arm64":
      return "aarch64";
    case "x64":
      return "x86-64";
    default:
      throw new Error(`Unsupported architecture: ${process.arch}`);
  }
}

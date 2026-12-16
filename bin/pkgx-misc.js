#!/usr/bin/env node

import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const PLATFORMS = {
  darwin: "darwin",
  linux: "linux",
  win32: "windows",
};

const ARCHITECTURES = {
  arm64: "arm64",
  x64: "x64",
};

function fail(message) {
  console.error(`pkgx-misc: ${message}`);
  process.exit(1);
}

const platform = PLATFORMS[process.platform];
const arch = ARCHITECTURES[process.arch];

if (!platform || !arch) {
  fail(`unsupported platform ${process.platform}-${process.arch}`);
}

const packageName = `pkgx-misc-${platform}-${arch}`;
const executableName = process.platform === "win32" ? "pkgx-misc.exe" : "pkgx-misc";
const require = createRequire(import.meta.url);

let packageJsonPath;
try {
  packageJsonPath = require.resolve(`${packageName}/package.json`);
} catch {
  fail(
    `missing optional package ${packageName}; try reinstalling pkgx-misc for ${process.platform}-${process.arch}`,
  );
}

const binaryPath = join(dirname(packageJsonPath), "bin", executableName);
const child = spawn(binaryPath, process.argv.slice(2), { stdio: "inherit" });

child.on("error", (error) => {
  fail(`failed to run ${binaryPath}: ${error.message}`);
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});

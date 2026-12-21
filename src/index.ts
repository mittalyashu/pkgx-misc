#!/usr/bin/env -S pkgx bun

import { runLs } from "./commands/ls.ts";
import { runOutdated } from "./commands/outdated.ts";
import { runPrune } from "./commands/prune.ts";
import { runUpgrade } from "./commands/upgrade.ts";
import pkg from "../package.json";

const HELP = `Usage: pkgx-misc <command>

Commands:
  ls          List every installed package version
  outdated    List installed packages with a newer version available
  upgrade     Upgrade installed packages to their latest versions
  prune       Remove older installed versions of packages

Options:
  -h, --help     Show help
  -v, --version  Show version
`;

const LS_HELP = `Usage: pkgx-misc ls

List every installed version of each package.

Options:
  -h, --help  Show help
`;

const UPGRADE_HELP = `Usage: pkgx-misc upgrade [options]

Upgrade installed packages that have a newer version available.

Options:
  -i, --interactive  Select packages to upgrade interactively
  -h, --help         Show help
`;

const PRUNE_HELP = `Usage: pkgx-misc prune [options]

Remove older installed versions of packages, keeping each project's newest
version (and its newest stable version when the newest is a prerelease) and
repairing its version aliases.

Options:
  -i, --interactive       Select packages to prune interactively
  -d, --dry-run           Show what would be pruned without deleting anything
      --allow-prerelease  Also prune stable versions when the newest version is a prerelease
  -h, --help              Show help
`;

async function main(args: string[]): Promise<number> {
  const [command, ...rest] = args;

  if (!command || command === "-h" || command === "--help") {
    console.log(HELP.trimEnd());
    return command ? 0 : 1;
  }

  if (command === "-v" || command === "--version") {
    console.log(pkg.version);
    return 0;
  }

  switch (command) {
    case "ls": {
      if (rest.includes("-h") || rest.includes("--help")) {
        console.log(LS_HELP.trimEnd());
        return 0;
      }

      if (rest.length > 0) {
        console.error(`pkgx-misc: unknown option for ls: ${rest[0]}`);
        console.error(LS_HELP.trimEnd());
        return 1;
      }

      return await runLs();
    }
    case "outdated": {
      if (rest.includes("-h") || rest.includes("--help")) {
        console.log("Usage: pkgx-misc outdated");
        return 0;
      }
      return await runOutdated();
    }
    case "upgrade": {
      if (rest.includes("-h") || rest.includes("--help")) {
        console.log(UPGRADE_HELP.trimEnd());
        return 0;
      }

      const unknown = rest.filter((arg) => arg !== "-i" && arg !== "--interactive");
      if (unknown.length > 0) {
        console.error(`pkgx-misc: unknown option for upgrade: ${unknown[0]}`);
        console.error(UPGRADE_HELP.trimEnd());
        return 1;
      }

      const interactive = rest.includes("-i") || rest.includes("--interactive");
      return await runUpgrade({ interactive });
    }
    case "prune": {
      if (rest.includes("-h") || rest.includes("--help")) {
        console.log(PRUNE_HELP.trimEnd());
        return 0;
      }

      const unknown = rest.filter(
        (arg) =>
          arg !== "-i" &&
          arg !== "--interactive" &&
          arg !== "-d" &&
          arg !== "--dry-run" &&
          arg !== "--allow-prerelease",
      );
      if (unknown.length > 0) {
        console.error(`pkgx-misc: unknown option for prune: ${unknown[0]}`);
        console.error(PRUNE_HELP.trimEnd());
        return 1;
      }

      return await runPrune({
        interactive: rest.includes("-i") || rest.includes("--interactive"),
        dryRun: rest.includes("-d") || rest.includes("--dry-run"),
        allowPrerelease: rest.includes("--allow-prerelease"),
      });
    }
    default:
      console.error(`pkgx-misc: unknown command: ${command}`);
      console.error(HELP.trimEnd());
      return 1;
  }
}

process.exit(await main(Bun.argv.slice(2)));

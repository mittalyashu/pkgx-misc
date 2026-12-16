#!/usr/bin/env -S pkgx bun

import { runOutdated } from "./commands/outdated.ts";
import { runUpgrade } from "./commands/upgrade.ts";
import pkg from "../package.json";

const HELP = `Usage: pkgx-misc <command>

Commands:
  outdated    List installed packages with a newer version available
  upgrade     Upgrade installed packages to their latest versions

Options:
  -h, --help     Show help
  -v, --version  Show version
`;

const UPGRADE_HELP = `Usage: pkgx-misc upgrade [options]

Upgrade installed packages that have a newer version available.

Options:
  -i, --interactive  Select packages to upgrade interactively
  -h, --help         Show help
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
    default:
      console.error(`pkgx-misc: unknown command: ${command}`);
      console.error(HELP.trimEnd());
      return 1;
  }
}

process.exit(await main(Bun.argv.slice(2)));

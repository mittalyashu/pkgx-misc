#!/usr/bin/env -S pkgx bun

import { runOutdated } from "./commands/outdated.ts";
import pkg from "../package.json";

const HELP = `Usage: pkgx-misc <command>

Commands:
  outdated    List installed packages with a newer version available

Options:
  -h, --help     Show help
  -v, --version  Show version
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
    default:
      console.error(`pkgx-misc: unknown command: ${command}`);
      console.error(HELP.trimEnd());
      return 1;
  }
}

process.exit(await main(Bun.argv.slice(2)));

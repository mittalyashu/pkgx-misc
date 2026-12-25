<div align="center">

# pkgx-misc

**The housekeeping commands for [pkgx](https://pkgx.dev).**

`pkgx` makes it easy to *run* your tools; `pkgx-misc` keeps them current. It adds the
commands every package manager eventually needs:
**`ls`**, **`outdated`**, **`upgrade`**, **`prune`**, and **`remove`**. One small binary, no config, no ceremony.

[![npm version](https://img.shields.io/npm/v/pkgx-misc.svg)](https://www.npmjs.com/package/pkgx-misc)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Platforms](https://img.shields.io/badge/platforms-macOS%20%C2%B7%20Linux%20%C2%B7%20Windows-000)](#install)

[Install](#install) · [The commands](#the-commands) · [A tour](#a-tour) · [Development](#development)

</div>

## The problem

You reach for a tool once, `pkgx` runs it, and life is good. Six months later you have
forty stale binaries in your cellar, three versions of `node` side by side, and no way
to know which of them are outdated.

`pkgx-misc` is the missing maintenance half:

- **`ls`** — see every version installed in the cellar.
- **`outdated`** — see everything you have that's behind, in one table.
- **`upgrade`** — pull every outdated package to its latest version.
- **`prune`** — delete the old versions that pile up, and repair the version
  aliases (`v*`, `v20`, …) while it's at it.
- **`remove`** — remove a project entirely, every version and alias, and reclaim
  its cellar space.

No shell scripts, no `for pkg in $(pkgx ls)` incantations. Just five commands that do
one thing each.

## The commands

| Command | What it does | Options |
|---|---|---|
| `pkgx-misc ls` | Lists every installed version of each package (`PROJECT VERSION`) | — |
| `pkgx-misc outdated` | Lists installed packages with a newer version available (`PROJECT CURRENT LATEST`) | — |
| `pkgx-misc upgrade` | Upgrades every outdated package to its latest version | `-i, --interactive` |
| `pkgx-misc prune` | Removes old installed versions, keeping each project's newest, and repairs version aliases | `-i, --interactive`, `-d, --dry-run`, `--allow-prerelease` |
| `pkgx-misc remove <project>...` | Removes every installed version and version alias of the given projects | `-i, --interactive`, `-d, --dry-run` |

That's the whole surface. If a feature isn't here, it's on the [issue tracker](https://github.com/mittalyashu/pkgx-misc/issues).

## A tour

### See what's installed

```sh
pkgx-misc ls
```

```text
PROJECT                 VERSION
bun                     1.2.4
github.com/nodejs/node  20.11.0
github.com/nodejs/node  22.3.0
shellcheck              0.9.0
```

Every version still in the cellar, old and new. Version aliases (`v*`, `v20`, …)
are not listed — only the real installs.

### See what's stale

```sh
pkgx-misc outdated
```

```text
PROJECT  CURRENT  LATEST
bun     1.1.30   1.2.4
node    20.11.0  22.3.0
shellcheck  0.9.0  0.10.0
```

A plain table, easy to pipe, easy to read at a glance.

### Upgrade everything — or pick your battles

```sh
pkgx-misc upgrade                # everything outdated, in one go
pkgx-misc upgrade --interactive  # choose, package by package
```

Interactive mode is a checkbox list in your terminal: `↑/↓` move, `space` toggle,
`a` all, `enter` confirm, `q` cancel. Upgrade the security-critical stuff now and the
rest whenever — your call, per package.

### Prune the graveyard

Every time a package upgrades, the old version stays in the cellar. `prune` cleans it up:

```sh
pkgx-misc prune --dry-run   # show what would go, delete nothing
pkgx-misc prune              # actually do it
pkgx-misc prune --interactive
```

It keeps each project's **newest** version — and if that newest is a prerelease, it
also keeps the newest *stable* one, so you're never left with only a beta. (Want the
prerelease policy your way? `--allow-prerelease`.) Version aliases (`v*`, `v<major>`,
`v<major>.<minor>`) are updated to point at what remains, so `pkgx use node@v20`
keeps working.

### Remove a project entirely

`prune` keeps the newest version. When you want the whole project gone from the
cellar:

```sh
pkgx-misc remove node --dry-run  # show what would go, delete nothing
pkgx-misc remove node            # remove every version and alias
pkgx-misc remove github.com/foo/bar
pkgx-misc remove --interactive   # pick projects from your cellar
```

Nested projects such as `github.com/foo/bar` work too. Empty parent directories are
cleaned up, while parents holding other projects are left alone.

## Install

```sh
npm install --global pkgx-misc
```

The npm package installs a **prebuilt binary for your platform** — no compile step, no
runtime dependencies. Built binaries ship for macOS (arm64/x64), Linux (arm64/x64), and
Windows (x64).

Requirements:

- **[pkgx](https://pkgx.dev)** in your `PATH` (needed for `upgrade`; `ls`, `outdated`,
  `prune`, and `remove` read the cellar directly).
- That's it.

## Development

Bun is required for development and building.

```sh
bun install
bun test
bun run lint
bun run typecheck
bun run build -- --current
```

To verify what would be packed into the npm package:

```sh
bun pm pack --dry-run
```

### Publishing

The npm package is distributed as a small launcher plus one optional dependency per
platform containing the compiled Bun binary. Publish all platform packages before the
main package:

```sh
bun run publish:npm -- --dry-run
bun run publish:npm
```

Publishing also runs automatically on `v*` tag pushes through
[`.github/workflows/publish.yml`](.github/workflows/publish.yml). The tag must match
the `package.json` version (for example `v0.0.1`). The workflow authenticates with
npm's [trusted publishing](https://docs.npmjs.com/trusted-publishers) (GitHub Actions
OIDC), so no npm token is stored in the repository.
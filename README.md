# pkgx-misc

A small companion CLI for [pkgx](https://pkgx.dev) with `outdated` and `upgrade` commands.

## Installation

```sh
npm install --global pkgx-misc
```

The npm package installs the prebuilt binary for your platform. The `upgrade`
command requires `pkgx` to be available in your `PATH`.

## Usage

```text
Usage: pkgx-misc <command>

Commands:
  outdated    List installed packages with a newer version available
  upgrade     Upgrade installed packages to their latest versions

Options:
  -h, --help     Show help
  -v, --version  Show version
```

### Upgrade interactively

```sh
pkgx-misc upgrade --interactive
```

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

The npm package is distributed as a small launcher plus one optional dependency
per platform containing the compiled Bun binary. Publish all platform packages
before the main package:

```sh
bun run publish:npm -- --dry-run
bun run publish:npm
```

Publishing also runs automatically on `v*` tag pushes through
`.github/workflows/publish.yml`. The tag must match the `package.json` version
(for example `v0.0.1`). The workflow authenticates with npm's
[trusted publishing](https://docs.npmjs.com/trusted-publishers) (GitHub Actions
OIDC), so no npm token is stored in the repository.

## License

MIT

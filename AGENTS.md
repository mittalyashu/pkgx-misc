## Scope

Only two pkgx commands are in scope:

1. `upgrade` — Ensures the latest version of all installed pkgx packages are installed. Older versions are not removed (see mash prune).
2. `outdated` — Lists all installed pkgx packages that are outdated.

## Tooling

- Linting and formatting: OXC
- CLI runtime/build: Bun

## Publishing

- The CLI will later be published to the npm registry.
- Publishing to npm is not a priority right now.

## Rules

Do not change anything (comments, labels, pull requests, posts anywhere but here) until the owner says so. Start by reading and reporting only.

Bun is not installed globally, so use `pkgx bun`.
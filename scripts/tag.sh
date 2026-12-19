#!/usr/bin/env bash
# Create a local annotated Git tag whose message is a compare link from the
# most recent tag (or, on a fresh repository with no tags, from the root
# commit SHA) to the new tag.
#
# The tag is NOT pushed by default. Pushing happens only when --push is
# passed explicitly, or when the user confirms at the interactive prompt
# (stdin is a terminal). Even then, only the new tag is pushed
# (`git push origin <tag>`), never every tag (`git push --tag`).
set -eu
# pipefail is not POSIX; enable it where the shell supports it
set -o pipefail 2>/dev/null || true

usage() {
  echo "Usage: $0 <new-tag> [--push] [--dry-run]" >&2
  echo "  <new-tag>   Tag to create, e.g. v0.0.2 (created locally only by default)" >&2
  echo "  --push      Also push only this tag to origin (explicit opt-in)" >&2
  echo "  --dry-run   Print the tag/message that would be created, create nothing" >&2
}

NEW_TAG=""
PUSH=0
DRY_RUN=0
for arg in "$@"; do
  case "$arg" in
    --push) PUSH=1 ;;
    --dry-run) DRY_RUN=1 ;;
    -h | --help) usage; exit 0 ;;
    -*) echo "error: unknown option: $arg" >&2; usage; exit 2 ;;
    *)
      if [ -n "$NEW_TAG" ]; then
        echo "error: unexpected extra argument: $arg" >&2; usage; exit 2
      fi
      NEW_TAG="$arg"
      ;;
  esac
done

if [ -z "$NEW_TAG" ]; then
  echo "error: a new tag name is required" >&2
  usage
  exit 2
fi

if ! git rev-parse --git-dir >/dev/null 2>&1; then
  echo "error: not a git repository" >&2
  exit 1
fi

if ! git rev-parse --verify HEAD >/dev/null 2>&1; then
  echo "error: no commits yet — nothing to tag" >&2
  exit 1
fi

if ! git check-ref-format "refs/tags/$NEW_TAG" 2>/dev/null; then
  echo "error: invalid tag name: $NEW_TAG" >&2
  exit 1
fi
but
if git rev-parse -q --verify "refs/tags/$NEW_TAG" >/dev/null; then
  echo "error: tag '$NEW_TAG' already exists; refusing to overwrite it" >&2
  exit 1
fi

REMOTE_URL=$(git remote get-url origin 2>/dev/null || true)

if [ "$PUSH" -eq 1 ] && [ -z "$REMOTE_URL" ]; then
  echo "error: --push given but no 'origin' remote is configured" >&2
  exit 1
fi

# Base ref for the compare message:
#   1. most recent tag reachable from HEAD, else
#   2. latest tag in the repository, else
#   3. (fresh repository, no tags at all) the root commit SHA.
if RECENT_TAG=$(git describe --tags --abbrev=0 2>/dev/null); then
  BASE_REF="$RECENT_TAG"
  echo "recent tag: $RECENT_TAG"
elif [ -n "$(git tag -l)" ]; then
  BASE_REF=$(git tag --sort=-creatordate | head -n 1)
  echo "recent tag: $BASE_REF (latest tag, not reachable from HEAD)"
else
  BASE_REF=$(git rev-list --max-parents=0 HEAD | head -n 1)
  echo "recent tag: none (fresh repository)"
  echo "root commit: $BASE_REF"
fi

echo "remote url: ${REMOTE_URL:-none}"

# Derive the GitHub web URL from origin (SSH or HTTPS) so the compare link
# points at this repository. For any other remote (or none), fall back to a
# plain "<base>...<new-tag>" message instead of guessing a web URL.
WEB_BASE=""
if [ -n "$REMOTE_URL" ]; then
  remote_path=""
  case "$REMOTE_URL" in
    git@github.com:*) remote_path="${REMOTE_URL#git@github.com:}" ;;
    ssh://git@github.com/*) remote_path="${REMOTE_URL#ssh://git@github.com/}" ;;
    https://github.com/*) remote_path="${REMOTE_URL#https://github.com/}" ;;
    git://github.com/*) remote_path="${REMOTE_URL#git://github.com/}" ;;
  esac
  if [ -n "$remote_path" ]; then
    remote_path="${remote_path%.git}"
    remote_path="${remote_path%/}"
    WEB_BASE="https://github.com/$remote_path"
  fi
fi

if [ -n "$WEB_BASE" ]; then
  MESSAGE="$WEB_BASE/compare/$BASE_REF...$NEW_TAG"
else
  MESSAGE="$BASE_REF...$NEW_TAG"
fi

echo "new tag: $NEW_TAG"
echo "tag message: $MESSAGE"

if [ "$DRY_RUN" -eq 1 ]; then
  echo "dry run: would run: git tag -a \"$NEW_TAG\" -m \"$MESSAGE\""
  if [ "$PUSH" -eq 1 ]; then
    echo "dry run: would push only this tag: git push origin \"$NEW_TAG\""
  fi
  exit 0
fi

git tag -a "$NEW_TAG" -m "$MESSAGE"
echo "Tag created locally: $NEW_TAG"

if [ "$PUSH" -eq 1 ]; then
  git push origin "$NEW_TAG"
  echo "Tag pushed to remote: $NEW_TAG"
  exit 0
fi

# Default: do not push. Only ask when a human can answer (terminal stdin);
# agents and scripts get the local-only result without blocking on a prompt.
if [ -t 0 ] && [ -n "$REMOTE_URL" ]; then
  printf '%s\n' "Push tag '$NEW_TAG' to remote origin? [y/N] " >&2
  read -r reply || true
  case "${reply:-}" in
    y | Y | yes | Yes | YES)
      git push origin "$NEW_TAG"
      echo "Tag pushed to remote: $NEW_TAG"
      ;;
    *)
      echo "Not pushed. Push it later with: git push origin $NEW_TAG"
      ;;
  esac
elif [ -n "$REMOTE_URL" ]; then
  echo "Not pushed. Push it later with: git push origin $NEW_TAG"
else
  echo "No 'origin' remote configured; tag exists only locally."
fi

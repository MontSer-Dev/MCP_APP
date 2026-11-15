#!/usr/bin/env bash
# Git inside the dev container through a one-way channel (review finding R1-git-dir-host-escape).
# The host repository (.git on Windows) is mounted read-only at /host-git and is never written from
# the container, so nothing here can plant hooks or config that Git on Windows would execute.
# The container keeps its own git directory in the "repo-git" volume, mounted at /workspace/.git.
# Commits leave the container only as a bundle file (pure data: no hooks, no config).
#
# Usage, inside the container from /workspace:
#   bash scripts/dev/git-contenedor.sh init     # first time, or after recreating the repo-git volume
#   bash scripts/dev/git-contenedor.sh sync     # after the owner imported a delivery on Windows
#   bash scripts/dev/git-contenedor.sh deliver  # write .bundles/entrega.bundle for the owner
set -euo pipefail

HOST_GIT=/host-git
BUNDLE_DIR=/workspace/.bundles
BUNDLE="$BUNDLE_DIR/entrega.bundle"

fail() { echo "ERROR: $*" >&2; exit 1; }

ensure_safe_directories() {
  # Both paths are owned by the host user, not by "node"; trust exactly these two, nothing else.
  for dir in /workspace "$HOST_GIT"; do
    git config --global --get-all safe.directory 2>/dev/null | grep -qx "$dir" \
      || git config --global --add safe.directory "$dir"
  done
}

cmd_init() {
  [ -d .git/objects ] && fail "the container git directory is already initialized"
  local branch
  branch=$(git --git-dir="$HOST_GIT" symbolic-ref --short HEAD)
  git init --quiet --initial-branch="$branch"
  # Files mounted from Windows look executable here; ignore the mode bit, as Git on Windows does.
  git config core.fileMode false
  # Pre-commit gate (T5): Git runs .githooks/pre-commit directly; the folder is read-only in the container.
  git config core.hooksPath .githooks
  git remote add host "$HOST_GIT"
  git fetch --quiet host
  # Point the branch at the host commit without touching the working tree, which already holds it.
  git reset --quiet "host/$branch"
  echo "Initialized on branch $branch from the host repository."
  git status --short
}

cmd_sync() {
  git fetch --quiet host
  git status --short --branch
}

cmd_deliver() {
  git fetch --quiet host
  local branch count
  branch=$(git symbolic-ref --short HEAD)
  [ -z "$(git status --porcelain)" ] || fail "commit or discard pending changes before delivering"
  count=$(git rev-list --count "$branch" --not --remotes=host)
  [ "$count" -gt 0 ] || fail "nothing to deliver: the host already has every commit of $branch"
  mkdir -p "$BUNDLE_DIR"
  git bundle create --quiet "$BUNDLE" "$branch" --not --remotes=host
  git bundle verify --quiet "$BUNDLE"
  echo "Delivery ready: .bundles/entrega.bundle ($count commit(s) on $branch)."
  echo "On Windows, follow .devcontainer/README.md, section 'Entregar commits'."
}

cd /workspace
ensure_safe_directories
case "${1:-}" in
  init) cmd_init ;;
  sync) cmd_sync ;;
  deliver) cmd_deliver ;;
  *) fail "usage: bash scripts/dev/git-contenedor.sh init|sync|deliver" ;;
esac

#!/bin/sh
# Point this clone at the versioned hooks. Run once per clone: scripts/install-git-hooks.sh
set -e
root=$(git rev-parse --show-toplevel)
git -C "$root" config core.hooksPath .githooks
echo "core.hooksPath = $(git -C "$root" config core.hooksPath) in $root"

#!/usr/bin/env bash
# Put the collector's real jobs feed where build:site can see it.
# The static fixture is gone from the source tree and scripts/jobs-guard.mjs is the
# first step of build:site, so a build with no feed refuses instead of shipping a snapshot.
# The collector writes jobs/index.json on main; the deploy tree is a checkout of main.
set -euo pipefail
DEPLOY_TREE=${1:-/downloads/ng-final}
SRC_TREE=${2:-/downloads/block}
git -C "$DEPLOY_TREE" fetch origin --quiet
mkdir -p "$SRC_TREE/public/jobs"
git -C "$DEPLOY_TREE" show origin/main:jobs/index.json > "$SRC_TREE/public/jobs/index.json"
cd "$SRC_TREE"
node scripts/jobs-guard.mjs

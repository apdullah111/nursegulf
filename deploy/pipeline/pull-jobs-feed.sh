#!/usr/bin/env bash
# Put the collector's real jobs feed where build:site can see it.
# The static fixture is gone from the source tree and scripts/jobs-guard.mjs is the
# first step of build:site, so a build with no feed refuses instead of shipping a snapshot.
# The collector writes the feed on main; the deploy tree is a checkout of main.
#
# The feed is a directory, not a file. This used to carry jobs/index.json alone, so the build tree
# ended up with an index from one generation and the twenty per-country files from another; the
# freshness gate refused the build (16 Dec) and the mixed tree never published. Carry the whole
# public/jobs from one commit, delete country files that commit does not carry, and refuse if the
# stamps disagree - a carry that cannot produce a consistent tree must fail here, not three steps
# later in someone else's gate.
set -euo pipefail
DEPLOY_TREE=${1:-/downloads/ng-final}
SRC_TREE=${2:-/downloads/block}
REF=${3:-origin/main}
git -C "$DEPLOY_TREE" fetch origin --quiet
mkdir -p "$SRC_TREE/public/jobs/countries"

for f in index.json manifest.json; do
  git -C "$DEPLOY_TREE" show "$REF:jobs/$f" > "$SRC_TREE/public/jobs/$f"
done

# The country files this commit carries, and nothing else: a country that left the feed must not
# linger in the build tree from an older generation.
wanted=$(git -C "$DEPLOY_TREE" ls-tree --name-only "$REF:jobs/countries" 2>/dev/null || true)
[ -n "$wanted" ] || { echo "JOBS PULL FAILED: $REF carries no jobs/countries" >&2; exit 1; }
for path in $wanted; do
  git -C "$DEPLOY_TREE" show "$REF:jobs/countries/$path" > "$SRC_TREE/public/jobs/countries/$path"
done
for f in "$SRC_TREE"/public/jobs/countries/*.json; do
  [ -e "$f" ] || continue
  b=$(basename "$f")
  printf '%s\n' "$wanted" | grep -qx "$b" || { rm -f "$f"; echo "jobs: removed $b from the build tree (not in $REF)"; }
done

# One generation, proved rather than assumed.
python3 - "$SRC_TREE/public/jobs" <<'PY'
import json, os, sys
base = sys.argv[1]
idx = json.load(open(os.path.join(base, 'index.json')))
gen = idx.get('generated_at')
bad = []
for c in idx.get('countries') or []:
    code = c.get('code')
    p = os.path.join(base, 'countries', '%s.json' % code)
    if not os.path.exists(p):
        bad.append('%s: no country file' % code); continue
    cg = json.load(open(p)).get('generated_at')
    if cg != gen:
        bad.append('%s: country file generated %s, index generated %s' % (code, cg, gen))
if bad:
    print('JOBS PULL FAILED: the carried feed is not one generation:', file=sys.stderr)
    for b in bad:
        print('  ' + b, file=sys.stderr)
    sys.exit(1)
print('jobs: carried %s, %d countries, one generation' % (gen, len(idx.get('countries') or [])))
PY

cd "$SRC_TREE"
node scripts/jobs-guard.mjs

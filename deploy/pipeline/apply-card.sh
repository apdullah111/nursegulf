#!/bin/bash
# Apply one hospital card to both trees: the photographs, the row, and the credits.
#
# usage: apply-card.sh <photos.zip> <rows.json> [--dry]
#
# It does not build, push or publish. Stage the cards you have, build once, publish once, then
# confirm each card on the served page. Everything is checked before anything is written: a rows
# file that is not one card, a photo whose file is missing from the zip, or an id that is not in the
# bank stops the whole card and says which.
set -uo pipefail
if [ $# -lt 2 ]; then echo "usage: apply-card.sh <photos.zip> <rows.json> [--dry]" >&2; exit 2; fi
ZIP=$1
ROWS=$2
DRY=${3:-}
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

unzip -oq "$ZIP" -d "$WORK" || { echo "CARD STOPPED: the zip would not open" >&2; exit 1; }
echo "card: $(find "$WORK" -type f | wc -l) file(s) in the zip"
python3 "$(dirname "$0")/apply-card.py" "$ROWS" "$WORK" "$DRY"
exit $?

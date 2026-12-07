#!/bin/sh
# build the deploy zip from dist, never shipping the data feeds the deploy side owns
set -e
cd "$(dirname "$0")"
# one command, no manual step: sitemap, client build, prerender, 404.html
npm run build:site
cd dist
rm -f /downloads/nursegulf-build.zip
# data feeds belong to the deploy side, never to this zip: they are refreshed there every few hours
zip -qr /downloads/nursegulf-build.zip . -x 'jobs/*' -x 'scholarships/*' -x 'courses/*' -x 'events/*' -x 'diplomas/*'
echo "wrote /downloads/nursegulf-build.zip"
unzip -l /downloads/nursegulf-build.zip | tail -2

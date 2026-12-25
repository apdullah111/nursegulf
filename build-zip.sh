#!/bin/sh
# build the deploy zip from dist, never shipping the data feeds the deploy side owns
set -e
cd "$(dirname "$0")"
# a killed test run leaves headless Chrome behind, and nine of them at 75% CPU each turn a
# ten-second build into a two-minute one. Clear them before building.
leaked=$(ps -eo pid,args | grep '[p]uppeteer_dev_chrome_profile' | awk '{print $1}')
if [ -n "$leaked" ]; then
  echo "killing $(echo "$leaked" | wc -l | tr -d ' ') leaked headless Chrome process(es)"
  echo "$leaked" | xargs -r kill -9 2>/dev/null || true
  sleep 1
fi
# one command, no manual step: sitemap, client build, prerender, 404.html
npm run build:site
cd dist
rm -f /downloads/nursegulf-build.zip
# data feeds belong to the deploy side, never to this zip: they are refreshed there every few hours
# the feeds themselves belong to the deploy side, but the prerendered index.html beside them does
# not: excluding the whole directory shipped /jobs/ with no page, which is how it came to serve JSON
zip -qr /downloads/nursegulf-build.zip . -x 'jobs/*.json' -x 'scholarships/*.json' -x 'courses/*.json' -x 'events/*.json' -x 'diplomas/*.json'
echo "wrote /downloads/nursegulf-build.zip"
unzip -l /downloads/nursegulf-build.zip | tail -2

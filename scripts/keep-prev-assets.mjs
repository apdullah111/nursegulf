/* Carry the previous build's hashed chunks into this one.

   Cloudflare serves this branch as one immutable snapshot per deployment: when the new build goes
   live, the chunks the old build named are simply not there any more. A reader whose tab was open
   across the deploy, or whose HTML came from a sixty-second edge copy, then asks for a chunk that
   404s and gets an unstyled or half-built page. Keeping one build's chunks in the tree closes that
   window; the ones two builds old are dropped on the next pass, which is the point - the tree
   carries the current build plus the one before it, exactly as the github.io publisher does.

   assets-prev/ is filled by the push routine before the build, from the deployment that is live. */
import fs from 'node:fs';
import path from 'node:path';

const prev = 'assets-prev';
const dest = path.join('dist', 'assets');
if (!fs.existsSync(prev)) {
  console.log('keep-prev-assets: no assets-prev/ in the tree; nothing carried over');
  process.exit(0);
}
if (!fs.existsSync(dest)) {
  console.error('keep-prev-assets: dist/assets is missing; the vite build did not run');
  process.exit(1);
}
let kept = 0, skipped = 0;
for (const name of fs.readdirSync(prev)) {
  const from = path.join(prev, name);
  const to = path.join(dest, name);
  if (!fs.statSync(from).isFile()) continue;
  if (fs.existsSync(to)) { skipped++; continue; }
  fs.copyFileSync(from, to);
  kept++;
}
console.log(`keep-prev-assets: carried ${kept} chunk(s) forward, ${skipped} already in this build`);

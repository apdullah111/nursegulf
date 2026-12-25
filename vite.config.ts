import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { hostBase } from './scripts/host-base.mjs';
// Real paths need an absolute base: a page served at /nursegulf/pathway/snle must resolve its
// assets from /nursegulf/assets, not from a path relative to itself. The VALUE is deliberately not
// written here: the two hosts need different ones - github.io serves the site under /nursegulf/,
// Cloudflare Pages serves cf-root at the root - and a base typed into this file is a base that a
// carry between the two trees gets wrong. On 23 December 2026 exactly that broke pages.dev from
// 13:43:22Z to 13:50:16Z. scripts/host-base.mjs resolves it (SITE_BASE, then deploy/host-base, then
// '/nursegulf/') and scripts/check-base.mjs refuses a build whose page disagrees with the answer.
export default defineConfig({
  base: hostBase(),
  plugins: [react()],
  build: {
    /* The prerenderer emits one modulepreload per route, naming that route's own chunk, and it needs
       the mapping from source file to emitted file to do it. Without the manifest it would have to
       guess at hashed names, which is the kind of guess that silently stops working. */
    manifest: true,
    rollupOptions: {
      output: {
        /* React changes far less often than anything of ours, and it was the largest single thing in
           the entry chunk. Its own chunk means a returning reader re-uses it across deploys, and the
           entry carries only our code. Names are matched on the resolved path, not on a package list,
           so a transitive copy of react still lands here. */
        manualChunks(id: string) {
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'react-vendor';
          return undefined;
        },
      },
    },
  },
});

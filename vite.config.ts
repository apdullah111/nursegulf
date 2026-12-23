import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// Real paths need an absolute base: a page served at /nursegulf/pathway/snle must resolve its
// assets from /nursegulf/assets, not from a path relative to itself. Changing this one string to
// '/' is the whole custom-domain switch (see BASE_URL in scripts/sitemap.mjs and scripts/prerender.mjs).
export default defineConfig({
  base: '/nursegulf/',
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

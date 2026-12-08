import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// Real paths need an absolute base: a page served at /nursegulf/pathway/snle must resolve its
// assets from /nursegulf/assets, not from a path relative to itself. Changing this one string to
// '/' is the whole custom-domain switch (see BASE_URL in scripts/sitemap.mjs and scripts/prerender.mjs).
export default defineConfig({ base: '/nursegulf/', plugins: [react()] });

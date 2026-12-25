#!/usr/bin/env node
/* Inspect the bundle the current HTML actually imports, not any good-looking generation in assets/. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function checkBuiltSnleDialog(dist) {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const entries = [...html.matchAll(/<script\b([^>]*)>/gi)].flatMap(([, attrs]) => {
    if (!/\btype\s*=\s*(["'])module\1/i.test(attrs)) return [];
    const src = attrs.match(/\bsrc\s*=\s*(["'])(.*?)\1/i)?.[2];
    if (!src) return [];
    // The two normal builds differ only in the base prefix: /assets and /nursegulf/assets.
    const name = src.match(/^(?:\/nursegulf)?\/assets\/(index-[\w-]+\.js)$/)?.[1];
    return name ? [name] : [];
  });
  if (entries.length !== 1) throw new Error(`SNLE bundle: expected one built module entry in ${dist}/index.html, found ${entries.length}`);
  const entry = readFileSync(join(dist, 'assets', entries[0]), 'utf8');
  const names = [...new Set([...entry.matchAll(/\bimport\(\s*(["'])\.\/(SnleExam-[\w-]+\.js)\1\s*\)/g)].map(m => m[2]))];
  if (names.length !== 1) throw new Error(`SNLE bundle: ${entries[0]} imports ${names.length} distinct SNLE exam chunks; expected one`);
  const name = names[0];
  const bytes = readFileSync(join(dist, 'assets', name));
  const sha = createHash('sha256').update(bytes).digest('hex');
  const js = bytes.toString('utf8');
  if (!/(?:\binert|["']inert["'])\s*:\s*(?:""|'')/.test(js) || !js.includes('[inert]') || !js.includes('data-confirmation')) {
    throw new Error(`SNLE bundle: ${entries[0]} imports ${name} (${bytes.length} bytes, SHA-256 ${sha}) but the confirmation inert attribute and focus handling are missing`);
  }
  return { entry: entries[0], name, bytes: bytes.length, sha };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { entry, name, bytes, sha } = checkBuiltSnleDialog(process.argv[2] || 'dist');
  console.log(`SNLE bundle: ${entry} imports ${name}, ${bytes} bytes, SHA-256 ${sha}, inert confirmation handling present`);
}

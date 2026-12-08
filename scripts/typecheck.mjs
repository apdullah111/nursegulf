/* A type is only a contract if something fails when it is broken. `vite build` strips types
   without checking them, so a record that violates its own declared shape used to build fine.
   This prints one line per error - file, line, column, message - and exits non-zero, so a
   failure names the field instead of burying it in a wall of TypeScript. */
import { execSync } from 'node:child_process';

const project = process.argv[2] || 'tsconfig.sim.json';
let out = '';
let failed = false;
try {
  out = execSync(`npx tsc -p ${project} --pretty false`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
} catch (e) {
  failed = true;
  out = (e.stdout || '') + (e.stderr || '');
}

const errors = out
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => /: error TS\d+:/.test(l))
  .map((l) => {
    const m = l.match(/^(.*?)\((\d+),(\d+)\): error (TS\d+): (.*)$/);
    if (!m) return l;
    const [, file, line, col, code, msg] = m;
    return `${file}:${line}:${col}  ${msg}  [${code}]`;
  });

if (!errors.length && !failed) {
  console.log('typecheck: clean (' + project + ')');
  process.exit(0);
}
console.error('typecheck FAILED (' + project + '), ' + errors.length + ' error(s):');
for (const e of errors.slice(0, 25)) console.error('  ' + e);
if (errors.length > 25) console.error('  ... and ' + (errors.length - 25) + ' more');
process.exit(1);

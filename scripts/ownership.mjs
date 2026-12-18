#!/usr/bin/env node
/**
 * ownership.mjs - the one reader of deploy/ownership.txt.
 *
 * Both publishers ask this file the same questions, so a direction cannot be written in one reader
 * and missed in the other. On 15 December exactly that happened: forms/manifest.json was marked
 * main-only in one of the two collector lists that preceded this file and left unmarked in the other,
 * and the publish stopped twice on a comparison of identical bytes.
 *
 *   node scripts/ownership.mjs --paths carry            every path with the carry role
 *   node scripts/ownership.mjs --paths carry?           the optional carries only
 *   node scripts/ownership.mjs --paths protect          every path with the protect role
 *   node scripts/ownership.mjs --paths main             every path whose direction is main
 *   node scripts/ownership.mjs --paths dir              every path marked as a directory rule
 *   node scripts/ownership.mjs --direction <path>       main | source for one path
 *   node scripts/ownership.mjs --has <path> <role>      exit 0 if the path has that role
 *
 * Directory rules are printed without their trailing slash and with `/*` appended, which is the form
 * rsync's --exclude and a bash prefix match both want.
 */
import fs from 'node:fs';

const FILE = 'deploy/ownership.txt';

export function read(file = FILE) {
  const rows = [];
  for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const [path, direction, roleText] = line.split(/\s+/);
    if (!path || !direction || !roleText) continue;
    const roles = roleText.split(',').filter(Boolean);
    rows.push({
      path,
      direction,
      roles,
      dir: roles.includes('dir'),
      optional: roles.some((r) => r.endsWith('?')),
    });
  }
  return rows;
}

const has = (row, role) => {
  if (role === 'main' || role === 'source') return row.direction === role;
  if (role === 'carry?') return row.roles.some((r) => r === 'carry?');
  if (role === 'carry!') return row.roles.some((r) => r === 'carry!');
  // protect-plain: protect rows that are NOT always-taken. The publishers need the two sets apart,
  // because a carry! path is taken unconditionally and a plain one is compared first.
  if (role === 'protect-plain') {
    return row.roles.some((r) => r === 'protect') && !row.roles.includes('carry!');
  }
  if (role === 'dir') return row.dir;
  return row.roles.some((r) => r === role || r === role + '?' || r === role + '!');
};

const main = () => {
  const argv = process.argv.slice(2);
  const i = argv.indexOf('--paths');
  if (i >= 0) {
    const role = argv[i + 1];
    const rows = read();
    for (const row of rows) {
      if (!has(row, role)) continue;
      console.log(row.dir ? row.path + '/*' : row.path);
    }
    return;
  }
  // --carry-entries: the carry list in the shape carry-collector-owned.sh has always consumed it -
  // ! for always-taken, ? for optional, a bare path otherwise. Emitted from the roles, so that
  // script's loop does not change and the direction still lives in one file.
  if (argv.includes('--carry-entries')) {
    for (const row of read()) {
      if (row.roles.includes('carry!')) console.log('!' + row.path);
      else if (row.roles.some((r) => r === 'carry?')) console.log('?' + row.path);
      else if (row.roles.includes('carry')) console.log(row.path);
    }
    return;
  }
  const d = argv.indexOf('--direction');
  if (d >= 0) {
    const want = argv[d + 1];
    const row = read().find((r) => r.path === want);
    if (!row) { console.error(`ownership: ${want} is not in ${FILE}`); process.exit(2); }
    console.log(row.direction);
    return;
  }
  // --check: rows that name a mechanism which cannot reach the path.
  //
  // A `dir` row becomes rsync's `--exclude=<dir>/`, and rsync matches a directory NAME at any depth.
  // So `documents protect,dir` also excludes public/documents/, and a `mirror` row for a file under
  // it names the sync step as its carrier while the sync step is excluding it. On 18 December that was
  // true of documents/build.py and public/documents/build.py for three days, and of
  // public/scholarships/refresh.py, whose declared winner is a path that does not exist on main at
  // all - and nothing noticed, because the only reader asked for roles and never for whether the role
  // could act. `carry-script` is the answer for a path the publisher carries in an explicit block.
  //
  // A diagnostic, not a gate: it reports, and exits non-zero only when asked to with --strict.
  if (argv.includes('--check')) {
    const rows = read();
    const dirs = rows.filter((r) => r.dir).map((r) => r.path);
    // Which paths the publisher carries in an EXPLICIT block. This is read from the publisher itself
    // rather than from a role in this file, because a role is a claim and the block is the mechanism:
    // on 18 December the first version of this check wanted a `carry-script` role, and the build's own
    // check-ownership.mjs refused it for naming a role no publisher consumes - correctly, since the
    // role would have been a comment wearing a field's clothes. A `for f in a b c; do` loop in
    // publish-cfroot.sh is the thing that actually copies those files and stops on a mismatch.
    let explicitCarry = [];
    try {
      const pub = fs.readFileSync('deploy/publishers/publish-cfroot.sh', 'utf8');
      for (const m of pub.matchAll(/^for f in ([^;]+); do$/gm)) {
        explicitCarry = explicitCarry.concat(m[1].trim().split(/\s+/));
      }
    } catch { /* the publisher is not in this tree; nothing to exempt */ }
    const carriedByScript = (p) => explicitCarry.some((c) => c === p || (c.endsWith('*') && p.startsWith(c.slice(0, -1))));
    const shadowed = [];
    for (const row of rows) {
      if (row.dir) continue;
      const hit = dirs.find((d) => row.path.split('/').includes(d));
      if (!hit) continue;
      // Only a row whose carrier is the SYNC step is shadowed by a sync exclude. A row with a carry
      // role is carried by the carry step, which copies paths by name and never consults the excludes,
      // so `documents/manifest.json main carry?,protect` is true even though the dir rule excludes the
      // directory. Narrowing this to mirror-without-carry is what makes the check report the defect
      // instead of ten rows that are fine.
      const carried = row.roles.some((r) => r === 'carry' || r === 'carry!' || r === 'carry?');
      const claims = row.roles.filter((r) => r === 'mirror');
      if (!claims.length || carried) continue;
      if (carriedByScript(row.path)) continue;
      shadowed.push(`${row.path}: claims ${claims.join(',')} but the dir rule "${hit}" excludes it at any depth, and no explicit carry block in publish-cfroot.sh names it`);
    }
    for (const line of shadowed) console.log('ownership: shadowed ' + line);
    console.log(`ownership: ${shadowed.length} shadowed row(s) of ${rows.length}`);
    process.exit(argv.includes('--strict') && shadowed.length ? 1 : 0);
  }
  const h = argv.indexOf('--has');
  if (h >= 0) {
    const [want, role] = argv.slice(h + 1);
    const row = read().find((r) => r.path === want);
    process.exit(row && has(row, role) ? 0 : 1);
  }
  console.error('usage: ownership.mjs --paths <role> | --direction <path> | --has <path> <role>');
  process.exit(2);
};

main();

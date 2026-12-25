#!/usr/bin/env node
// Is NurseGulf's account backend alive, and is the key in the bundle the key the project accepts?
//
// WHY. Every instrument the deploy lane runs looks at the static site, and the site stays healthy while
// sign-in is broken: the account bundle is lazy-loaded from /auth/*.js, so nothing that checks pages or
// feeds ever touches Supabase. If the project were down or the publishable key rotated, the first anyone
// would know is a student saying he cannot sign in. This closes that blind spot with one request.
//
// WHAT IT DOES, and why it reads the key from the site rather than storing it: it fetches auth/config.js
// from each host, takes supabaseUrl and supabaseAnonKey out of it, and calls ${url}/auth/v1/settings with
// that key. A 200 means the project answers AND the key in the bundle is a key the project accepts - so
// this is a rotation check, not only a liveness ping. A stored copy of the key would pass while the
// bundle carried a dead one, which is the failure nobody would see.
//   200            the project answers and accepts the bundle's key
//   401 "Invalid API key"   the key in the bundle is not accepted: rotated, revoked, or the wrong project
//   5xx / timeout / DNS     the project is down or unreachable
// A config.js that cannot be fetched or parsed is its own failure: the site would not be able to sign
// anyone in either.
//
// The publishable key is public by design (it identifies the project; RLS protects every table), so it is
// printed only in truncated form and never treated as a secret.
//
// usage: node scripts/check-supabase.mjs [--host URL ...]
// exit 0 only when every host passes.
const hosts = (() => {
  const a = process.argv.slice(2);
  const out = [];
  for (let i = 0; i < a.length; i++) if (a[i] === '--host' && a[i + 1]) out.push(a[i + 1].replace(/\/$/, ''));
  return out.length ? out : ['https://apdullah111.github.io/nursegulf', 'https://nursegulf.pages.dev'];
})();

const bust = () => `?cb=${Date.now()}`;
let failures = 0;

for (const host of hosts) {
  let cfg;
  try {
    const r = await fetch(`${host}/auth/config.js${bust()}`, { headers: { 'cache-control': 'no-cache' } });
    if (!r.ok) throw new Error(`config.js ${r.status}`);
    const text = await r.text();
    const url = (text.match(/supabaseUrl:\s*'([^']+)'/) || [])[1];
    const key = (text.match(/supabaseAnonKey:\s*'([^']+)'/) || [])[1];
    if (!url || !key) throw new Error('config.js carries no supabaseUrl/supabaseAnonKey');
    cfg = { url: url.replace(/\/$/, ''), key };
  } catch (e) {
    console.log(`${host}: FAIL could not read the account config - ${e.message}`);
    failures++;
    continue;
  }

  const short = `${cfg.key.slice(0, 18)}...${cfg.key.slice(-4)}`;
  const started = Date.now();
  let status = 0;
  let body = '';
  let err = '';
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 15000);
    const r = await fetch(`${cfg.url}/auth/v1/settings`, {
      headers: { apikey: cfg.key, accept: 'application/json' },
      signal: ctl.signal,
    });
    clearTimeout(timer);
    status = r.status;
    body = (await r.text()).slice(0, 200);
  } catch (e) {
    err = e.name === 'AbortError' ? 'timed out after 15s' : e.message;
  }
  const ms = Date.now() - started;

  if (status === 200) {
    console.log(`${host}: pass - ${cfg.url}/auth/v1/settings 200 in ${ms}ms with key ${short}`);
  } else if (status === 401) {
    let why = '';
    try { why = JSON.parse(body).message || ''; } catch {}
    console.log(`${host}: FAIL - the key in the served bundle is not accepted (401 ${why}) for ${cfg.url}; the project is up but this key is dead, so nobody can sign in`);
    failures++;
  } else if (err) {
    console.log(`${host}: FAIL - ${cfg.url} did not answer: ${err}`);
    failures++;
  } else {
    console.log(`${host}: FAIL - ${cfg.url}/auth/v1/settings answered ${status}: ${body.slice(0, 120)}`);
    failures++;
  }
}
process.exit(failures === 0 ? 0 : 1);

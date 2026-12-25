#!/usr/bin/env node
/* NurseGulf order mail poller.
 *
 * Why this exists and not a mail provider: the site is static, so nothing on it can send mail, and
 * a provider would mean a new account, a new API key and a new silent failure. The mailbox we
 * already own (nursegulf.eg@gmail.com) already sends the signup codes, so order mail goes from the
 * same place. The trade is that the sender has to be alive: when it is not, orders sit untold and
 * the admin queue says so, which is visible and recoverable.
 *
 * Two rules, both in the database rather than in this script:
 *   - a notification is marked sent only after the mail provider accepted it, so a crash mid-send
 *     retries instead of dropping the order;
 *   - a row already marked sent is never sent again, because a duplicate order email is how the
 *     queue stops being trusted.
 *
 * The script never holds the anon key or the token in the repo. Token: NURSEGULF_POLLER_TOKEN, or
 * the file named by NURSEGULF_POLLER_TOKEN_FILE.
 *
 * The unit is the notification id, not the reference: claim one, send it, then settle it. A retry
 * after a crash can only re-claim a row that nobody is holding, and a row already settled as sent
 * cannot be claimed again, so the same message never goes out twice.
 *
 *   node scripts/order-mail-poller.mjs list
 *   node scripts/order-mail-poller.mjs claim 42
 *   node scripts/order-mail-poller.mjs mark 42 ok
 *   node scripts/order-mail-poller.mjs mark 42 fail "mailbox unavailable"
 *
 * When the mailbox is unavailable, mark it failed with the reason and stop the run: the row goes
 * back to pending, the queue shows the reason, and the next run tries again. Nothing is ever marked
 * sent on a guess.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

function config() {
  const src = readFileSync(join(root, 'public/auth/config.js'), 'utf8');
  const url = (src.match(/supabaseUrl\s*:\s*['"]([^'"]+)['"]/) || [])[1];
  const key = (src.match(/supabaseAnonKey\s*:\s*['"]([^'"]+)['"]/) || [])[1];
  if (!url || !key) throw new Error('public/auth/config.js does not name a project url and anon key');
  return { url: url.replace(/\/$/, ''), key };
}

function token() {
  if (process.env.NURSEGULF_POLLER_TOKEN) return process.env.NURSEGULF_POLLER_TOKEN.trim();
  const file = process.env.NURSEGULF_POLLER_TOKEN_FILE;
  if (!file) throw new Error('set NURSEGULF_POLLER_TOKEN or NURSEGULF_POLLER_TOKEN_FILE');
  return readFileSync(file, 'utf8').trim();
}

async function rpc(fn, body) {
  const c = config();
  const res = await fetch(c.url + '/rest/v1/rpc/' + fn, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: c.key, authorization: 'Bearer ' + c.key },
    body: JSON.stringify(body)
  });
  const text = await res.text();
  if (!res.ok) throw new Error(fn + ' refused: ' + res.status + ' ' + text.slice(0, 200));
  return text ? JSON.parse(text) : null;
}

const [what, ...rest] = process.argv.slice(2);

if (what === 'list') {
  const rows = await rpc('ng_outbox_pending', { p_token: token() });
  process.stdout.write(JSON.stringify(rows || [], null, 2) + '\n');
} else if (what === 'claim') {
  const id = Number(rest[0]);
  if (!Number.isInteger(id) || id <= 0) throw new Error('usage: claim <id>');
  const out = await rpc('ng_outbox_claim', { p_token: token(), p_id: id });
  process.stdout.write(JSON.stringify(out, null, 2) + '\n');
} else if (what === 'mark') {
  const id = Number(rest[0]);
  const ok = rest[1] === 'ok';
  const note = rest.slice(2).join(' ') || null;
  if (!Number.isInteger(id) || id <= 0 || !['ok', 'fail'].includes(rest[1])) {
    throw new Error('usage: mark <id> ok|fail [reason]');
  }
  const out = await rpc('ng_outbox_mark', { p_token: token(), p_id: id, p_ok: ok, p_note: note });
  process.stdout.write(JSON.stringify(out) + '\n');
} else {
  throw new Error('usage: list | claim <id> | mark <id> ok|fail [reason]');
}

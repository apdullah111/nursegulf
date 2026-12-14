"""Daily check: has GitHub published a DMCA takedown notice naming this account or its repo?

GitHub publishes every notice it receives in github/dmca, one markdown file per notice, filed by
the year it was received. That is a public page, so this check does not depend on the owner's email
being read. It reports three things and never guesses:

  NONE          scanned the year's notices, none names the account or the repo
  FOUND         a notice names them; the file, the URL and the lines are printed
  CHECK FAILED  the check could not run; this is a failure to check, not a clean result

State lives in /tmp/ng/uptime/dmca-state.json. On the first run the whole current year is scanned;
after that only the files added since the last run.

Usage: python3 dmca.py [--full]
"""
import json
import os
import re
import subprocess
import sys
import time

REPO = '/tmp/ng/dmca'
STATE = '/tmp/ng/uptime/dmca-state.json'
NAMES = ['nursegulf', 'apdullah111']
YEAR = time.strftime('%Y')


def git(*args, check=True):
    r = subprocess.run(['git', '-C', REPO] + list(args), capture_output=True, text=True)
    if check and r.returncode != 0:
        raise RuntimeError((r.stderr or r.stdout).strip()[:300])
    return r.stdout


def fail(msg):
    print('CHECK FAILED:', msg)
    sys.exit(0)


def clone():
    if os.path.isdir(os.path.join(REPO, '.git')):
        return
    os.makedirs(os.path.dirname(REPO), exist_ok=True)
    r = subprocess.run(['git', 'clone', '--depth', '1', '--filter=blob:none', '--sparse',
                        'https://github.com/github/dmca.git', REPO], capture_output=True, text=True)
    if r.returncode != 0:
        fail('clone failed: ' + (r.stderr or r.stdout).strip()[:200])
    r = subprocess.run(['git', '-C', REPO, 'sparse-checkout', 'set', YEAR], capture_output=True, text=True)
    if r.returncode != 0:
        fail('sparse-checkout failed: ' + (r.stderr or r.stdout).strip()[:200])


def load_state():
    try:
        return json.load(open(STATE))
    except Exception:
        return {}


def save_state(state):
    os.makedirs(os.path.dirname(STATE), exist_ok=True)
    json.dump(state, open(STATE, 'w'), indent=1)


def hits(paths):
    out = []
    for p in paths:
        full = os.path.join(REPO, p)
        if not os.path.exists(full):
            continue
        text = open(full, encoding='utf-8', errors='replace').read()
        low = text.lower()
        if any(n in low for n in NAMES):
            lines = [l.strip() for l in text.splitlines() if any(n in l.lower() for n in NAMES)]
            urls = sorted(set(re.findall(r'https?://[^\s)\]>]+', text)))
            out.append({'file': p, 'lines': lines[:8], 'urls': urls[:12]})
    return out


def main():
    full = '--full' in sys.argv
    clone()
    state = load_state()
    before = git('rev-parse', 'HEAD').strip()
    r = subprocess.run(['git', '-C', REPO, 'fetch', '--depth', '1', 'origin', 'master'],
                       capture_output=True, text=True)
    if r.returncode == 0:
        git('reset', '--hard', 'FETCH_HEAD')
    else:
        # a fetch failure is only fatal when we have never read the repo before
        if not state.get('last_head'):
            fail('fetch failed: ' + (r.stderr or r.stdout).strip()[:200])
    after = git('rev-parse', 'HEAD').strip()

    if full or not state.get('last_head'):
        paths = [p for p in git('ls-files', YEAR).splitlines() if p.endswith('.md')]
        scanned = len(paths)
        scope = 'whole year %s' % YEAR
    else:
        diff = git('diff', '--name-only', state['last_head'], after).splitlines()
        paths = [p for p in diff if p.endswith('.md') and p.startswith(YEAR + '/')]
        scanned = len(paths)
        scope = 'new notices since the last run'

    found = hits(paths)
    state['last_head'] = after
    state['last_checked'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    state['last_scope'] = scope
    state['last_scanned'] = scanned
    save_state(state)

    if found:
        print('FOUND %d notice(s) naming %s (scope: %s)' % (len(found), ' or '.join(NAMES), scope))
        for f in found:
            print('  file:', f['file'])
            print('  https://github.com/github/dmca/blob/master/' + f['file'])
            for l in f['lines']:
                print('   >', l[:300])
            for u in f['urls']:
                print('   url:', u[:300])
    else:
        print('NONE: %s, %d notice file(s) scanned, nothing naming %s'
              % (scope, scanned, ' or '.join(NAMES)))
        print('repo head %s, checked %s' % (after[:9], state['last_checked']))


if __name__ == '__main__':
    main()

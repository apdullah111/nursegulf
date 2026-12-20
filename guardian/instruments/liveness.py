#!/usr/bin/env python3
"""liveness.py - is every job that must prove it is alive still moving?

WHY THIS EXISTS, 20 Dec 2026. forms-recheck and documents-recheck stopped producing runs after
05:20Z. The floor that exists to dispatch them, floors.yml, was alive at 08:31Z: its own records say
it checked both, found them inside cadence (215 and 190 minutes against 300) and correctly declined
to dispatch. It then wrote nothing for the next one hour fifty minutes, so documents crossed its
cadence at 09:55:34Z with nothing to dispatch it. Nothing failed, because nothing was watching the
floor: hostparity reads /documents/ as n/a for want of a page stamp, and the page's /forms/ stamp
agreed with the record the whole time - a copy agreeing with its original is not evidence that
anything ran. The defect was found by a person subtracting ages in a daily pass, five hours late.

WHAT IT READS, AND WHY EACH SOURCE ANSWERS A DIFFERENT QUESTION.
  state/liveness/registry.json        what the site itself says each job's cadence and staleness
                                      are. This is the table, and it is read rather than restated:
                                      a constant in an instrument is a copy that falls behind.
  state/liveness/<job>.json           the job's own record of its last evidence - a run, a probe,
                                      or for a floor a decision. This is the only witness that the
                                      job ran, because a page stamp is the record's copy.
  .github/workflows/<workflow>.yml    the cron GitHub is actually asked to run. The registry
                                      cannot know that a slot was dropped; the cron is what makes
                                      "missed a slot" a fact rather than an impression.
  its own state file                  the monitor's own last run. A monitor whose silence is
                                      unmeasured has the floor's hole one level up, so the first
                                      line it prints is the gap since it last ran.

VERDICTS. PASS inside cadence; LATE past cadence but inside the registry's stale_after (the site's
own rule says a missed slot is not yet a failure); STALE past stale_after; MISSING no record at
all; UNREGISTERED a record in state/liveness/ that the registry does not name - the floor's shape,
and the reason this instrument exists.

EXIT CODES. 0 every job PASS or LATE and the monitor ran inside its own interval. 1 any job STALE or
MISSING, or the monitor itself silent. 3 the ref could not be verified, or a workflow's cron could
not be read - NOT-RUN, never a verdict invented from a partial read.

IT REPORTS AND NOTHING ELSE. No dispatch, no write to the repository. The floor dispatches; an
instrument that both measures and acts cannot be used to check the thing it acts on.

Usage: python3 liveness.py [repo] [--state PATH] [--self-test]
"""
import json
import re
import subprocess
import sys
from datetime import datetime, timedelta, timezone

REPO = '/tmp/guardian'
STATE = '/tmp/ng/liveness-state.json'
BRANCH = 'main'
SELF_MAX_MINUTES = 35          # the half-hourly cycle plus slack; a longer gap means the monitor was silent
REGISTRY = 'state/liveness/registry.json'
RECORD_DIR = 'state/liveness/'
# Records written by a workflow the registry does not name. The registry is the table, so an entry
# here is a statement that the registry is incomplete, not a second table: the run prints the record
# as UNREGISTERED either way, and this only supplies the cron to judge it against.
UNREGISTERED_WORKFLOW = {
    'forms-floor': 'floors.yml',
    'documents-floor': 'floors.yml',
}
EVIDENCE_FIELDS = ('last_success', 'last_probe_at', 'checked_at', 'generated_at')


def run(args):
    return subprocess.run(args, capture_output=True, text=True)


def remote_tip(repo):
    r = run(['git', '-C', repo, 'ls-remote', 'origin', 'refs/heads/%s' % BRANCH])
    if r.returncode != 0 or not r.stdout.strip():
        return None, (r.stderr.strip() or 'ls-remote returned nothing')[:140]
    return r.stdout.split()[0], None


def verified_ref(repo):
    """The branch tip, fetched and confirmed, or (None, why). Never a local ref alone."""
    remote, err = remote_tip(repo)
    if err:
        return None, err
    for _ in range(2):
        run(['git', '-C', repo, 'fetch', '--depth=1', 'origin',
             '%s:refs/remotes/origin/%s' % (BRANCH, BRANCH), '--force'])
        local = run(['git', '-C', repo, 'rev-parse', 'origin/%s' % BRANCH]).stdout.strip()
        if local == remote:
            return remote, None
    return None, 'local origin/%s %s != remote %s' % (BRANCH, (local or '?')[:8], remote[:8])


def read_text(repo, ref, path):
    r = run(['git', '-C', repo, 'show', '%s:%s' % (ref, path)])
    return r.stdout if r.returncode == 0 else None


def when(s):
    for fmt in ('%Y-%m-%dT%H:%M:%SZ', '%Y-%m-%dT%H:%M:%S+00:00', '%Y-%m-%dT%H:%M:%S.%fZ'):
        try:
            return datetime.strptime(str(s), fmt).replace(tzinfo=timezone.utc)
        except Exception:
            continue
    try:
        return datetime.fromisoformat(str(s).replace('Z', '+00:00'))
    except Exception:
        return None


def cron_minutes(spec):
    """Interval in minutes for a simple cron, or None. Handles the shapes this repo uses:
    '17 */4 * * *' (every four hours), '*/10 * * * *' (every ten minutes), '29 */5 * * *'."""
    fields = spec.split()
    if len(fields) < 5:
        return None
    minute, hour = fields[0], fields[1]
    m = re.fullmatch(r'\*/(\d+)', hour)
    if m:
        return int(m.group(1)) * 60
    m = re.fullmatch(r'\*/(\d+)', minute)
    if m and hour == '*':
        return int(m.group(1))
    if hour == '*' and minute.isdigit():
        return 60
    if hour == '*' and ',' in minute:
        # '5,15,25,35,45,55 * * * *' is every ten minutes, and it is how floors.yml is written.
        parts = [int(x) for x in minute.split(',') if x.strip().isdigit()]
        if len(parts) > 1:
            gaps = sorted(b - a for a, b in zip(parts, parts[1:]))
            if gaps and gaps[0] == gaps[-1]:
                return gaps[0]
        return None
    if hour.isdigit() and minute.isdigit() and fields[2] == '*':
        return 1440
    return None


def workflow_cron(text):
    """The first schedule cron in a workflow file, and every cron if several."""
    return re.findall(r"cron:\s*'([^']+)'", text or '')


def evidence(record, fields=EVIDENCE_FIELDS):
    """(timestamp, field) for the record's most recent sign of life, or (None, None)."""
    for f in fields:
        if record and record.get(f):
            t = when(record[f])
            if t:
                return t, f
    return None, None


def evaluate(jobs, records, crons, now, state, self_max=SELF_MAX_MINUTES):
    """Pure: rows in, (lines, exit_code) out. jobs is a list of dicts from the registry; records maps
    job name to its parsed record (or None); crons maps workflow to its interval in minutes (or None
    when unreadable). Nothing here reads the disk, so the self-test drives it directly."""
    lines, exit_code = [], 0
    silent = []
    for job in jobs:
        name = job['job']
        wf = job.get('workflow')
        cadence = job.get('cadence_minutes')
        stale = job.get('stale_after_minutes')
        if wf and wf.endswith('.yml') and crons.get(wf) is None:
            lines.append('%-34s NOT-RUN  cron unreadable for %s' % (name, wf))
            exit_code = 3
            continue
        interval = crons.get(wf) if wf and wf.endswith('.yml') else None
        t, field = evidence(records.get(name))
        if t is None:
            lines.append('%-34s MISSING  no record at %s%s.json' % (name, RECORD_DIR, name))
            exit_code = 1
            continue
        age = (now - t).total_seconds() / 60.0
        if stale is not None and age > stale:
            verdict, exit_code = 'STALE', 1
        elif cadence is not None and age > cadence:
            verdict = 'LATE'
        else:
            verdict = 'PASS'
        note = ''
        if interval is not None and cadence is not None and interval != cadence:
            # NOT a disagreement. On 19 December 522ed940f set the rule on both collector workflows -
            # "the cron is a bonus, the floor is the cadence" - so the registry's 300 is the promise and
            # the workflow cron is the backstop that keeps a sweep moving when nothing else does. Said
            # in those words here, because "cron 240 vs registry 300" reads as a conflict and the next
            # person would go looking for the wrong one to fix.
            note = '  (cron %d min backstop, registry %d min the cadence)' % (interval, cadence)
        lines.append('%-34s %-7s age %6.1f min = now %s - last %s (%s), cadence %s, stale %s%s'
                     % (name, verdict, age, now.strftime('%Y-%m-%dT%H:%M:%SZ'),
                        t.strftime('%Y-%m-%dT%H:%M:%SZ'), field, cadence, stale, note))
        if verdict in ('LATE', 'STALE'):
            silent.append(name)
    # A record nothing in the registry names is the floor's shape: it runs, it decides, and no watch
    # reads it. Judged against its workflow's cron, and always reported, because the fix is to
    # register it rather than to keep a second table here.
    for name in sorted(records):
        if any(j['job'] == name for j in jobs) or records[name] is None:
            continue
        wf = UNREGISTERED_WORKFLOW.get(name)
        # A floor's record is a decision, so the time it decided is its sign of life; its last_success
        # is the collector's, not the floor's, and reading that would hide the floor's own silence.
        t, field = evidence(records[name], ('checked_at',) + EVIDENCE_FIELDS)
        if t is None:
            lines.append('%-34s UNREGISTERED  no evidence field in its record' % name)
            continue
        age = (now - t).total_seconds() / 60.0
        interval = crons.get(wf) if wf else None
        state_word = 'UNREGISTERED'
        if interval is not None and age > interval * 2:
            state_word = 'UNREGISTERED-LATE'
            silent.append(name)
            exit_code = 1
        lines.append('%-34s %-17s age %6.1f min = now %s - last %s (%s), %s cron %s'
                     % (name, state_word, age, now.strftime('%Y-%m-%dT%H:%M:%SZ'),
                        t.strftime('%Y-%m-%dT%H:%M:%SZ'), field, wf or 'no',
                        '%d min' % interval if interval else 'unreadable'))
    # The monitor watching itself. A gap longer than its own interval means it was silent, and a
    # silent monitor reports a fresh-looking table the moment it returns.
    prev = when((state or {}).get('last_run'))
    if prev is None:
        lines.append('%-34s FIRST RUN  no previous run recorded in %s' % ('liveness (self)', state and 'state' or 'state'))
    else:
        gap = (now - prev).total_seconds() / 60.0
        if gap > self_max:
            lines.append('%-34s SELF-SILENT  gap %6.1f min = now %s - last run %s, limit %d'
                         % ('liveness (self)', gap, now.strftime('%Y-%m-%dT%H:%M:%SZ'),
                            prev.strftime('%Y-%m-%dT%H:%M:%SZ'), self_max))
            exit_code = 1
        else:
            lines.append('%-34s OK      gap %6.1f min since its last run at %s'
                         % ('liveness (self)', gap, prev.strftime('%Y-%m-%dT%H:%M:%SZ')))
    if exit_code == 0 and silent:
        exit_code = 0   # LATE alone is not a failure: the registry's stale_after is the site's own rule
    return lines, exit_code


def self_test():
    ok = True

    def check(name, got, want):
        nonlocal ok
        good = got == want
        ok = ok and good
        print('  %s %-56s want %r, got %r' % ('PASS' if good else 'FAIL', name, want, got))

    now = datetime(2026, 12, 20, 10, 21, 58, tzinfo=timezone.utc)
    jobs = [{'job': 'documents-recheck.recheck', 'workflow': 'documents-recheck.yml',
             'cadence_minutes': 300, 'stale_after_minutes': 720}]
    crons = {'documents-recheck.yml': 240}
    fresh = {'documents-recheck.recheck': {'last_probe_at': '2026-12-20T09:30:00Z'}}
    late = {'documents-recheck.recheck': {'last_probe_at': '2026-12-20T05:20:51Z'}}
    stale = {'documents-recheck.recheck': {'last_probe_at': '2026-12-19T20:00:00Z'}}
    state = {'last_run': '2026-12-20T10:00:00Z'}

    check('a fresh record passes', evaluate(jobs, fresh, crons, now, state)[1], 0)
    # 1. LATE: past cadence, inside the registry's own stale bound. The site's rule says this is not
    #    yet a failure, so the run must say LATE and not fail - the severity the report has to carry.
    lines, code = evaluate(jobs, late, crons, now, state)
    check('a late collector is LATE and does not fail', (code, lines[0].split()[1]), (0, 'LATE'))
    # 2. STALE: past the registry's stale_after. This is the failure.
    lines, code = evaluate(jobs, stale, crons, now, state)
    check('a stale collector fails', (code, lines[0].split()[1]), (1, 'STALE'))
    # 3. MISSING: the record is gone. Also a failure, never a pass.
    lines, code = evaluate(jobs, {}, crons, now, state)
    check('a missing record fails', (code, lines[0].split()[1]), (1, 'MISSING'))
    # 4. An unreadable cron is NOT-RUN, exit 3, and it does not print a verdict it could not support.
    lines, code = evaluate(jobs, fresh, {'documents-recheck.yml': None}, now, state)
    check('an unreadable cron exits 3 with no verdict',
          (code, 'NOT-RUN' in lines[0], 'PASS' in lines[0]), (3, True, False))
    # 5. The self-watch: a monitor that has not run inside its own interval says so and fails.
    lines, code = evaluate(jobs, fresh, crons, now, {'last_run': '2026-12-20T08:00:00Z'})
    check('a silent monitor fails itself',
          (code, [l for l in lines if 'SELF-SILENT' in l][:1] != []), (1, True))
    # 6. A record the registry does not name is reported, and fails when it is well past its cron -
    #    this is the floor on 20 Dec, whose silence nothing else measured.
    records = dict(fresh)
    records['documents-floor'] = {'checked_at': '2026-12-20T08:31:25Z'}
    lines, code = evaluate(jobs, records, dict(crons, **{'floors.yml': 10}), now, state)
    check('an unregistered record is named', [l for l in lines if 'UNREGISTERED-LATE' in l] != [], True)
    check('and its silence fails the run', code, 1)
    # 7. It never dispatches: the module has no dispatch path at all, asserted on the source.
    # It reports and never acts: every command this module shells out to must be git. Asserted by
    # parsing its own run() call sites, because a check that greps for a word finds itself.
    src = open(__file__).read()
    calls = re.findall(r"run\(\[([^\]]*)\]", src)
    non_git = [c.strip()[:20] for c in calls if c.strip() and not c.strip().startswith("'git'")]
    check('every shell command it runs is git', non_git, [])
    print('self-test: %s' % ('PASS' if ok else 'FAIL'))
    return 0 if ok else 1


def main(argv):
    global REPO, STATE
    args = [a for a in argv[1:] if not a.startswith('--')]
    if args:
        REPO = args[0]
    for i, a in enumerate(argv):
        if a == '--state' and i + 1 < len(argv):
            STATE = argv[i + 1]
    if '--self-test' in argv:
        return self_test()
    ref, err = verified_ref(REPO)
    if err:
        print('liveness: REFUSING - %s' % err)
        return 3
    registry = read_text(REPO, 'origin/%s' % BRANCH, REGISTRY)
    if registry is None:
        print('liveness: REFUSING - %s unreadable at %s' % (REGISTRY, ref[:8]))
        return 3
    jobs = json.loads(registry).get('jobs', [])
    listing = run(['git', '-C', REPO, 'ls-tree', '--name-only', 'origin/%s' % BRANCH, RECORD_DIR]).stdout
    names = [n.split('/')[-1][:-5] for n in listing.split() if n.endswith('.json')
             and n.split('/')[-1] not in ('registry.json',)]
    records, crons = {}, {}
    for job in jobs:
        wf = job.get('workflow')
        if wf and wf.endswith('.yml') and wf not in crons:
            text = read_text(REPO, 'origin/%s' % BRANCH, '.github/workflows/%s' % wf)
            found = workflow_cron(text)
            crons[wf] = cron_minutes(found[0]) if found else None
    for name in names:
        text = read_text(REPO, 'origin/%s' % BRANCH, RECORD_DIR + name + '.json')
        try:
            records[name] = json.loads(text) if text else None
        except Exception:
            records[name] = None
    for name in set(UNREGISTERED_WORKFLOW.values()):
        if name not in crons:
            text = read_text(REPO, 'origin/%s' % BRANCH, '.github/workflows/%s' % name)
            found = workflow_cron(text)
            crons[name] = cron_minutes(found[0]) if found else None
    now = datetime.now(timezone.utc)
    try:
        state = json.load(open(STATE))
    except Exception:
        state = {}
    print('liveness: origin/%s %s verified against ls-remote, read %s'
          % (BRANCH, ref[:8], now.strftime('%Y-%m-%dT%H:%M:%SZ')))
    lines, code = evaluate(jobs, records, crons, now, state)
    for line in lines:
        print('  ' + line)
    json.dump({'last_run': now.strftime('%Y-%m-%dT%H:%M:%SZ')}, open(STATE, 'w'))
    counts = {}
    for line in lines:
        w = line.split()[1] if len(line.split()) > 1 else '?'
        counts[w] = counts.get(w, 0) + 1
    print('liveness: %s -> exit %d' % (', '.join('%s %d' % (k, v) for k, v in sorted(counts.items())), code))
    return code


if __name__ == '__main__':
    sys.exit(main(sys.argv))

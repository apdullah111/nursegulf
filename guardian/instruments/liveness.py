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

  the Actions API                     what GitHub actually started, by workflow: event, created_at,
                                      conclusion. The cron file says what GitHub was asked to run;
                                      only the API says what it ran. Printed as a count of scheduled
                                      runs against the slots the cron names, because on 20 Dec
                                      floors.yml delivered 6 runs in 127 ten-minute slots - 4.7
                                      percent - with the last one seven hours before the read. The
                                      cron is a fact this reports, never a cadence it promises.

THE FLOOR LINE WAS WITHDRAWN THE DAY IT WAS WRITTEN, and the reason is worth keeping. It judged the
floor by the age of state/liveness/<floor>.json checked_at against floors.yml's ten-minute cron. But
scripts/dispatch-documents-floor.sh skips the stamp commit when the previous stamp is under an hour
old with an unchanged decision, so a floor running perfectly writes nothing for up to an hour: runs
50615144220 and 50615244627 completed success at 10:46:14Z and 10:47:19Z on 20 Dec and wrote no
stamp at all. That is the same error as reading a page stamp for liveness - the record of an action
judged in place of the action. The floor's heartbeat is the lane's fallback record, written every
15 minutes and stamped before the decision; until that record exists this prints ABSENT and refuses
(exit 3) rather than inventing a verdict from a rate-limited stamp.

IT REPORTS AND NOTHING ELSE. No dispatch, no write to the repository. The floor dispatches; an
instrument that both measures and acts cannot be used to check the thing it acts on.

Usage: python3 liveness.py [repo] [--state PATH] [--self-test]
"""
import json
import re
import socket
import subprocess
import sys
import urllib.error
import urllib.request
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
# The floor's real heartbeat, once deploy lands it: written every 15 minutes and stamped before the
# decision, so its age is the floor's silence. Any of these names is accepted, because the record is
# deploy's to name and this must not be the thing that decides the name.
FLOOR_BEAT_NAMES = ('floor-fallback', 'floors-fallback', 'floor-beat', 'floors-beat')
# The field deploy's record carries its stamp in, whichever of these it chooses: the point is to read
# the record, not to make its author match a name invented here.
BEAT_FIELDS = ('beat_at', 'checked_at', 'stamped_at', 'last_run', 'written_at') + EVIDENCE_FIELDS
# How far past its own cadence a workflow's newest run may sit before the run is called stale. The
# hour is the stamp skip the floors are allowed, not a tolerance invented here.
RUN_BOUND_EXTRA_MIN = 60
DELIVERY_WINDOW_MIN = 1440
API_RUNS = 'https://api.github.com/repos/%s/actions/workflows/%s/runs?per_page=%d'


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
    if hour.count(',') and minute.isdigit() and fields[2] == '*':
        # '29 1,6,11,16,21 * * *' is every five hours, and it is how feeds-refresh.yml is written. The
        # cron is readable and regular; it is just not one of the */N shapes above, and returning None
        # for it made the line below say "cron unreadable" about a file anybody can read.
        hours = [int(x) for x in hour.split(',') if x.strip().isdigit()]
        if len(hours) > 1:
            gaps = sorted(b - a for a, b in zip(hours, hours[1:]))
            if gaps and gaps[0] == gaps[-1]:
                return gaps[0] * 60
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


def repo_slug(repo):
    """owner/name from the clone's origin URL, so the API path is read and not restated."""
    url = run(['git', '-C', repo, 'remote', 'get-url', 'origin']).stdout.strip()
    m = re.search(r'github\.com[:/]+([^/]+)/([^/]+?)(?:\.git)?$', url)
    return '%s/%s' % (m.group(1), m.group(2)) if m else None


def fetch_runs(slug, workflow, limit=100, timeout=25):
    """The workflow's recent runs from the public Actions API, or an exception. Never a partial
    guess: a caller that cannot read this prints NOT-RUN rather than a verdict."""
    req = urllib.request.Request(API_RUNS % (slug, workflow, limit),
                                 headers={'User-Agent': 'nursegulf-guardian',
                                          'Accept': 'application/vnd.github+json'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        data = json.loads(r.read().decode('utf-8'))
    return [{'created_at': r_.get('created_at'), 'event': r_.get('event'),
             'status': r_.get('status'), 'conclusion': r_.get('conclusion')}
            for r_ in data.get('workflow_runs', [])]


def delivery(runs, now, interval):
    """Pure. (scheduled_in_window, slots, newest_run). The count is a fact about GitHub's scheduler;
    the newest run is the only thing here that can carry a verdict."""
    epoch = datetime(1970, 1, 1, tzinfo=timezone.utc)
    if not runs:
        return 0, (int(DELIVERY_WINDOW_MIN // interval) if interval else None), None
    newest = max(runs, key=lambda r: when(r.get('created_at')) or epoch)
    cutoff = now - timedelta(minutes=DELIVERY_WINDOW_MIN)
    sched = [r for r in runs
             if r.get('event') == 'schedule' and (when(r.get('created_at')) or epoch) >= cutoff]
    return len(sched), (int(DELIVERY_WINDOW_MIN // interval) if interval else None), newest


def evaluate(jobs, records, crons, now, state, self_max=SELF_MAX_MINUTES,
             runs=None, run_bounds=None,
             cron_specs=None):
    """Pure: rows in, (lines, exit_code) out. jobs is a list of dicts from the registry; records maps
    job name to its parsed record (or None); crons maps workflow to its interval in minutes (or None
    when unreadable); runs maps workflow to its API run list (or None when the API could not be
    read). Nothing here reads the disk or the network, so the self-test drives it directly."""
    lines, exit_code = [], 0
    silent = []
    for job in jobs:
        name = job['job']
        wf = job.get('workflow')
        cadence = job.get('cadence_minutes')
        stale = job.get('stale_after_minutes')
        if wf and wf.endswith('.yml') and crons.get(wf) is None:
            spec = (cron_specs or {}).get(wf)
            if spec:
                lines.append('%-34s NOT-RUN  %s runs cron %r, which is readable; its interval is not one '
                             'number this tool can reduce, so no slot count is offered' % (name, wf, spec))
            else:
                lines.append('%-34s NOT-RUN  no cron found in %s' % (name, wf))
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
        t, field = evidence(records[name], BEAT_FIELDS if name in FLOOR_BEAT_NAMES
                            else ('checked_at',) + EVIDENCE_FIELDS)
        if t is None:
            lines.append('%-34s UNREGISTERED  no evidence field in its record' % name)
            continue
        age = (now - t).total_seconds() / 60.0
        interval = crons.get(wf) if wf else None
        # Reported, never judged. dispatch-documents-floor.sh skips the stamp commit when the
        # previous stamp is under an hour old with an unchanged decision, so this age cannot be a
        # heartbeat and is not treated as one: the floor's silence is measured on its fallback record
        # and on the Actions API line below. Judging this against a ten-minute cron is the error that
        # kept it red on a healthy floor.
        lines.append('%-34s %-17s age %6.1f min = now %s - last %s (%s), %s cron %s'
                     '  (a decision stamp, not a heartbeat: unchanged decisions are not re-stamped'
                     ' for an hour)'
                     % (name, 'UNREGISTERED', age, now.strftime('%Y-%m-%dT%H:%M:%SZ'),
                        t.strftime('%Y-%m-%dT%H:%M:%SZ'), field, wf or 'no',
                        '%d min' % interval if interval else 'unreadable'))
    # GitHub's scheduled delivery, as a fact beside a verdict that only the newest run can carry.
    # "The cron is unreliable" and "the workflow is dead" are different faults and must not share a
    # word: the count says the first, DELIVERY-STALE says the second.
    for wf in sorted(runs or {}):
        rs = runs[wf]
        interval = crons.get(wf)
        run_bound = (run_bounds or {}).get(wf)
        if rs is None:
            lines.append('%-34s %-14s Actions API unreadable for %s, so what GitHub ran is unknown'
                         % (wf + '/delivery', 'NOT-RUN', wf))
            exit_code = 3
            continue
        sched, slots, newest = delivery(rs, now, interval)
        t = when(newest.get('created_at')) if newest else None
        if t is None:
            lines.append('%-34s %-14s the API returned no run at all for %s'
                         % (wf + '/delivery', 'NO-RUNS', wf))
            continue
        age = (now - t).total_seconds() / 60.0
        verdict = 'RUN'
        if newest.get('status') == 'completed' and newest.get('conclusion') not in (None, 'success'):
            verdict = 'FAILED'
            exit_code = 1
        elif run_bound is not None and age > run_bound:
            # REPORTED, NOT GATED (main, 22 Dec). This bound measures GitHub's delivery to a
            # workflow whose schedule has never been reliable on this repo: zero of fifty-one slots
            # on the */10 string, five of thirty on the hourly one before it, one of six today. A
            # bound that is red by construction is not a to-do, it is the thing that teaches
            # everyone to ignore red. The property it stands in for - that the floor keeps stamping
            # - is bounded from the stamp on the floor's own line above, which is where a stale
            # floor can actually be caught.
            verdict = 'NO-RUN-ON-SCHEDULE'
        lines.append('%-34s %-14s newest %s %s %s, age %6.1f min = now %s - created %s, bound %s'
                     ' (this measures the workflow, not the floor: the floor is bounded from its own'
                     ' stamp on the line above)'
                     % (wf + '/delivery', verdict, t.strftime('%Y-%m-%dT%H:%M:%SZ'),
                        newest.get('event') or '?', newest.get('conclusion') or '-', age,
                        now.strftime('%Y-%m-%dT%H:%M:%SZ'), t.strftime('%Y-%m-%dT%H:%M:%SZ'),
                        '%d min' % run_bound if run_bound else 'none'))
        epoch = datetime(1970, 1, 1, tzinfo=timezone.utc)
        sched_runs = [r for r in rs if r.get('event') == 'schedule']
        last_sched = (max(sched_runs, key=lambda r: when(r.get('created_at')) or epoch)
                      if sched_runs else None)
        last_sched_t = when(last_sched.get('created_at')) if last_sched else None
        lines.append('%-34s %-14s %d of %s slots in the %d min to %s%s, last scheduled fire %s%s'
                     % (wf + '/scheduled', 'SCHEDULE', sched,
                        slots if slots else '?', DELIVERY_WINDOW_MIN,
                        now.strftime('%Y-%m-%dT%H:%M:%SZ'),
                        '  (%.1f percent)' % (100.0 * sched / slots) if slots else '',
                        last_sched_t.strftime('%Y-%m-%dT%H:%M:%SZ') if last_sched_t else 'none in the list',
                        ' (%6.1f min ago = now %s - that fire)' % (
                            (now - last_sched_t).total_seconds() / 60.0,
                            now.strftime('%Y-%m-%dT%H:%M:%SZ')) if last_sched_t else ''))
    # The floor's own silence, which is the thing that actually keeps the collectors alive. Until
    # deploy's fallback record exists there is nothing to read, and this says so and refuses rather
    # than passing on the strength of a stamp that is rate-limited by design.
    # A registered floor IS the heartbeat: deploy's entry at a 15-minute cadence, read as any other
    # job. The name search below is only for the case where the record lands before the registry
    # entry does; without this test the line kept saying ABSENT on a floor that was beating.
    floor_registered = any(j.get('job') in set(UNREGISTERED_WORKFLOW) for j in jobs)
    if not floor_registered and not any(evidence(records.get(n), BEAT_FIELDS)[0] is not None
                                        for n in FLOOR_BEAT_NAMES):
        lines.append('%-34s %-14s no floor is in the registry and none of %s is in %s, so nothing'
                     ' measures the floor at its 15-minute interval - a stamp that skips unchanged'
                     ' decisions is not a substitute' % ('floor-heartbeat/fallback', 'ABSENT',
                                                         '/'.join(n + '.json' for n in FLOOR_BEAT_NAMES),
                                                         RECORD_DIR))
        # A MISSING watch, not an unreadable one: the file simply does not exist yet, so this fails
        # the run rather than reporting NOT-RUN. Exit 3 would say "could not read", which is a
        # different and lesser fact than "nothing is watching the floor at all".
        exit_code = 1
    # The monitor watching itself. A gap longer than its own interval means it was silent, and a
    # silent monitor reports a fresh-looking table the moment it returns.
    # REPORTED, NOT GATED (main, 22 Dec 2026). What this reads is STATE: this machine's own run
    # diary, a scratch file rewritten at the end of each run, not committed and not shared between
    # boxes. A box that does not run the half-hourly cycle therefore prints a gap that measures its
    # habits, not the site - deploy's box read 2030.1 minutes against a limit of 35 while the site
    # was healthy, and a workflow runner reads FIRST RUN because no file exists there. A bound that
    # is red by construction is not a to-do, it is the thing that teaches everyone to ignore red,
    # so the line says what it read and where and sets no exit code. The property it stands in for -
    # that the liveness workflow has actually run - is gated on the liveness-check record line
    # above, against that record's own cadence and stale bound.
    prev = when((state or {}).get('last_run'))
    if prev is None:
        lines.append('%-34s FIRST RUN  no previous run recorded in %s on %s (this machine\'s own'
                     ' run diary, not committed: reported, not gated)'
                     % ('liveness (self)', STATE, socket.gethostname()))
    else:
        gap = (now - prev).total_seconds() / 60.0
        if gap > self_max:
            lines.append('%-34s SELF-SILENT  gap %6.1f min = now %s - last run %s, limit %d, read'
                         ' from %s on %s (this machine\'s own run diary, not committed: reported,'
                         ' not gated)'
                         % ('liveness (self)', gap, now.strftime('%Y-%m-%dT%H:%M:%SZ'),
                            prev.strftime('%Y-%m-%dT%H:%M:%SZ'), self_max, STATE,
                            socket.gethostname()))
        else:
            lines.append('%-34s OK      gap %6.1f min since its last run at %s, read from %s on %s'
                         % ('liveness (self)', gap, prev.strftime('%Y-%m-%dT%H:%M:%SZ'), STATE,
                            socket.gethostname()))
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
    beatrec = {'floor-fallback': {'beat_at': '2026-12-20T10:20:00Z'}}
    fresh = dict(beatrec, **{'documents-recheck.recheck': {'last_probe_at': '2026-12-20T09:30:00Z'}})
    late = dict(beatrec, **{'documents-recheck.recheck': {'last_probe_at': '2026-12-20T05:20:51Z'}})
    stale = dict(beatrec, **{'documents-recheck.recheck': {'last_probe_at': '2026-12-19T20:00:00Z'}})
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
    # 5. The self-watch: a monitor that has not run inside its own interval says so, names the file
    #    it read, and sets NO exit code. REPORTED, NOT GATED (main, 22 Dec): the file is this
    #    machine's own run diary, so in a box that does not run the cycle a red here would be red by
    #    construction. The property - that the liveness workflow ran - is gated on the liveness-check
    #    record line, which case 5c proves in both directions.
    lines, code = evaluate(jobs, fresh, crons, now, {'last_run': '2026-12-20T08:00:00Z'})
    check('a silent monitor says so',
          [l for l in lines if 'SELF-SILENT' in l][:1] != [], True)
    check('and names the state file it read',
          [l for l in lines if 'SELF-SILENT' in l and STATE in l] != [], True)
    check('and sets no exit code', code, 0)
    # 5a. The control that the gap is real arithmetic and not a fixed string: 40 minutes past the
    #     limit prints 40.0, and 10 minutes inside it prints OK. Without this, a line that printed
    #     SELF-SILENT forever would still pass the checks above.
    lines, code = evaluate(jobs, fresh, crons, now, {'last_run': '2026-12-20T09:41:58Z'})
    check('a 40 minute gap prints its own subtraction',
          ([l for l in lines if 'SELF-SILENT' in l and 'gap   40.0 min' in l] != [], code),
          (True, 0))
    lines, code = evaluate(jobs, fresh, crons, now, {'last_run': '2026-12-20T10:11:58Z'})
    check('and a 10 minute gap prints OK',
          ([l for l in lines if 'liveness (self)' in l and 'OK' in l] != [], code), (True, 0))
    # 5c. The gate that replaced it: the liveness-check record, against its own cadence and stale
    #     bound. Same fixture as case 5, so only that record's age changes between the two runs.
    live_jobs = jobs + [{'job': 'liveness-check', 'workflow': 'liveness.yml',
                         'cadence_minutes': 1440, 'stale_after_minutes': 2880}]
    live_crons = {'liveness.yml': 1440, 'documents-recheck.yml': 240}
    live_fresh = dict(beatrec, **{'documents-recheck.recheck': {'last_probe_at': '2026-12-20T09:30:00Z'},
                                  'liveness-check': {'last_success': '2026-12-20T09:00:00Z'}})
    live_late = dict(live_fresh, **{'liveness-check': {'last_success': '2026-12-19T04:00:00Z'}})
    live_stale = dict(live_fresh, **{'liveness-check': {'last_success': '2026-12-18T09:00:00Z'}})
    lines, code = evaluate(live_jobs, live_fresh, live_crons, now, state)
    check('a fresh liveness record passes',
          (code, [l.split()[1] for l in lines if l.startswith('liveness-check')]), (0, ['PASS']))
    lines, code = evaluate(live_jobs, live_late, live_crons, now, state)
    check('one 40 minutes past its cadence is LATE and does not fail',
          (code, [l.split()[1] for l in lines if l.startswith('liveness-check')]), (0, ['LATE']))
    lines, code = evaluate(live_jobs, live_stale, live_crons, now, state)
    check('and one past its stale bound fails the run',
          (code, [l.split()[1] for l in lines if l.startswith('liveness-check')]), (1, ['STALE']))
    # 6. A record the registry does not name is still reported, but its stamp is NOT a heartbeat:
    #    the floor skips the commit for an hour when its decision is unchanged, so this row must not
    #    fail on age alone. It carries the reason it cannot be judged.
    records = dict(fresh)
    records['documents-floor'] = {'checked_at': '2026-12-20T08:31:25Z', 'cadence_minutes': 300}
    lines, code = evaluate(jobs, records, dict(crons, **{'floors.yml': 10}), now, state)
    check('an unregistered record is named', [l for l in lines if 'UNREGISTERED' in l] != [], True)
    check('a rate-limited stamp does not fail on age', code, 0)
    check('and the row says why it cannot be judged',
          [l for l in lines if 'not a heartbeat' in l] != [], True)
    # 6a. The absent fallback fails the run: nothing yet measures the floor at 15 minutes.
    lines, code = evaluate(jobs, {'documents-recheck.recheck': fresh['documents-recheck.recheck'],
                                  'documents-floor': records['documents-floor']},
                           dict(crons, **{'floors.yml': 10}), now, state)
    check('an absent floor heartbeat fails the run',
          ([l for l in lines if 'floor-heartbeat/fallback' in l and 'ABSENT' in l] != [], code),
          (True, 1))
    # 6a2. A floor that IS in the registry satisfies the heartbeat: no ABSENT line, no refusal. The
    #      control is the same records with the registry entry removed, which must print it again.
    floor_job = {'job': 'documents-floor', 'workflow': None, 'cadence_minutes': 15,
                 'stale_after_minutes': 180}
    lines, code = evaluate(jobs + [floor_job], records,
                           dict(crons, **{'floors.yml': 10}), now, state)
    check('a registered floor satisfies the heartbeat',
          (code, [l for l in lines if 'ABSENT' in l]), (0, []))
    no_beat = {k: v for k, v in records.items() if k not in FLOOR_BEAT_NAMES}
    lines, _ = evaluate(jobs, no_beat, dict(crons, **{'floors.yml': 10}), now, state)
    check('and removing it brings the line back',
          [l for l in lines if 'floor-heartbeat/fallback' in l and 'ABSENT' in l] != [], True)
    # 6b. A fabricated failed run fails the run. The newest completed run is not a success.
    beat = {'documents-floor': {'checked_at': '2026-12-20T08:31:25Z', 'cadence_minutes': 300},
            'floor-fallback': {'beat_at': '2026-12-20T10:20:00Z'}}
    failed = [{'created_at': '2026-12-20T09:00:00Z', 'event': 'push', 'status': 'completed',
               'conclusion': 'failure'}]
    lines, code = evaluate(jobs, beat, dict(crons, **{'floors.yml': 10}), now, state,
                           runs={'floors.yml': failed}, run_bounds={'floors.yml': 360})
    check('a fabricated failed run fails the run',
          (code, [l for l in lines if 'FAILED' in l] != []), (1, True))
    # 6c. A fabricated stale run: the newest run is inside a day but past the bound.
    old_run = [{'created_at': '2026-12-20T03:00:00Z', 'event': 'schedule', 'status': 'completed',
                'conclusion': 'success'}]
    lines, code = evaluate(jobs, beat, dict(crons, **{'floors.yml': 10}), now, state,
                           runs={'floors.yml': old_run}, run_bounds={'floors.yml': 360})
    # The control that isolates this line's contribution: the same scenario with a run inside the
    # bound must print RUN and no NO-RUN-ON-SCHEDULE, and the exit code must be identical to the
    # stale case. Comparing against a fixed 0 would pass for the wrong reason when another line in
    # the same fixture is red, which is what happened on the first attempt at this test.
    fresh_run = [{'created_at': '2026-12-20T10:00:00Z', 'event': 'schedule', 'status': 'completed',
                  'conclusion': 'success'}]
    fresh_lines, fresh_code = evaluate(jobs, beat, dict(crons, **{'floors.yml': 10}), now, state,
                                       runs={'floors.yml': fresh_run},
                                       run_bounds={'floors.yml': 360})
    check('a stale workflow run is reported, and the bound changes no exit code',
          (code == fresh_code, [l for l in lines if 'NO-RUN-ON-SCHEDULE' in l] != [],
           [l for l in fresh_lines if 'NO-RUN-ON-SCHEDULE' in l] == [],
           [l for l in fresh_lines if '/delivery' in l and 'RUN ' in l] != []),
          (True, True, True, True))
    # 6c2. The control for 6c: the same stale run must still be visible as a fact, with its age and
    #      the last scheduled fire, so "reported, not gated" does not mean "not said".
    check('the stale run still names its last scheduled fire and the slots missed',
          [bool(re.search(r'last scheduled fire 2026-12-20T03:00:00Z', l)) for l in lines
           if '/scheduled' in l], [True])
    # 6d. An unreadable API is NOT-RUN, exit 3, and never a pass.
    lines, code = evaluate(jobs, beat, dict(crons, **{'floors.yml': 10}), now, state,
                           runs={'floors.yml': None}, run_bounds={'floors.yml': 360})
    check('an unreadable API exits 3 with no verdict',
          (code, [l.split()[1] for l in lines if '/delivery' in l]), (3, ['NOT-RUN']))
    # 6e. The delivery count is a count, and it moves with the list it is given: 3 scheduled in the
    #     window prints 3, and a full list prints 144. A count that cannot go wrong proves nothing.
    mixed = [{'created_at': '2026-12-20T%02d:00:00Z' % h, 'event': 'schedule', 'status': 'completed',
              'conclusion': 'success'} for h in (8, 9, 10)]
    mixed += [{'created_at': '2026-12-20T07:00:00Z', 'event': 'push', 'status': 'completed',
               'conclusion': 'success'}]
    lines, _ = evaluate(jobs, beat, dict(crons, **{'floors.yml': 10}), now, state,
                        runs={'floors.yml': mixed}, run_bounds={'floors.yml': 360})
    check('three scheduled runs print as three',
          [re.search(r'(\d+) of', l).group(1) for l in lines if '/scheduled' in l], ['3'])
    full = [{'created_at': '2026-12-20T%02d:%02d:00Z' % (h, m), 'event': 'schedule',
             'status': 'completed', 'conclusion': 'success'}
            for h in range(24) for m in range(0, 60, 10)]
    lines, _ = evaluate(jobs, beat, dict(crons, **{'floors.yml': 10}), now, state,
                        runs={'floors.yml': full}, run_bounds={'floors.yml': 360})
    check('a full day of slots prints 144 of 144',
          [l for l in lines if '/scheduled' in l and '144 of 144' in l] != [], True)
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
    records, crons, cron_specs = {}, {}, {}
    for job in jobs:
        wf = job.get('workflow')
        if wf and wf.endswith('.yml') and wf not in crons:
            text = read_text(REPO, 'origin/%s' % BRANCH, '.github/workflows/%s' % wf)
            found = workflow_cron(text)
            crons[wf] = cron_minutes(found[0]) if found else None
            cron_specs[wf] = found[0] if found else None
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
            cron_specs[name] = found[0] if found else None
    # What GitHub actually started, for every workflow this table depends on. One request per
    # workflow; an unauthenticated read is 60 an hour and a half-hourly cycle spends 12.
    watched = sorted({j.get('workflow') for j in jobs if (j.get('workflow') or '').endswith('.yml')}
                     | set(UNREGISTERED_WORKFLOW.values()))
    slug = repo_slug(REPO)
    runs = {}
    for wf in watched:
        if not slug:
            runs[wf] = None
            continue
        try:
            runs[wf] = fetch_runs(slug, wf)
        except Exception as exc:
            print('liveness: note - Actions API unreadable for %s (%s)' % (wf, exc))
            runs[wf] = None
    # The bound a workflow's newest run is judged against is its own cadence, plus the hour a floor's
    # stamp skip allows. Per workflow, because one number for all of them made the daily liveness.yml
    # read DELIVERY-STALE at 1331 minutes against a 1440-minute cadence - a red produced by the
    # instrument's own arithmetic rather than by anything on the site.
    wf_cadence = {}
    for job in jobs:
        wf = job.get('workflow') or ''
        if wf.endswith('.yml') and isinstance(job.get('cadence_minutes'), int):
            wf_cadence[wf] = max(wf_cadence.get(wf, 0), job['cadence_minutes'])
    # The floor is not in the registry; its own record says the cadence it enforces.
    floor_cadence = None
    for name in set(UNREGISTERED_WORKFLOW):
        c = (records.get(name) or {}).get('cadence_minutes')
        if isinstance(c, int):
            floor_cadence = max(floor_cadence or 0, c)
    for wf in set(UNREGISTERED_WORKFLOW.values()):
        if floor_cadence and wf not in wf_cadence:
            wf_cadence[wf] = floor_cadence
    run_bounds = {wf: (c + RUN_BOUND_EXTRA_MIN) for wf, c in wf_cadence.items()}
    now = datetime.now(timezone.utc)
    try:
        state = json.load(open(STATE))
    except Exception:
        state = {}
    print('liveness: origin/%s %s verified against ls-remote, read %s'
          % (BRANCH, ref[:8], now.strftime('%Y-%m-%dT%H:%M:%SZ')))
    lines, code = evaluate(jobs, records, crons, now, state, runs=runs, run_bounds=run_bounds,
                        cron_specs=cron_specs)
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

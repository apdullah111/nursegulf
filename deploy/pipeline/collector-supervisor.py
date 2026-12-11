#!/usr/bin/env python3
"""Run the collectors GitHub has stopped scheduling.

The forms and documents collectors share a five-hourly cron, and both stopped being fired by the
scheduler on 10 Dec while events and scholarships kept firing: GitHub is dropping those two
schedules and nothing here can restore them. workflow_dispatch still works, so the morning build
supervises them - read each one's last scheduled success, and if a sweep is overdue by more than
twice its cadence, dispatch it by hand and say so.

Supervisor, not a fix:
  * at most one dispatch per job per build, so a genuinely broken collector is not hammered
  * a dispatch that fails, or a credential that cannot dispatch, is reported and the build carries on
  * read-only checks use the anonymous API, which needs no credential at all
"""
import json
import os
import sys
import urllib.request
from datetime import datetime, timezone

REPO = "apdullah111/nursegulf"
WORKFLOWS = [("forms-recheck.yml", 5), ("documents-recheck.yml", 5)]
STATE = "/downloads/nightly/.supervisor-state.json"


def api(path):
    req = urllib.request.Request("https://api.github.com" + path,
                                 headers={"Accept": "application/vnd.github+json",
                                          "User-Agent": "nursegulf-supervisor"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read())


def last_scheduled(path):
    try:
        runs = api("/repos/%s/actions/workflows/%s/runs?event=schedule&per_page=1" % (REPO, path))
        got = runs.get("workflow_runs") or []
        if not got:
            return None, None
        return got[0].get("created_at"), got[0].get("conclusion")
    except Exception as exc:
        return None, "unreadable (%s)" % exc


def dispatch(path, token):
    data = json.dumps({"ref": "source"}).encode()
    req = urllib.request.Request(
        "https://api.github.com/repos/%s/actions/workflows/%s/dispatches" % (REPO, path),
        data=data, method="POST",
        headers={"Accept": "application/vnd.github+json", "Authorization": "Bearer " + token,
                 "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "nursegulf-supervisor",
                 "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status in (201, 204), "HTTP %d" % r.status
    except Exception as exc:
        return False, str(exc)


def main(argv):
    want_dispatch = "--dispatch" in argv
    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN") or ""
    state = {}
    if os.path.isfile(STATE):
        try:
            state = json.load(open(STATE))
        except Exception:
            state = {}
    now = datetime.now(timezone.utc)
    lines = []
    for path, cadence in WORKFLOWS:
        stamp, conclusion = last_scheduled(path)
        if not stamp:
            lines.append("%s: no scheduled run readable (%s); nothing dispatched" % (path, conclusion))
            continue
        when = datetime.strptime(stamp, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
        hours = (now - when).total_seconds() / 3600
        overdue = hours > 2 * cadence
        line = "%s: last scheduled run %s (%s), %.1fh ago, cadence %dh, %s" % (
            path, stamp, conclusion or "unknown", hours, cadence,
            "OVERDUE" if overdue else "on time")
        if overdue and want_dispatch:
            if not token:
                line += "; no GH_TOKEN, so it was not dispatched"
            elif state.get(path) == stamp:
                line += "; already dispatched once for this stamp, not again"
            else:
                ok, why = dispatch(path, token)
                line += ("; dispatched (%s)" % why) if ok else ("; dispatch FAILED (%s)" % why)
                if ok:
                    state[path] = stamp
        lines.append(line)
    if want_dispatch:
        try:
            json.dump(state, open(STATE, "w"), indent=1)
        except Exception:
            pass
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))

#!/usr/bin/env python3
"""Tests for the NurseGulf link-health checker. No network: every page is served locally.

    python3 linkhealth/test_check.py -v

What these tests are here to prove, in the order the owner asked for them:

  * a hard failure is a strike, and two strikes remove, one does not
  * a redirect to a homepage or an index is a dead record; a redirect that still lands on
    the same record is not
  * a 200 that says "no longer available" is a dead record
  * a page that is up but no longer says the certificate is free is flagged, not removed
  * a checker error, a 429, a WAF 404 and a page with nothing in it never remove anything
"""
import importlib
import json
import os
import shutil
import socket
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILLER = ('Nursing practice, licensure and continuing education for nurses in the Gulf. '
          'This paragraph exists so the fixture pages are the size of real pages. ') * 3


def page(title, body='', extra=''):
    return (f'<!doctype html><html><head><title>{title}</title></head><body>'
            f'<h1>{title}</h1><p>{body}</p><p>{FILLER}</p>{extra}</body></html>')


class Handler(BaseHTTPRequestHandler):
    routes = {}
    hits = []

    def do_GET(self):
        Handler.hits.append(self.path)
        route = Handler.routes.get(self.path)
        if route is None:
            self.send_response(404)
            self.end_headers()
            self.wfile.write(page('Not found').encode())
            return
        status, body = route
        if isinstance(body, tuple):  # (status, location)
            self.send_response(status)
            self.send_header('Location', body[1])
            self.end_headers()
            return
        data = body.encode()
        self.send_response(status)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *a):
        pass


def start_server():
    srv = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv


def free_port():
    s = socket.socket()
    s.bind(('127.0.0.1', 0))
    port = s.getsockname()[1]
    s.close()
    return port


class Base(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = start_server()
        cls.base = f'http://127.0.0.1:{cls.srv.server_address[1]}'
        os.environ.update({
            'LINKHEALTH_HOME': tempfile.mkdtemp(prefix='lh-home-'),
            'LINKHEALTH_REPO': tempfile.mkdtemp(prefix='lh-repo-'),
            'LINKHEALTH_HOST_SPACING': '0.01',
            'LINKHEALTH_TIMEOUT': '2',
            'LINKHEALTH_ROBOTS': '0',
            'LINKHEALTH_429_RETRIES': '1',
        })
        sys.path.insert(0, ROOT)
        cls.lh = importlib.import_module('linkhealth.check')

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        shutil.rmtree(os.environ['LINKHEALTH_HOME'], ignore_errors=True)
        shutil.rmtree(os.environ['LINKHEALTH_REPO'], ignore_errors=True)

    def setUp(self):
        lh = self.lh
        self.home = tempfile.mkdtemp(prefix='lh-state-')
        self.repo = tempfile.mkdtemp(prefix='lh-feed-')
        lh.DATA = self.home
        lh.STATE_PATH = os.path.join(self.home, 'state.json')
        lh.REMOVED_PATH = os.path.join(self.home, 'removed.json')
        lh.FLAGS_PATH = os.path.join(self.home, 'flagged.json')
        lh.LOG_PATH = os.path.join(self.home, 'removals.jsonl')
        lh.REPORT_PATH = os.path.join(self.home, 'report.json')
        lh.REPO = self.repo
        lh.HOST_SPACING = 0.01
        lh._robots_cache.clear()
        # The one piece of module state the fixture never reset (2026-12-21). THROTTLED is where a
        # 429 parks a host for the rest of the process, so without this line the one test that
        # provokes a 429 parks 127.0.0.1 and every test after it reads a synthetic throttled_429
        # where the fixture serves a 403, a 404 or a redirect. The assertions were right; the
        # fixture reset the caches it knew about and missed this one.
        lh.reset_throttles()
        lh.WAF_HOSTS = {'jobs.lifepointhealth.net', 'jobs.chs.net'}
        lh.SPA_HOSTS = {'www.mycareersfuture.gov.sg'}
        Handler.hits = []
        self.write_feeds([])

    def tearDown(self):
        shutil.rmtree(self.home, ignore_errors=True)
        shutil.rmtree(self.repo, ignore_errors=True)

    def write_feeds(self, courses, events=None, scholarships=None, jobs=None):
        os.makedirs(os.path.join(self.repo, 'courses'), exist_ok=True)
        os.makedirs(os.path.join(self.repo, 'events'), exist_ok=True)
        os.makedirs(os.path.join(self.repo, 'scholarships'), exist_ok=True)
        os.makedirs(os.path.join(self.repo, 'jobs', 'countries'), exist_ok=True)
        self.put(os.path.join(self.repo, 'courses', 'index.json'),
                 {'generated_at': '2026-12-08T00:00:00+00:00', 'courses': courses}, indent=2)
        self.put(os.path.join(self.repo, 'events', 'index.json'),
                 {'generated_at': '2026-12-08T00:00:00+00:00', 'events': events or []}, indent=2)
        self.put(os.path.join(self.repo, 'scholarships', 'index.json'),
                 {'generated_at': '2026-12-08T00:00:00+00:00', 'entries': scholarships or []},
                 indent=2)
        doc = {'generated_at': '2026-12-08T00:00:00+00:00', 'countries': [
            {'code': 'SA', 'name': 'Saudi Arabia', 'name_ar': 'السعودية',
             'count': len(jobs or []), 'jobs': jobs or []}]}
        self.put(os.path.join(self.repo, 'jobs', 'index.json'), doc, compact=True)
        self.put(os.path.join(self.repo, 'jobs', 'countries', 'SA.json'),
                 {'generated_at': '2026-12-08T00:00:00+00:00', 'code': 'SA',
                  'name': 'Saudi Arabia', 'count': len(jobs or []),
                  'jobs': jobs or []}, compact=True)
        self.put(os.path.join(self.repo, 'jobs', 'manifest.json'),
                 {'generated_at': '2026-12-08T00:00:00+00:00',
                  'total': len(jobs or []),
                  'countries': [{'code': 'SA', 'name': 'Saudi Arabia', 'count':
                                 len(jobs or []), 'file': 'countries/SA.json'}]},
                 compact=True)

    @staticmethod
    def put(path, obj, indent=None, compact=False):
        with open(path, 'w', encoding='utf8') as f:
            if compact:
                f.write(json.dumps(obj, ensure_ascii=False, separators=(',', ':')))
            else:
                json.dump(obj, f, ensure_ascii=False, indent=indent)
                f.write('\n')

    def course(self, cid, path, title):
        return {'id': cid, 'title': title, 'url': self.base + path, 'provider': 'x',
                'certificate_free': True, 'cost': 'Free'}

    def feed_ids(self, feed='courses'):
        p = os.path.join(self.repo, feed, 'index.json')
        doc = json.load(open(p, encoding='utf8'))
        key = {'courses': 'courses', 'events': 'events', 'scholarships': 'entries'}[feed]
        return [r['id'] for r in doc[key]]

    def sweep(self, feeds=('courses',), **kw):
        # A sweep in these tests stands for a later pass, which in production is hours away: clear
        # the 429 cool-down so one throttled reading does not silently skip the next test sweep.
        self.clear_cooldowns()
        return self.lh.sweep(list(feeds), budget=30, force=True, **kw)

    def clear_cooldowns(self):
        try:
            path = self.lh.cooldown_path()
            if os.path.exists(path):
                os.remove(path)
        except Exception:
            pass

    def state(self):
        return json.load(open(os.path.join(self.home, 'state.json'), encoding='utf8'))

    def removed(self):
        p = os.path.join(self.home, 'removed.json')
        return json.load(open(p, encoding='utf8')) if os.path.exists(p) else {}

    def flags(self):
        p = os.path.join(self.home, 'flagged.json')
        return json.load(open(p, encoding='utf8')) if os.path.exists(p) else {}


class TestVerdicts(Base):
    def setUp(self):
        super().setUp()
        Handler.routes = {
            '/ok/leadership': (200, page('Clinical Leadership for Nurses')),
            '/gone/404': (404, page('Page not found')),
            '/gone/410': (410, page('Gone')),
            '/gone/500': (500, page('Server error')),
            '/moved/home': (302, (302, '/')),
            '/moved/same': (302, (302, '/ok/leadership')),
            '/moved/away': (302, (302, '/unrelated')),
            '/': (200, page('Pan American Health Organization')),
            '/unrelated': (200, page('About our organisation')),
            '/soft/gone': (200, page('Courses', 'Sorry, this course is no longer available.')),
            '/paid': (200, page('Clinical Leadership for Nurses',
                                'The certificate costs $45 and is issued after the quiz.')),
            '/spa': (200, '<!doctype html><html><body><div id="app"></div></body></html>'),
            '/throttle': (429, page('Too many requests')),
            '/blocked': (403, page('Forbidden')),
        }
        self.write_feeds([
            self.course('ok', '/ok/leadership', 'Clinical Leadership for Nurses'),
            self.course('e404', '/gone/404', 'Wound Care Basics'),
            self.course('e410', '/gone/410', 'Infection Control'),
            self.course('e500', '/gone/500', 'Sepsis Update'),
            self.course('moved-home', '/moved/home', 'Maternal Near Miss'),
            self.course('moved-same', '/moved/same', 'Clinical Leadership for Nurses'),
            self.course('moved-away', '/moved/away', 'Paediatric Triage'),
            self.course('soft', '/soft/gone', 'Nutrition in Critical Care'),
            self.course('paid', '/paid', 'Clinical Leadership for Nurses'),
            self.course('spa', '/spa', 'Nursing Informatics'),
            self.course('throttled', '/throttle', 'Emergency Nursing'),
            self.course('blocked', '/blocked', 'Oncology Nursing'),
        ])

    def verdict(self, cid):
        rec = [r for r in self.lh.collect('courses') if r['id'] == cid][0]
        return self.lh.check_record('courses', rec)

    def test_hard_failures_are_dead(self):
        # e500's reason is the mapping's own name (upstream_500), not http_500: the 5xx are named
        # upstream_5xx since 15 December and the verdict is what matters here - a page that answers
        # 500 is dead, and it takes two readings plus a confirmation read before removal.
        for cid, reason in (('e404', 'http_404'), ('e410', 'http_410'),
                            ('e500', 'upstream_500')):
            v = self.verdict(cid)
            self.assertEqual((v.kind, v.reason), ('dead', reason), cid)
            self.assertEqual(v.status, int(reason[-3:]))

    def test_alive(self):
        v = self.verdict('ok')
        self.assertEqual(v.kind, 'alive')
        self.assertEqual(v.reason, 'ok')

    def test_redirect_to_homepage_is_dead(self):
        v = self.verdict('moved-home')
        self.assertEqual((v.kind, v.reason), ('dead', 'redirect_to_index'), v)
        self.assertTrue(v.final_url.endswith('/'))

    def test_redirect_to_same_record_is_alive(self):
        v = self.verdict('moved-same')
        self.assertEqual((v.kind, v.reason), ('alive', 'moved_same_record'), v)

    def test_redirect_to_unrelated_page_is_dead(self):
        v = self.verdict('moved-away')
        self.assertEqual((v.kind, v.reason), ('dead', 'redirect_left_record'), v)

    def test_soft_gone_page_is_dead(self):
        v = self.verdict('soft')
        self.assertEqual((v.kind, v.reason), ('dead', 'soft_gone'), v)
        self.assertIn('no longer available', v.phrase)

    def test_spa_shell_is_unknown_not_dead(self):
        self.lh.SPA_HOSTS.add(f'127.0.0.1:{self.srv.server_address[1]}')
        v = self.verdict('spa')
        self.assertEqual((v.kind, v.reason), ('unknown', 'empty_body'), v)

    def test_throttle_is_unknown(self):
        v = self.verdict('throttled')
        self.assertEqual((v.kind, v.reason), ('unknown', 'throttled_429'), v)

    def test_forbidden_is_unknown(self):
        v = self.verdict('blocked')
        self.assertEqual((v.kind, v.reason), ('unknown', 'blocked_403'), v)

    def test_waf_host_404_is_unknown(self):
        self.lh.WAF_HOSTS.add(f'127.0.0.1:{self.srv.server_address[1]}')
        v = self.verdict('e404')
        self.assertEqual((v.kind, v.reason), ('unknown', 'waf_ambiguous_status'), v)

    def test_dns_failure_is_dead(self):
        rec = {'feed': 'courses', 'id': 'dns', 'title': 'x',
               'url': 'http://no-such-host.invalid/course', 'raw': {}}
        v = self.lh.check_record('courses', rec)
        self.assertEqual((v.kind, v.reason), ('dead', 'dns_failure'), v)

    def test_connection_refused_is_dead(self):
        rec = {'feed': 'courses', 'id': 'refused', 'title': 'x',
               'url': f'http://127.0.0.1:{free_port()}/course', 'raw': {}}
        v = self.lh.check_record('courses', rec)
        self.assertEqual((v.kind, v.reason), ('dead', 'connection_refused'), v)

    def test_timeout_is_dead(self):
        import time as _t
        Handler.routes['/slow'] = (200, page('Slow'))
        orig = Handler.do_GET

        def slow(self_h):
            if self_h.path == '/slow':
                _t.sleep(4)
            return orig(self_h)

        Handler.do_GET = slow
        try:
            rec = {'feed': 'courses', 'id': 'slow', 'title': 'Slow',
                   'url': self.base + '/slow', 'raw': {}}
            v = self.lh.check_record('courses', rec)
        finally:
            Handler.do_GET = orig
        self.assertEqual((v.kind, v.reason), ('dead', 'timeout'), v)

    def test_host_that_is_unreachable_everywhere_is_unknown(self):
        # The checker's own network cannot reach the host: a record is never removed for it.
        real_fetch, real_root = self.lh.fetch, self.lh.host_root_fails

        def dead_network(url, method='GET'):
            r = self.lh.Response()
            r.error, r.error_kind = 'timed out', 'timeout'
            return r

        self.lh.fetch = dead_network
        self.lh.host_root_fails = lambda url: True
        try:
            rec = {'feed': 'courses', 'id': 'x', 'title': 'x',
                   'url': 'http://127.0.0.1:9/course', 'raw': {}}
            v = self.lh.check_record('courses', rec)
        finally:
            self.lh.fetch, self.lh.host_root_fails = real_fetch, real_root
        self.assertEqual((v.kind, v.reason), ('unknown', 'host_unreachable_from_checker'), v)

    def test_certificate_change_is_flagged_not_removed(self):
        s = self.sweep()
        self.assertEqual(s['removed'], 0)
        self.assertEqual(s['flagged'], 1)
        flags = self.flags()
        self.assertEqual(list(flags), ['courses:paid'])
        self.assertEqual(flags['courses:paid']['flag'], 'certificate_may_be_paid')
        self.assertIn('courses:paid', [f'courses:{i}' for i in self.feed_ids()])


class TestStrikes(Base):
    def setUp(self):
        super().setUp()
        Handler.routes = {'/ok': (200, page('Clinical Leadership for Nurses')),
                          '/gone': (404, page('Not found'))}
        self.write_feeds([
            self.course('good', '/ok', 'Clinical Leadership for Nurses'),
            self.course('bad', '/gone', 'Wound Care Basics'),
        ])

    def test_one_strike_keeps_the_record(self):
        s = self.sweep()
        self.assertEqual(s['dead'], 1)
        self.assertEqual(s['removed'], 0)
        self.assertEqual(s['strikes'], 1)
        self.assertIn('bad', self.feed_ids())
        self.assertEqual(self.state()['records']['courses:bad']['strikes'], 1)

    def test_two_consecutive_strikes_remove_and_archive(self):
        self.sweep()
        s = self.sweep()
        self.assertEqual(s['removed'], 1)
        self.assertNotIn('bad', self.feed_ids())
        self.assertIn('good', self.feed_ids())
        entry = self.removed()['courses:bad']
        self.assertEqual(entry['failure_type'], 'http_404')
        self.assertEqual(entry['http_status'], 404)
        self.assertEqual(entry['record']['title'], 'Wound Care Basics')
        self.assertEqual(entry['record']['url'], self.base + '/gone')
        self.assertTrue(entry['removed_at'])
        line = json.loads(open(os.path.join(self.home, 'removals.jsonl'),
                               encoding='utf8').read().splitlines()[-1])
        self.assertEqual(line['event'], 'removed')
        self.assertEqual(line['url'], self.base + '/gone')
        self.assertEqual(line['http_status'], 404)
        self.assertEqual(line['failure_type'], 'http_404')

    def test_success_resets_the_strikes(self):
        self.sweep()
        self.assertEqual(self.state()['records']['courses:bad']['strikes'], 1)
        Handler.routes['/gone'] = (200, page('Wound Care Basics'))
        self.sweep()
        self.assertEqual(self.state()['records']['courses:bad']['strikes'], 0)
        self.assertIn('bad', self.feed_ids())

    def test_unknown_does_not_break_the_streak_or_reset_it(self):
        self.sweep()  # strike 1
        Handler.routes['/gone'] = (429, page('Too many requests'))
        s = self.sweep()
        self.assertEqual(s['unknown'], 1)
        self.assertEqual(self.state()['records']['courses:bad']['strikes'], 1)
        self.assertIn('bad', self.feed_ids())
        Handler.routes['/gone'] = (404, page('Not found'))
        s = self.sweep()
        self.assertEqual(s['removed'], 1)

    def test_checker_error_never_removes(self):
        real = self.lh.fetch

        def boom(url, method='GET'):
            raise RuntimeError('bug in the checker')

        self.lh.fetch = boom
        try:
            s1 = self.sweep()
            s2 = self.sweep()
        finally:
            self.lh.fetch = real
        self.assertEqual(s1['unknown'], 2)
        self.assertEqual(s2['removed'], 0)
        self.assertEqual(s2['errors'], 2)
        self.assertEqual(self.state()['records']['courses:bad']['strikes'], 0)
        self.assertIn('bad', self.feed_ids())
        self.assertEqual(self.removed(), {})

    def test_restore_puts_the_record_back(self):
        self.sweep()
        self.sweep()
        self.assertNotIn('bad', self.feed_ids())
        entry = self.lh.restore('courses:bad')
        self.assertIsNotNone(entry)
        self.assertIn('bad', self.feed_ids())
        self.assertEqual(self.removed(), {})
        self.assertNotIn('courses:bad', self.state()['records'])
        last = json.loads(open(os.path.join(self.home, 'removals.jsonl'),
                               encoding='utf8').read().splitlines()[-1])
        self.assertEqual(last['event'], 'restored')

    def test_recheck_restores_a_provider_that_came_back(self):
        self.sweep()
        self.sweep()
        self.assertNotIn('bad', self.feed_ids())
        Handler.routes['/gone'] = (200, page('Wound Care Basics'))
        out = self.lh.recheck_removed()
        self.assertEqual(out['restored'], ['courses:bad'])
        self.assertIn('bad', self.feed_ids())
        self.assertEqual(self.removed(), {})


class TestJobsFeed(Base):
    def setUp(self):
        super().setUp()
        Handler.routes = {'/job/ok': (200, page('Registered Nurse Emergency')),
                          '/job/gone': (410, page('Gone'))}
        self.jobs = [
            {'id': 'sa-x-ok', 'title': 'Registered Nurse Emergency', 'url': self.base + '/job/ok',
             'country': 'SA', 'employer': 'X', 'city': 'Riyadh', 'posted': '2026-12-01',
             'source': 'X', 'sector': 'hospital', 'level': 'entry', 'salary': None},
            {'id': 'sa-x-gone', 'title': 'Staff Nurse ICU', 'url': self.base + '/job/gone',
             'country': 'SA', 'employer': 'X', 'city': 'Jeddah', 'posted': '2026-12-01',
             'source': 'X', 'sector': 'hospital', 'level': 'entry', 'salary': None},
        ]
        self.write_feeds([], jobs=self.jobs)

    def test_jobs_removal_prunes_the_published_files(self):
        self.sweep(('jobs',))
        s = self.sweep(('jobs',))
        self.assertEqual(s['removed'], 1)
        doc = json.load(open(os.path.join(self.repo, 'jobs', 'index.json'), encoding='utf8'))
        self.assertEqual(doc['countries'][0]['count'], 1)
        self.assertEqual([j['id'] for j in doc['countries'][0]['jobs']], ['sa-x-ok'])
        cdoc = json.load(open(os.path.join(self.repo, 'jobs', 'countries', 'SA.json'),
                             encoding='utf8'))
        self.assertEqual(cdoc['count'], 1)
        man = json.load(open(os.path.join(self.repo, 'jobs', 'manifest.json'), encoding='utf8'))
        self.assertEqual(man['total'], 1)
        self.assertEqual(man['countries'][0]['count'], 1)
        self.assertEqual(self.removed()['jobs:sa-x-gone']['failure_type'], 'http_410')

    def test_build_py_honours_the_removal(self):
        self.sweep(('jobs',))
        self.sweep(('jobs',))
        sys.path.insert(0, os.path.join(ROOT, 'jobs'))
        build = importlib.import_module('build')
        build_removed = build.linkhealth_removed()
        self.assertIn(self.base + '/job/gone', build_removed)
        kept = build.verify_live(list(self.jobs))
        self.assertEqual([r['id'] for r in kept], ['sa-x-ok'])


class TestPoliteness(Base):
    def test_per_host_spacing(self):
        gate = self.lh.HostGate(spacing=0.2)
        t0 = self.lh.time.time()
        for _ in range(3):
            gate.wait('example.org')
        elapsed = self.lh.time.time() - t0
        self.assertGreaterEqual(elapsed, 0.4)

    def test_two_hosts_do_not_wait_on_each_other(self):
        gate = self.lh.HostGate(spacing=0.3)
        t0 = self.lh.time.time()
        gate.wait('a.example')
        gate.wait('b.example')
        self.assertLess(self.lh.time.time() - t0, 0.2)

    def test_budget_stops_the_pass_and_leaves_the_rest_unchecked(self):
        Handler.routes = {f'/ok{i}': (200, page(f'Course {i}')) for i in range(60)}
        self.write_feeds([self.course(f'c{i}', f'/ok{i}', f'Course {i}') for i in range(60)])
        self.lh.HOST_SPACING = 0.05
        self.lh.GATE.spacing = 0.05
        s = self.lh.sweep(['courses'], budget=0.8, force=True)
        self.assertLess(s['checked'], 60)
        self.assertGreater(s['unchecked'], 0)
        self.assertGreater(s['checked'], 0)

    def test_robots_disallow_is_unknown(self):
        Handler.routes = {'/robots.txt': (200, 'User-agent: *\nDisallow: /private\n'),
                          '/private/x': (200, page('Secret course'))}
        self.lh.ROBOTS = True
        try:
            rec = {'feed': 'courses', 'id': 'p', 'title': 'Secret course',
                   'url': self.base + '/private/x', 'raw': {}}
            v = self.lh.check_record('courses', rec)
        finally:
            self.lh.ROBOTS = False
        self.assertEqual((v.kind, v.reason), ('unknown', 'robots_disallowed'))


class TestUnverifiable(Base):
    """A host that answers with an app shell must not hide inside "unknown" forever.

    Measured 2026-12-30: 83 of 83 re-reads of the Oracle Cloud job boards came back 200 and
    unreadable, and 583 served rows sat on six of those hosts. Two behaviours are proved here:
    a row on such a host gets its own state, and it is set aside instead of re-read every pass.
    """

    def test_shell_host_is_its_own_state(self):
        Handler.routes = {'/jobs/1': (200, page(''))}
        rec = {'feed': 'jobs', 'id': '1', 'title': 'Staff Nurse',
               'url': self.base + '/jobs/1', 'raw': {}}
        old_hosts, old_adapter = self.lh.UNVERIFIABLE_HOSTS, self.lh.adapter_verdict
        self.lh.UNVERIFIABLE_HOSTS = {self.lh.host_of(self.base)}
        self.lh.adapter_verdict = lambda r: None
        try:
            v = self.lh.check_record('jobs', rec)
        finally:
            self.lh.UNVERIFIABLE_HOSTS, self.lh.adapter_verdict = old_hosts, old_adapter
        self.assertEqual((v.kind, v.reason), ('unverifiable', 'unparseable_by_fetch'))

    def test_parked_row_is_set_aside_then_retried(self):
        rec = {'feed': 'jobs', 'id': '1', 'url': 'https://x/job/1'}
        today = '2026-12-30'
        st = {'records': {'jobs:1': {'url': rec['url'], 'verdict': 'unverifiable',
                                     'last_check': today}}}
        self.assertTrue(self.lh.parked_row(rec, st, today))
        old = {'records': {'jobs:1': {'url': rec['url'], 'verdict': 'unverifiable',
                                      'last_check': '2026-12-01'}}}
        self.assertFalse(self.lh.parked_row(rec, old, today),
                         'a row unreadable for longer than the retest window must be tried again')
        moved = {'records': {'jobs:1': {'url': 'https://x/job/2',
                                        'verdict': 'unverifiable', 'last_check': today}}}
        self.assertFalse(self.lh.parked_row(rec, moved, today),
                         'a record whose url changed has not been read at the new url')

    def _verdict(self, listed, ends=None, complete=True, error=None):
        old = self.lh.oracle_ce_list
        self.lh.oracle_ce_list = lambda host, site: {
            'ids': listed, 'end': ends or {}, 'total': len(listed),
            'complete': complete, 'error': error}
        try:
            rec = {'feed': 'jobs', 'id': '398568', 'title': 'Registered Nurse',
                   'url': 'https://fa-euwp-saasfaprod1.fa.ocs.oraclecloud.com'
                          '/hcmUI/CandidateExperience/en/sites/CX_1/job/398568', 'raw': {}}
            return self.lh.adapter_verdict(rec)
        finally:
            self.lh.oracle_ce_list = old

    def test_record_adapter_reads_the_board_list(self):
        self.assertEqual(self._verdict({'398568': 'RN'}).kind, 'alive')
        self.assertEqual(self._verdict({}).reason, 'source_delisted')
        self.assertEqual(self._verdict({'398568': 'RN'}, ends={'398568': '2026-12-01'}).reason,
                         'source_closed')
        v = self._verdict({'398568': 'RN'}, complete=False)
        self.assertEqual((v.kind, v.reason), ('unknown', 'adapter_incomplete'),
                         'a list that did not end cannot prove an absence')
        v = self._verdict({}, error='HTTP 503')
        self.assertEqual((v.kind, v.reason), ('unknown', 'adapter_error'))


class TestWorkdayAndShells(Base):
    """A Workday job page answers 200 with a shell; its client API answers the real question.

    Measured 2026-01-02: 38 served rows came back 200 with nothing readable, 33 more were 429s, and
    both were being counted as one "unknown". They are different facts - one is a page we cannot see
    inside, the other is a host refusing us - and the first has a record to read instead.
    """

    def test_workday_api_url_both_shapes(self):
        site = ('https://wd3.myworkdaysite.com/en-US/recruiting/hcahealthcare/hcacareers/job/'
                'The-Lister-Hospital/Senior-Staff-Nurse---Endosopy_0054167')
        self.assertEqual(
            self.lh.workday_api_url(site),
            'https://wd3.myworkdaysite.com/wday/cxs/hcahealthcare/hcacareers/job/'
            'The-Lister-Hospital/Senior-Staff-Nurse---Endosopy_0054167')
        jobs = ('https://ramsayhealthcare.wd3.myworkdayjobs.com/en-US/Ramsay_Careers/job/'
                'Nottingham/Senior-Staff-Nurse_R123')
        self.assertEqual(
            self.lh.workday_api_url(jobs),
            'https://ramsayhealthcare.wd3.myworkdayjobs.com/wday/cxs/ramsayhealthcare/'
            'Ramsay_Careers/job/Nottingham/Senior-Staff-Nurse_R123')
        self.assertIsNone(self.lh.workday_api_url('https://example.com/job/1'))

    def _wd(self, status, body='{}'):
        rec = {'feed': 'jobs', 'id': '1', 'title': 'Staff Nurse',
               'url': 'https://ramsayhealthcare.wd3.myworkdayjobs.com/en-US/Ramsay_Careers/job/'
                      'Nottingham/Senior-Staff-Nurse_R123', 'raw': {}}
        old_fetch, old_cache = self.lh.fetch, dict(self.lh._WORKDAY_CACHE)
        self.lh._WORKDAY_CACHE.clear()

        def fake(url):
            res = self.lh.Response()
            res.status, res.body, res.final_url = status, body, url
            return res
        self.lh.fetch = fake
        try:
            return self.lh.adapter_verdict(rec)
        finally:
            self.lh.fetch = old_fetch
            self.lh._WORKDAY_CACHE.clear()
            self.lh._WORKDAY_CACHE.update(old_cache)

    def test_workday_verdicts(self):
        v = self._wd(200, '{"jobPostingInfo": {"title": "Senior Staff Nurse", "endDate": "2027-02-01"}}')
        self.assertEqual((v.kind, v.reason), ('alive', 'source_listed'))
        v = self._wd(200, '{"jobPostingInfo": {"title": "Senior Staff Nurse", "endDate": "2026-12-01"}}')
        self.assertEqual((v.kind, v.reason), ('dead', 'source_closed'))
        v = self._wd(404)
        self.assertEqual((v.kind, v.reason), ('dead', 'source_delisted'))
        v = self._wd(429)
        self.assertEqual((v.kind, v.reason), ('unknown', 'throttled_429'),
                         'a refused API is a refusal, never a closure')

    def test_jobs_page_with_nothing_to_read_is_its_own_state(self):
        Handler.routes = {'/jobs/shell': (200, '')}
        rec = {'feed': 'jobs', 'id': '1', 'title': 'Staff Nurse',
               'url': self.base + '/jobs/shell', 'raw': {}}
        v = self.lh.check_record('jobs', rec)
        self.assertEqual((v.kind, v.reason), ('unverifiable', 'app_shell_by_fetch'))

    def test_a_throttled_host_cools_down_without_another_request(self):
        Handler.routes = {'/jobs/x': (200, page('Staff Nurse'))}
        Handler.hits = []
        host = self.lh.host_of(self.base)
        self.lh.reset_throttles()
        self.lh.set_cooldown(host, minutes=5)
        try:
            rec = {'feed': 'jobs', 'id': '1', 'title': 'Staff Nurse',
                   'url': self.base + '/jobs/x', 'raw': {}}
            self.assertTrue(self.lh.cooldown_active(host), 'the host must be cooling')
            v = self.lh.check_record('jobs', rec)
            self.assertEqual(v.kind, 'unknown')
            self.assertEqual(Handler.hits, [], 'a cooling host must not be hit again')
        finally:
            self.lh._cooldowns  # noqa: B018 - keep the helper referenced
            import json as _j, os as _o
            try:
                cd = _j.load(open(self.lh.cooldown_path()))
                cd.pop(host, None)
                _j.dump(cd, open(self.lh.cooldown_path(), 'w'))
            except Exception:
                pass


if __name__ == '__main__':
    unittest.main(verbosity=2)

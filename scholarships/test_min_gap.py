#!/usr/bin/env python3
"""Fixtures for the minimum gap: a publish that arrives inside it leaves the last pass standing.

A sweep is started by every publish, so two publishes seven minutes apart produced two full sweeps
and the second overwrote the first's counts. The guard skips a sweep whose feed is younger than the
gap, a manual run passes --force, and a failed sweep cannot trap the feed because the age comes from
the file on disk rather than from when the last run happened.

Run: python3 scholarships/test_min_gap.py
"""
import contextlib
import datetime
import importlib.util
import io
import json
import os
import shutil
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('refresh', os.path.join(HERE, 'refresh.py'))
refresh = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(refresh)

QUOTE = 'Applications close on 18 December 2026'
PAGE = ('<html><body><h1>Fixture award</h1><p>'
        + 'The award funds a master\u2019s degree and covers tuition, a stipend and travel. ' * 12
        + '</p><h3>' + QUOTE + '</h3></body></html>')


def feed_aged(minutes, entries=2):
    stamp = (datetime.datetime.now(datetime.timezone.utc)
             - datetime.timedelta(minutes=minutes)).replace(microsecond=0).isoformat()
    rows = [{'id': 'fixture-%d' % i, 'name': 'Fixture %d' % i,
             'url': 'https://example.test/award%d/' % i,
             'deadline_source': 'https://example.test/award%d/' % i,
             'deadline_quote': QUOTE, 'deadline_text': '18 December 2026',
             'deadline_date': '2026-12-18', 'check_status': 'verified',
             'last_checked': '2026-12-18'} for i in range(entries)]
    return {'generated_at': stamp, 'sweep': {'at': stamp}, 'entries': rows}


class MinGap(unittest.TestCase):

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.feed = os.path.join(self.dir, 'index.json')
        self.real_feed = refresh.FEED
        refresh.FEED = self.feed
        self.calls = []

        def fake_fetch(url):
            self.calls.append(url)
            return 200, refresh.page_text(PAGE), ''

        self.real_fetch = refresh.fetch
        refresh.fetch = fake_fetch

    def tearDown(self):
        refresh.FEED = self.real_feed
        refresh.fetch = self.real_fetch
        shutil.rmtree(self.dir, ignore_errors=True)

    def run_main(self, argv, feed):
        with open(self.feed, 'w', encoding='utf-8') as fh:
            json.dump(feed, fh)
        with open(self.feed, encoding='utf-8') as fh:
            before = fh.read()
        old_argv = sys.argv
        sys.argv = ['refresh.py'] + argv
        out = io.StringIO()
        try:
            with contextlib.redirect_stdout(out):
                rc = refresh.main()
        finally:
            sys.argv = old_argv
        with open(self.feed, encoding='utf-8') as fh:
            after = fh.read()
        return rc, out.getvalue(), before, after

    def test_a_fresh_feed_is_left_standing(self):
        rc, out, before, after = self.run_main([], feed_aged(3))
        self.assertEqual(rc, 0)
        self.assertIn('minimum gap', out)
        self.assertEqual(self.calls, [], 'a skipped sweep must not read a single page')
        self.assertEqual(before, after, 'a skipped sweep must not write the feed')

    def test_a_manual_run_is_exempt(self):
        rc, out, before, after = self.run_main(['--force'], feed_aged(3))
        self.assertEqual(rc, 0)
        self.assertNotIn('minimum gap', out)
        self.assertTrue(self.calls, '--force must sweep')
        self.assertNotEqual(before, after, 'a forced sweep writes')

    def test_a_report_still_reads(self):
        rc, out, before, after = self.run_main(['--report'], feed_aged(3))
        self.assertEqual(rc, 0)
        self.assertTrue(self.calls, '--report is a diagnostic and must still read')
        self.assertEqual(before, after, '--report writes nothing')

    def test_a_feed_past_the_gap_sweeps(self):
        rc, out, before, after = self.run_main([], feed_aged(30))
        self.assertEqual(rc, 0)
        self.assertNotIn('minimum gap', out)
        self.assertTrue(self.calls)
        self.assertNotEqual(before, after)

    def test_a_feed_with_no_stamp_sweeps(self):
        feed = feed_aged(0)
        feed.pop('generated_at')
        rc, out, before, after = self.run_main([], feed)
        self.assertEqual(rc, 0)
        self.assertNotIn('minimum gap', out)
        self.assertTrue(self.calls, 'without a stamp the age is unknown, so the sweep runs')

    def test_the_gap_can_be_set(self):
        rc, out, before, after = self.run_main(['--min-gap', '0'], feed_aged(3))
        self.assertEqual(rc, 0)
        self.assertNotIn('minimum gap', out)
        self.assertTrue(self.calls)


if __name__ == '__main__':
    unittest.main(verbosity=2)

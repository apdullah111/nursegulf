#!/usr/bin/env python3
"""The forms page's "last sweep" rule, proved without running an emit.

    python3 forms/test_stamp.py

Why this file exists: the page's dates are its product, and an emit rewrites manifest.json,
files/ and every last_verified. There is no cache/probe.json in the repository, so an emit runs
with an empty probe and re-derives all of it from catalog.json and state.json. Testing this rule
by running an emit would move the very dates the rule protects.

So the rule lives in one function, sweep_stamp(), and this exercises it against the three states
that matter, then renders the page from a manifest whose probe_at is absent to read the sentence
a visitor would actually see. No network, no writes, no emit.

What it pins:
  * a probe ran -> the probe's own finish time, which is what "last sweep" means
  * no probe, but state holds verifications -> the newest of those, so a bare emit cannot re-date
    a page that nothing re-checked
  * no probe and no state -> nothing, and the page says "never swept" instead of printing the
    build's clock as if a sweep had happened
"""
import json
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import build  # noqa: E402  (the module guards its work behind __main__)


class SweepStamp(unittest.TestCase):
    def test_a_probe_supplies_its_own_time(self):
        probe = {'at': '2026-12-08T10:41:12+00:00'}
        st = {'documents': {'u': {'last_verified': '2026-12-08T10:35:10+00:00'}}}
        self.assertEqual(build.sweep_stamp(probe, st), '2026-12-08T10:41:12+00:00')

    def test_no_probe_falls_back_to_the_newest_verification_in_state(self):
        st = {'documents': {
            'a': {'last_verified': '2026-12-08T10:34:49+00:00'},
            'b': {'last_verified': '2026-12-08T10:35:10+00:00'},
            'c': {},
        }}
        self.assertEqual(build.sweep_stamp({}, st), '2026-12-08T10:35:10+00:00')

    def test_nothing_anywhere_is_none_not_the_build_clock(self):
        self.assertIsNone(build.sweep_stamp({}, {'documents': {}}))
        self.assertIsNone(build.sweep_stamp({}, {}))


class TheSentenceOnThePage(unittest.TestCase):
    @staticmethod
    def load():
        with open(os.path.join(HERE, 'manifest.json'), encoding='utf-8') as f:
            return json.load(f)

    def stamp_of(self, manifest):
        html = build.render_page(manifest)
        i = html.find('last sweep')
        j = html.find('never swept')
        at = i if i >= 0 else j
        self.assertGreaterEqual(at, 0, 'the page carries neither sentence')
        return html[max(0, at - 160):at + 90]

    def test_a_swept_page_names_the_sweep(self):
        m = self.load()
        m['probe_at'] = '2026-12-08T10:41:12+00:00'
        self.assertIn('last sweep 8 Dec 2026', self.stamp_of(m))

    def test_an_unswept_page_says_so(self):
        m = self.load()
        m['probe_at'] = None
        text = self.stamp_of(m)
        self.assertIn('never swept', text)
        self.assertNotIn('last sweep', text)


if __name__ == '__main__':
    unittest.main(verbosity=2)

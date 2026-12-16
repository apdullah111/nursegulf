#!/usr/bin/env python3
"""The forms page's "last sweep" rule, proved without running an emit.

    python3 forms/test_stamp.py

Why this file exists: the page's dates are its product, and an emit rewrites manifest.json,
files/ and every last_verified. There is no cache/probe.json in the repository, so an emit runs
with an empty probe and re-derives all of it from catalog.json and state.json. Testing this rule
by running an emit would move the very dates the rule protects.

So the rule lives in one function, sweep_stamp(), and this exercises it against the states that
matter, then renders the page from a manifest whose probe_at is absent to read the sentence a
visitor would actually see. No network, no writes, no emit.

What it pins:
  * a probe ran -> the probe's own finish time, named 'probe'
  * no probe, but the manifest in the tree records a sweep -> that value, named 'manifest', which is
    how a build tree prints the same sweep the page it replaces printed
  * neither -> nothing, and the page carries no sweep sentence rather than printing the build's clock
    or a per-document stamp as if a sweep had happened

On 16 December two fallbacks were removed here. max(last_probe) was read as "the newest probe already
on record" but is written by the mirror stage (it records when a file was FETCHED, and is now called
last_mirror); max(last_verified) is a per-row read written by that same mirror stage as well as by an
emit. Both dated the page from an event that is not a sweep. This file was also stale before that
change - it called a sweep_stamp() that no longer existed and expected a "never swept" sentence the
page had stopped printing - so it had been failing, unrun, since the rule was inlined.
"""
import json
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import build  # noqa: E402  (the module guards its work behind __main__)


class SweepStamp(unittest.TestCase):
    def test_a_probe_supplies_its_own_finish_time(self):
        probe = {'at': '2026-12-08T10:41:12+00:00'}
        self.assertEqual(build.sweep_stamp(probe, {}), ('2026-12-08T10:41:12+00:00', 'probe'))

    def test_no_probe_uses_the_sweep_the_tree_already_records(self):
        prev = {'probe_at': '2026-12-15T12:45:01+00:00', 'probe_source': 'probe'}
        self.assertEqual(build.sweep_stamp({}, prev), ('2026-12-15T12:45:01+00:00', 'manifest'))

    def test_nothing_anywhere_is_empty_not_the_build_clock(self):
        self.assertEqual(build.sweep_stamp({}, {}), ('', None))
        self.assertEqual(build.sweep_stamp({}, {'probe_at': ''}), ('', None))

    def test_the_rule_cannot_see_state_at_all(self):
        """A mirror stamp must have no way in: the rule takes the probe record and the manifest,
        never the state file, so last_mirror and last_verified cannot be mistaken for a sweep."""
        self.assertEqual(build.sweep_stamp({}, {'documents': {'u': {'last_mirror': '2026-12-15T12:44:00+00:00'}}}),
                         ('', None))


class TheSentenceOnThePage(unittest.TestCase):
    @staticmethod
    def load():
        with open(os.path.join(HERE, 'manifest.json'), encoding='utf-8') as f:
            return json.load(f)

    def test_a_swept_page_names_the_sweep(self):
        m = self.load()
        m['probe_at'] = '2026-12-08T10:41:12+00:00'
        html = build.render_page(m)
        self.assertIn('last sweep 8 Dec 2026', html)

    def test_an_unswept_page_names_no_sweep_and_still_counts(self):
        m = self.load()
        m['probe_at'] = ''
        html = build.render_page(m)
        self.assertNotIn('last sweep', html)
        self.assertNotIn('never swept', html)
        self.assertIn('documents ·', html, 'the counts must still print when there is no sweep')


if __name__ == '__main__':
    unittest.main(verbosity=2)

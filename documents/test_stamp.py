#!/usr/bin/env python3
"""The documents page's "last sweep" rule, proved without running an emit.

    python3 documents/test_stamp.py

Why this file exists: the manifest is the thing whose dates are true, and the page may only print a
sweep it can name the producer of. Until 15 December this module wrote no probe_source at all, so
trustedProbeAt() in src/documents.ts and the same rule in scripts/documents-bundle.mjs refused every
manifest this collector produced, and /documents/ printed a snapshot baked at build time instead -
12:06 UTC beside a manifest that said 12:07:15. The rule now lives in one function, sweep_stamp(),
and this exercises it against the three states that matter. No network, no writes, no emit.

What it pins:
  * a probe ran -> the probe's own finish time, named 'probe'
  * no probe, but state holds verifications -> the newest of those, named 'verified'
  * no probe and no state -> nothing, and no producer named, so the page says nothing about a
    sweep instead of printing the build's clock as if a sweep had happened

The names are not decoration: src/probe-sources.json is the shared list, read by both readers, and
a value under a name it does not carry is a value the page must refuse.
"""
import json
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import build  # noqa: E402  (the module guards its work behind __main__)

SOURCES = os.path.join(HERE, '..', 'src', 'probe-sources.json')


class SweepStamp(unittest.TestCase):
    def test_a_probe_supplies_its_own_finish_time(self):
        probe = {'at': '2026-12-15T12:07:15+00:00'}
        st = {'documents': {'u': {'last_verified': '2026-12-15T12:07:15+00:00'}}}
        self.assertEqual(build.sweep_stamp(probe, st), ('2026-12-15T12:07:15+00:00', 'probe'))

    def test_no_probe_falls_back_to_the_newest_verification_in_state(self):
        st = {'documents': {
            'a': {'last_verified': '2026-12-08T10:34:49+00:00'},
            'b': {'last_verified': '2026-12-08T10:35:10+00:00'},
            'c': {},
        }}
        self.assertEqual(build.sweep_stamp({}, st), ('2026-12-08T10:35:10+00:00', 'verified'))

    def test_nothing_anywhere_is_empty_not_the_build_clock(self):
        self.assertEqual(build.sweep_stamp({}, {'documents': {}}), ('', None))
        self.assertEqual(build.sweep_stamp({}, {}), ('', None))

    def test_every_name_it_can_write_is_a_name_the_readers_accept(self):
        with open(SOURCES, encoding='utf-8') as f:
            accepted = json.load(f)
        written = {build.sweep_stamp({'at': '2026-12-15T12:07:15+00:00'}, {})[1],
                   build.sweep_stamp({}, {'documents': {'u': {'last_verified': '2026-12-15T12:07:15+00:00'}}})[1]}
        self.assertEqual(written - set(accepted), set(),
                         'a producer name this module writes is not in src/probe-sources.json, '
                         'so both readers would refuse the value it belongs to')


if __name__ == '__main__':
    unittest.main(verbosity=2)

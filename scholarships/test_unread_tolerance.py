#!/usr/bin/env python3
"""Fixtures for the unread tolerance: one failed pass does not unverify a row that was read.

A sweep that cannot read a page used to flip the row to unreachable at once, so the served
unverified number moved whenever a host hiccuped, even though nothing about the award had changed.
Now a row keeps the state it earned until the same failure happens twice running.

Run: python3 scholarships/test_unread_tolerance.py
"""
import importlib.util
import os
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('refresh', os.path.join(HERE, 'refresh.py'))
refresh = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(refresh)

QUOTE = 'Applications close on 18 December 2026'
PAGE = ('<html><body><h1>Fixture award</h1><p>'
        + 'The award funds a master\u2019s degree and covers tuition, a stipend and travel. ' * 12
        + '</p><h3>' + QUOTE + '</h3></body></html>')
GATE = ('<html><head><title>Just a moment...</title></head><body>Checking your browser before '
        'accessing the site. Enable JavaScript and cookies to continue.</body></html>')


def verified_row(**kw):
    row = {'id': 'fixture', 'url': 'https://example.test/award/',
           'deadline_source': 'https://example.test/award/',
           'deadline_quote': QUOTE, 'deadline_text': '18 December 2026',
           'deadline_date': '2026-12-18', 'check_status': 'verified',
           'last_checked': '2026-12-18'}
    row.update(kw)
    return row


class UnreadTolerance(unittest.TestCase):

    def run_pass(self, entry, responses):
        calls = []

        def fake_fetch(url):
            calls.append(url)
            return responses[min(len(calls) - 1, len(responses) - 1)]

        real = refresh.fetch
        refresh.fetch = fake_fetch
        try:
            out = refresh.check(dict(entry), '2026-12-20')
        finally:
            refresh.fetch = real
        return out

    def next_pass(self, entry, out):
        merged = dict(entry)
        merged.update(out)
        return merged

    # -- one failure is not evidence -----------------------------------------
    def test_one_unreachable_pass_keeps_verified(self):
        row = verified_row()
        out = self.run_pass(row, [(None, '', 'URLError')])
        self.assertEqual(out.get('check_status'), 'verified',
                         'one failed pass must not unverify a row that was read')
        self.assertEqual(out.get('unread_misses'), 1)
        self.assertNotIn('last_checked', out, 'a failed read is not a read, so the date cannot move')
        self.assertIn('1 of 2', out.get('check_note') or '')

    def test_one_gate_page_keeps_verified(self):
        out = self.run_pass(verified_row(), [(200, refresh.page_text(GATE), '')])
        self.assertEqual(out.get('check_status'), 'verified')
        self.assertEqual(out.get('unread_misses'), 1)

    def test_one_refusal_keeps_verified(self):
        out = self.run_pass(verified_row(), [(403, '', 'HTTP 403')])
        self.assertEqual(out.get('check_status'), 'verified')
        self.assertEqual(out.get('unread_misses'), 1)

    # -- the second failure is evidence --------------------------------------
    def test_second_unreachable_pass_flips_with_the_reason(self):
        row = verified_row()
        first = self.run_pass(row, [(None, '', 'URLError')])
        second = self.run_pass(self.next_pass(row, first), [(None, '', 'URLError')])
        self.assertEqual(second.get('check_status'), 'unreachable')
        self.assertEqual(second.get('unread_misses'), 2)
        self.assertEqual(second.get('check_note'), 'URLError',
                         'the reason is recorded, not a generic failure')

    def test_second_gate_page_flips_to_unparsed(self):
        row = verified_row()
        first = self.run_pass(row, [(200, refresh.page_text(GATE), '')])
        second = self.run_pass(self.next_pass(row, first), [(200, refresh.page_text(GATE), '')])
        self.assertEqual(second.get('check_status'), 'unparsed')
        self.assertEqual(second.get('unread_misses'), 2)

    # -- a page that answers "gone" is answering -----------------------------
    def test_a_404_flips_on_the_first_pass(self):
        out = self.run_pass(verified_row(), [(404, '', 'HTTP 404')])
        self.assertEqual(out.get('check_status'), 'unreachable')
        self.assertEqual(out.get('link_state'), 'dead')

    # -- a row nobody has read has no state to protect ------------------------
    def test_a_row_never_read_flips_at_once(self):
        row = verified_row(check_status=None, last_checked=None)
        out = self.run_pass(row, [(None, '', 'URLError')])
        self.assertEqual(out.get('check_status'), 'unreachable')

    # -- success resets the counter ------------------------------------------
    def test_a_good_pass_resets_the_counter(self):
        row = verified_row()
        first = self.run_pass(row, [(None, '', 'URLError')])
        second = self.run_pass(self.next_pass(row, first), [(200, refresh.page_text(PAGE), '')])
        self.assertEqual(second.get('check_status'), 'verified')
        self.assertEqual(second.get('unread_misses'), 0)
        self.assertEqual(second.get('check_note'), '')

    def test_a_blocked_row_that_reads_becomes_verified(self):
        row = verified_row(check_status='blocked')
        out = self.run_pass(row, [(200, refresh.page_text(PAGE), '')])
        self.assertEqual(out.get('check_status'), 'verified')
        self.assertEqual(out.get('unread_misses'), 0)

    def test_no_date_row_keeps_its_state(self):
        row = verified_row(check_status='no_date', deadline_quote=None, deadline_date=None)
        out = self.run_pass(row, [(None, '', 'URLError')])
        self.assertEqual(out.get('check_status'), 'no_date')
        self.assertEqual(out.get('unread_misses'), 1)


if __name__ == '__main__':
    unittest.main(verbosity=2)

#!/usr/bin/env python3
"""Fixtures for the lint gate: a contradiction is refused, a deadline that elapsed is not.

The gate runs before the sweep in the same job. A deadline passing overnight makes the stored
closed flag disagree with is_closed(), and refusing that would stop the run that rewrites the
flag, so the feed would stall on the first deadline to pass. A flag that contradicts what the
page says is still refused, and a row whose date elapsed is closed by the sweep, never deleted.

Run: python3 scholarships/test_lint_gate.py
"""
import datetime
import importlib.util
import os
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('refresh', os.path.join(HERE, 'refresh.py'))
refresh = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(refresh)

TODAY = datetime.date.today().isoformat()
YESTERDAY = (datetime.date.today() - datetime.timedelta(days=1)).isoformat()


def row(**kw):
    """A row that passes every other check, so a failure here is the closed flag alone."""
    base = {'id': 'fixture', 'name': 'Fixture award',
            'url': 'https://example.test/award/',
            'deadline_source': 'https://example.test/award/',
            'deadline_quote': 'The closing date is %s.' % YESTERDAY,
            'deadline_text': YESTERDAY, 'deadline_date': YESTERDAY,
            'closed': False, 'stage_state': 'unverified', 'bar_kind': 'unread',
            'window_state': 'dates_not_verified', 'last_checked': YESTERDAY}
    base.update(kw)
    return base


class LintGate(unittest.TestCase):

    def test_the_fixture_row_itself_is_clean(self):
        self.assertEqual(refresh.lint({'entries': [row()]}), [],
                         'the fixture must fail only for the reason under test')

    # -- a deadline that elapsed ----------------------------------------------
    def test_a_date_that_just_elapsed_is_not_refused(self):
        feed = {'entries': [row()]}
        self.assertTrue(refresh.is_closed(feed['entries'][0], TODAY))
        self.assertEqual(refresh.lint(feed), [],
                         'the sweep that would rewrite the flag must be allowed to run')

    def test_the_sweep_closes_it_and_keeps_the_row(self):
        feed = {'entries': [row()]}
        for e in feed['entries']:                    # what the sweep does before counting
            e['closed'] = refresh.is_closed(e, TODAY)
        self.assertEqual(len(feed['entries']), 1, 'a closed row is not deleted')
        self.assertTrue(feed['entries'][0]['closed'])
        self.assertEqual(feed['entries'][0]['deadline_text'], YESTERDAY,
                         'the date that closed it stays on the row')
        self.assertEqual(refresh.lint(feed), [], 'and the row lints clean afterwards')

    # -- a genuine contradiction ----------------------------------------------
    def test_a_flag_against_a_closed_page_is_refused(self):
        feed = {'entries': [row(deadline_text='Applications are now closed for the 2027/28 cycle.',
                                deadline_quote='Applications are now closed for the 2027/28 cycle.',
                                deadline_date=None, closed=False)]}
        bad = refresh.lint(feed)
        self.assertEqual([b[1] for b in bad], ['closed flag disagrees with its own evidence'],
                         'a page that says closed cannot arrive flagged open')

    def test_a_closed_flag_against_an_open_page_is_refused(self):
        feed = {'entries': [row(deadline_date='2027-06-15', deadline_text='15 June 2027',
                                deadline_quote='The closing date is 15 June 2027.',
                                closed=True)]}
        bad = refresh.lint(feed)
        self.assertEqual([b[1] for b in bad], ['closed flag disagrees with its own evidence'],
                         'a row cannot read closed while its own page states an open date')


if __name__ == '__main__':
    unittest.main(verbosity=2)

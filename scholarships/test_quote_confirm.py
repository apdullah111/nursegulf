#!/usr/bin/env python3
"""Fixtures for the quote check: a removed sentence and a gate page are different facts.

A date is withdrawn on the second consecutive miss, so a miss has to mean the sentence was read
and was not there. A challenge page, a cookie wall or an empty script shell answers 200 and
carries none of the programme; treating that as a miss can withdraw a date the funder still
states. These fixtures pin both sides of that line, and the bound on the confirmation read.

Run: python3 scholarships/test_quote_confirm.py
"""
import importlib.util
import os
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('refresh', os.path.join(HERE, 'refresh.py'))
refresh = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(refresh)

QUOTE = 'Application for AY2028-2029 will open in February 2027'

# a real programme page: well over MIN_PROGRAMME_CHARS of prose, with the quoted sentence on it
PROGRAMME = ('<html><body><h1>Fulbright Egyptian Student Program</h1>'
             + '<p>' + ('The programme funds a master\u2019s degree in the United States for Egyptian '
                        'citizens, and the grant covers tuition, a stipend and travel. ') * 10 + '</p>'
             + '<h3>' + QUOTE + '</h3></body></html>')
# the same page with the sentence genuinely gone, which is what a real miss looks like
REMOVED = PROGRAMME.replace(QUOTE, 'Applications for this cycle have closed.')
# what a bot challenge or a script shell answers: 200, short, no programme
GATE = ('<html><head><title>Just a moment...</title></head><body>'
        'Checking your browser before accessing the site. Enable JavaScript and cookies to '
        'continue.</body></html>')


# a long real programme page whose own text mentions a challenge word: a help line about captchas
# must not turn a readable page into a gate
LONG_PROGRAMME = ('<html><body><h1>Fulbright Egyptian Student Program</h1>'
                  + '<p>' + ('The programme funds a master\u2019s degree in the United States for '
                             'Egyptian citizens, and the grant covers tuition, a stipend and travel. ') * 30
                  + '</p><p>If a captcha appears, or the site says access denied, write to the '
                    'office and try again later.</p><h3>' + QUOTE + '</h3></body></html>')


class QuoteConfirm(unittest.TestCase):

    def setUp(self):
        self.entry = {'id': 'fixture', 'url': 'https://example.test/programme/',
                      'deadline_quote': QUOTE, 'deadline_text': 'Not stated on the page'}

    def run_check(self, responses):
        """Run check() against a fixed list of (code, text, note) answers."""
        calls = []

        def fake_fetch(url):
            calls.append(url)
            return responses[min(len(calls) - 1, len(responses) - 1)]

        real = refresh.fetch
        refresh.fetch = fake_fetch
        try:
            out = refresh.check(dict(self.entry), '2026-12-19')
        finally:
            refresh.fetch = real
        return out, calls

    # -- the sentence is there -------------------------------------------------
    def test_sentence_present_verifies_and_reads_once(self):
        out, calls = self.run_check([(200, refresh.page_text(PROGRAMME), '')])
        self.assertEqual(out.get('check_status'), 'verified')
        self.assertEqual(out.get('quote_misses'), 0)
        self.assertEqual(len(calls), 1, 'a page that carries the sentence needs no second read')

    # -- the sentence is really gone -------------------------------------------
    def test_removed_sentence_counts_one_miss(self):
        out, calls = self.run_check([(200, refresh.page_text(REMOVED), '')])
        self.assertEqual(out.get('check_status'), 'quote_missing')
        self.assertEqual(out.get('quote_misses'), 1)
        self.assertNotIn('deadline', out, 'one miss must not touch the date the card shows')
        self.assertEqual(len(calls), 2, 'the miss is confirmed by exactly one more read')

    def test_second_real_miss_withdraws_the_date(self):
        self.entry['quote_misses'] = 1
        out, _ = self.run_check([(200, refresh.page_text(REMOVED), '')])
        self.assertEqual(out.get('quote_misses'), 2)
        self.assertEqual(out.get('deadline'), 'not stated on the page')
        self.assertEqual(out.get('deadline_quote', self.entry['deadline_quote']), QUOTE,
                         'the withdrawn sentence is kept on the entry, not deleted')

    # -- the page was never read ----------------------------------------------
    def test_gate_page_is_unverified_and_counts_nothing(self):
        out, calls = self.run_check([(200, refresh.page_text(GATE), '')])
        self.assertEqual(out.get('check_status'), 'unparsed')
        self.assertNotIn('quote_misses', out, 'a gate page is not a missing quote')
        self.assertNotIn('last_checked', out, 'an unread page stays on the check list')
        self.assertEqual(len(calls), 2, 'one bounded confirmation read, no more')

    def test_gate_page_then_programme_verifies(self):
        out, _ = self.run_check([(200, refresh.page_text(GATE), ''),
                                 (200, refresh.page_text(PROGRAMME), '')])
        self.assertEqual(out.get('check_status'), 'verified')
        self.assertEqual(out.get('quote_misses'), 0)

    def test_gate_page_then_removed_sentence_still_counts(self):
        out, _ = self.run_check([(200, refresh.page_text(GATE), ''),
                                 (200, refresh.page_text(REMOVED), '')])
        self.assertEqual(out.get('check_status'), 'quote_missing')
        self.assertEqual(out.get('quote_misses'), 1)

    def test_confirmation_read_that_fails_counts_nothing(self):
        out, calls = self.run_check([(200, refresh.page_text(REMOVED), ''),
                                     (None, '', 'URLError')])
        self.assertEqual(out.get('check_status'), 'unparsed')
        self.assertNotIn('quote_misses', out)
        self.assertEqual(len(calls), 2)

    def test_a_long_page_that_mentions_a_captcha_is_still_read(self):
        self.assertTrue(refresh.readable_programme(refresh.page_text(LONG_PROGRAMME)))
        out, _ = self.run_check([(200, refresh.page_text(LONG_PROGRAMME), '')])
        self.assertEqual(out.get('check_status'), 'verified')
        self.assertEqual(out.get('quote_misses'), 0)

    def test_shell_that_stays_a_shell_counts_nothing(self):
        out, calls = self.run_check([(200, 'loading\u2026', '')])
        self.assertEqual(out.get('check_status'), 'unparsed')
        self.assertNotIn('quote_misses', out)
        self.assertEqual(len(calls), 2)


if __name__ == '__main__':
    unittest.main(verbosity=2)

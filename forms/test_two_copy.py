#!/usr/bin/env python3
"""The page's CSS is written twice by hand, and this is the check that notices when they part.

    python3 forms/test_two_copy.py

Why this file exists: BASE_CSS in forms/build.py is baked into every rebuilt document, and the same
block is inlined in forms/index.html, which is the copy a reader loads today. Neither is generated
from the other. Every other check on this page watches the documents or the manifest; none of them
would notice a rule edited into one copy and not the other, and the result is a page that looks
right in whichever copy the reader happens to get.

What it pins:
  * the two copies in this tree agree right now, so a difference is a failure the day it lands
  * a one-character edit inside a rule is caught, and the message names the line
  * a rule added to one copy only is caught, and the message names the line and the rule
  * a stray attribute on the <style> tag counts, because it is the same class of hand edit
  * a missing block is a failure, not a pass: two files that both lost their CSS must not agree
"""
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import ci  # noqa: E402

COPY_A = '<style>\n.a { color: red; }\n.b { margin: 0; }\n</style>'
COPY_B = COPY_A


class TwoCopy(unittest.TestCase):
    def test_identical_copies_are_accepted(self):
        self.assertIsNone(ci.two_copy_problem(COPY_A, COPY_B))

    def test_one_character_inside_a_rule_is_caught(self):
        edited = COPY_A.replace('margin: 0', 'margin: 1')
        problem = ci.two_copy_problem(COPY_A, edited)
        self.assertIsNotNone(problem)
        self.assertIn('line 3', problem)
        self.assertIn('build.py has', problem)
        self.assertIn('index.html has', problem)

    def test_a_rule_added_to_one_copy_is_caught(self):
        edited = COPY_A.replace('.b { margin: 0; }', '.b { margin: 0; }\n.c { padding: 1px; }')
        problem = ci.two_copy_problem(COPY_A, edited)
        self.assertIsNotNone(problem)
        self.assertIn('line 4', problem)
        self.assertIn('.c { padding: 1px; }', problem)

    def test_an_attribute_on_the_style_tag_is_caught_as_line_one(self):
        problem = ci.two_copy_problem(COPY_A, COPY_A.replace('<style>', '<style data-forms>'))
        self.assertIsNotNone(problem)
        self.assertIn('line 1', problem)

    def test_a_missing_block_fails_instead_of_passing(self):
        with self.assertRaises(SystemExit) as raised:
            ci.two_copy_problem(COPY_A, '<html><body>no styles here</body></html>')
        self.assertIn('no <style> block', str(raised.exception))

    def test_the_tree_today_agrees(self):
        """The real files, read the way the command reads them."""
        with open(os.path.join(HERE, 'build.py'), encoding='utf-8') as f:
            build_text = f.read()
        with open(os.path.join(HERE, 'index.html'), encoding='utf-8') as f:
            served_text = f.read()
        self.assertIsNone(ci.two_copy_problem(build_text, served_text),
                          'the two copies of the page CSS have parted; run '
                          '`python3 forms/ci.py twocopy` for the line')


if __name__ == '__main__':
    unittest.main(verbosity=2)

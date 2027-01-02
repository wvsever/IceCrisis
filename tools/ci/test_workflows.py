import unittest

from workflows import problems_in

GOOD = """on: push
jobs:
  a:
    runs-on: ubuntu-latest
    steps:
      - run: echo
  b:
    needs: a
    uses: ./.github/workflows/other.yml
"""


class Workflows(unittest.TestCase):
    def test_a_good_one(self):
        self.assertEqual(problems_in(GOOD), [])

    def test_broken_ones(self):
        for old, new, problem in (
                ("      - run: echo", "      - run: |\n          x='a\n  b='c", "line"),
                ("on: push\n", "", "no `on`"),
                ("needs: a", "needs: c", "needs c"),
                ("- run: echo", "- name: echo", "step 1"),
                ("    runs-on: ubuntu-latest\n", "", "job a"),
                ("  b:", "  a:", "twice"),
                (GOOD, "on: push\n", "no jobs"),
                (GOOD, "", "not a workflow")):
            with self.subTest(problem):
                self.assertRegex("\n".join(problems_in(GOOD.replace(old, new))), problem)


if __name__ == "__main__":
    unittest.main()

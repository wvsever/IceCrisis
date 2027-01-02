"""Every file in .github/workflows/ can be read. Needs PyYAML, which GitHub's runners have.

Usage: python workflows.py [--root DIR]

GitHub says nothing in the pull request about a workflow that it cannot read: the workflow just stops working, and every later
push to any branch gets a failed run. Exit status: 0 clean, 1 at least one problem.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import yaml


class Loader(yaml.SafeLoader):
    """GitHub refuses a key that is there twice; PyYAML would keep the last."""

    def construct_mapping(self, node, deep=False):
        seen = set()
        for key, _ in node.value:
            name = self.construct_object(key, deep=True)
            if name in seen:
                raise yaml.constructor.ConstructorError(None, None, f"key {name!r} is there twice", key.start_mark)
            seen.add(name)
        return super().construct_mapping(node, deep)


def problems_in(text: str) -> list[str]:
    try:
        made = yaml.load(text, Loader)
    except yaml.YAMLError as error:
        mark = getattr(error, "problem_mark", None)
        return [f"line {mark.line + 1}: {error.problem}" if mark else str(error)]
    if not isinstance(made, dict):
        return ["not a workflow"]
    problems = [] if "on" in made or True in made else ["no `on`"]  # YAML 1.1 reads the key `on` as true
    jobs = made.get("jobs")
    if not isinstance(jobs, dict) or not jobs:
        return problems + ["no jobs"]
    for name, job in jobs.items():
        if not isinstance(job, dict) or not ("uses" in job or "runs-on" in job and job.get("steps")):
            problems.append(f"job {name}: needs `uses`, or `runs-on` and `steps`")
            continue
        needs = job.get("needs", [])
        for other in [needs] if isinstance(needs, str) else needs:
            if other not in jobs:
                problems.append(f"job {name}: needs {other}, which is not there")
        for number, step in enumerate(job.get("steps", []), 1):
            if not isinstance(step, dict) or ("run" in step) == ("uses" in step):
                problems.append(f"job {name}, step {number}: needs either `run` or `uses`")
    return problems


def check(root: Path) -> list[str]:
    folder = root / ".github/workflows"
    files = sorted(p for p in folder.glob("*") if p.suffix in (".yml", ".yaml"))
    if not files:
        return [".github/workflows/: nothing was checked"]
    return [f"{path.relative_to(root).as_posix()}: {problem}" for path in files for problem in problems_in(path.read_text(encoding="utf-8"))]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0], allow_abbrev=False)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2])
    problems = check(parser.parse_args(argv).root.resolve())
    print("\n".join(problems) or "ok")
    return int(bool(problems))


if __name__ == "__main__":
    sys.exit(main())

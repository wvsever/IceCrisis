"""Run all producer tests on all CPUs: python run_tests.py [--workers N] [MODULE...], for example test_harbour.

Every test_*.py in af_producer/tests is found, so a new one runs without being named anywhere. A free worker takes the next test, the
longest first, so no CPU waits while another still has a whole group to do. Tests that share a fixture stay together.
Tests that need Blender itself skip themselves under its Python alone.
"""
import argparse
import importlib
import io
import os
import sys
import time
import unittest
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

HERE = Path(__file__).resolve().parent
TESTS = "af_producer.tests"
# Only the order depends on this, so a name that is out of date costs some waiting and nothing else.
LONGEST = ("test_items.ItemAssetTest", "test_structures.AssetTest", "test_producer", "test_every_option_of_", "test_levels_of_detail_", "test_every_choice_of_a_bridge_can_be_drawn",
           "test_levels_agree_and_get_lighter", "test_cached_and_parallel_builds_are_identical", "test_every_face_and_building_of_a_quay_can_be_drawn",
           "test_collections_vary_and_repeat", "test_claddings_and_ornaments_draw_at_every_level", "test_what_was_python_is_drawn_as_before",
           "test_every_design_has_levels_that_agree")


def units(module):
    """Names for unittest: single tests, or the whole class or module if a fixture belongs to it."""
    loaded = importlib.import_module(f"{TESTS}.{module}")
    if hasattr(loaded, "setUpModule"):
        return [f"{TESTS}.{module}"]
    made = []
    for name, case in vars(loaded).items():
        if isinstance(case, type) and issubclass(case, unittest.TestCase) and case.__module__ == loaded.__name__:
            tests = unittest.defaultTestLoader.getTestCaseNames(case); whole = f"{TESTS}.{module}.{name}"
            shared = case.setUpClass.__func__ is not unittest.TestCase.setUpClass.__func__
            made += [whole] if shared and tests else [f"{whole}.{test}" for test in tests]
    return made


def run(name):
    start, text = time.perf_counter(), io.StringIO()
    result = unittest.TextTestRunner(stream=text, verbosity=0).run(unittest.defaultTestLoader.loadTestsFromName(name))
    return name, time.perf_counter() - start, result.testsRun, len(result.skipped), result.wasSuccessful(), text.getvalue()


def place(name):
    return next((i for i, slow in enumerate(LONGEST) if f".{slow}" in name), len(LONGEST))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    # Not os.cpu_count() of a container, and not nproc, which answers with OMP_NUM_THREADS.
    parser.add_argument("--workers", type=int, default=len(os.sched_getaffinity(0)) if hasattr(os, "sched_getaffinity") else os.cpu_count())
    parser.add_argument("modules", nargs="*")
    a = parser.parse_args(argv); start = time.perf_counter()
    modules = a.modules or sorted(path.stem for path in (HERE / "af_producer" / "tests").glob("test_*.py"))
    todo = sorted((name for module in modules for name in units(module)), key=place)
    done = []
    with ProcessPoolExecutor(a.workers) as pool:
        for job in as_completed([pool.submit(run, name) for name in todo]):
            done.append(job.result()); name, _, _, _, good, text = done[-1]
            if not good:
                print(f"FAILED {name}\n{text}", flush=True)
    bad = [name for name, _, _, _, good, _ in done if not good]; ran = sum(x[2] for x in done)
    print("The longest:")
    for name, seconds, *_ in sorted(done, key=lambda x: -x[1])[:15]:
        print(f"{seconds:7.1f} s  {name.removeprefix(TESTS + '.')}")
    print(f"{ran} tests, {sum(x[3] for x in done)} skipped, {len(bad)} failed, in {time.perf_counter() - start:.0f} s with {a.workers} workers")
    return int(bool(bad) or not ran)


if __name__ == "__main__":
    sys.path.insert(0, str(HERE))
    raise SystemExit(main())

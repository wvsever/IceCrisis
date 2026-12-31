#!/usr/bin/env python3
"""Measure a Linux capture command's process tree without another CI runner."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import time


def parse_stat(raw):
    # comm is parenthesized and may contain spaces or closing parentheses.
    left, right = raw.index("("), raw.rindex(")")
    fields = raw[right + 1:].split()
    return int(raw[:left].strip()), int(fields[1]), raw[left + 1:right], int(fields[21])


def tree_sample(rows, root, page_size):
    children = {}
    for pid, ppid, name, rss in rows:
        children.setdefault(ppid, []).append((pid, name, rss))
    by_pid = {pid: (pid, name, rss) for pid, _, name, rss in rows}
    pending = [by_pid[root]] if root in by_pid else []
    seen = set()
    count = chromium_count = rss_bytes = chromium_bytes = 0
    while pending:
        pid, name, pages = pending.pop()
        if pid in seen:
            continue
        seen.add(pid)
        size = max(0, pages) * page_size
        count += 1
        rss_bytes += size
        if name.startswith(("chrome", "chromium")):
            chromium_count += 1
            chromium_bytes += size
        pending.extend(children.get(pid, ()))
    return dict(processCount=count, summedRssBytes=rss_bytes,
                chromiumNamedProcessCount=chromium_count, chromiumNamedSummedRssBytes=chromium_bytes)


def proc_rows():
    for path in Path("/proc").iterdir():
        if not path.name.isdecimal():
            continue
        try:
            yield parse_stat((path / "stat").read_text())
        except (OSError, ValueError, IndexError):
            # Processes may disappear during traversal or be inaccessible.
            continue


def run_capture(command, output, interval=0.5):
    started = time.monotonic()
    child = subprocess.Popen(command)
    samples = 0
    sample_errors = 0
    peak = {}
    page_size = os.sysconf("SC_PAGE_SIZE")
    while child.poll() is None:
        try:
            sample = tree_sample(list(proc_rows()), child.pid, page_size)
            if sample["processCount"]:
                samples += 1
                for name, value in sample.items():
                    peak[name] = max(peak.get(name, 0), value)
            else:
                sample_errors += 1
        except (OSError, ValueError, IndexError):
            sample_errors += 1
        try:
            child.wait(timeout=interval)
        except subprocess.TimeoutExpired:
            pass
    code = child.returncode
    report = dict(schemaVersion=1, scope="capture-command-descendants-linux-proc",
                  status="sampled" if samples else "unavailable",
                  checkout=os.environ.get("HEAD_SHA"), backend=os.environ.get("GPU_CI_BACKEND"),
                  intervalSeconds=interval, samples=samples, sampleErrors=sample_errors,
                  elapsedSeconds=round(time.monotonic()-started, 3), commandExitCode=code,
                  sampledPeaks=peak or None,
                  limitations=[
                      "Sampled RSS sums shared pages repeatedly; not unique physical memory or GPU allocation.",
                      "Peaks are lower bounds on sampled RSS sums; short-lived or reparented processes may be missed.",
                      "Chromium subset uses Linux process names, not an exhaustive browser identity check.",
                      "Includes the command tree (Playwright, browser and preview descendants); excludes unrelated runner processes.",
                      "Hard cancellation or timeout can prevent the report; no image or qualification claim."
                  ])
    try:
        with output.open("x") as stream:
            json.dump(report, stream, indent=2)
            stream.write("\n")
        print("[vpt-process-resources] " + json.dumps(report), flush=True)
    except OSError as error:
        print("VPT process resource report unavailable: " + str(error), flush=True)
    return code if code >= 0 else 128 - code


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("command", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    command = args.command[1:] if args.command[:1] == ["--"] else args.command
    if not command:
        parser.error("capture command required")
    # Sampling is advisory. On other systems run the original command unchanged.
    if not Path("/proc/self/stat").is_file():
        return subprocess.call(command)
    return run_capture(command, args.out)


if __name__ == "__main__":
    raise SystemExit(main())

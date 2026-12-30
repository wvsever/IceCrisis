"""Measure commands and merge measurements into one job summary. Standard library only, Linux and macOS.

Usage:
  python ci_report.py run --log STAGES.jsonl --name NAME [--cwd DIR] -- COMMAND...
  python ci_report.py summary --title TITLE [--log FILE]... [--timings FILE]... [--assets NAME=DIR]...
                              [--captures DIR]... [--json FILE] [--markdown FILE]

--timings takes the producer's timings.json or the build-report.json of scenes/build_landscape.py.
`run` appends wall time and peak RSS to the log and exits with the command's status.
`summary` reports what exists. An absent input is listed as not measured, never estimated.
"""

from __future__ import annotations

import argparse
import json
import os
import resource
import struct
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

RSS_METHOD = ("getrusage ru_maxrss of the largest waited-for process, not a sum. "
              "Browser subprocesses, such as Chromium's GPU process, are not included")


def run(log: Path, name: str, command: list[str], cwd: Path | None) -> int:
    start = time.perf_counter()
    try:
        status = subprocess.run(command, cwd=cwd, check=False).returncode
    except OSError as error:
        print(error, file=sys.stderr)
        status = 127
    seconds = time.perf_counter() - start
    peak = resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss / (1 << 20 if sys.platform == "darwin" else 1024)
    status = 128 - status if status < 0 else status
    log.parent.mkdir(parents=True, exist_ok=True)
    with log.open("a", encoding="utf-8") as file:
        file.write(json.dumps({"stage": name, "seconds": round(seconds, 2), "peakRssMiB": round(peak, 1),
                               "exitStatus": status}) + "\n")
    return status


def collect(title: str, logs: list[Path], timings: list[Path], assets: list[str], captures: list[Path]) -> dict[str, Any]:
    report: dict[str, Any] = {
        "schemaVersion": 1, "title": title, "commit": os.environ.get("HEAD_SHA") or None,
        "host": {"cpus": os.cpu_count(), "system": f"{os.uname().sysname} {os.uname().machine}"},
        "peakRssMethod": RSS_METHOD, "stages": [], "producer": [], "assets": [], "captures": [], "notMeasured": [],
    }

    def attempt(source: Path, read: Any) -> None:
        try:
            read()
        except (OSError, ValueError, KeyError, TypeError, AttributeError, struct.error) as error:
            report["notMeasured"].append(f"{source.name}: {type(error).__name__}")

    for log in logs:
        attempt(log, lambda: report["stages"].extend(json.loads(row) for row in log.read_text("utf-8").splitlines()))
    for file in timings:
        def read_timings() -> None:
            data = json.loads(file.read_text("utf-8"))
            peak = data["peakRssMiB"] if "peakRssMiB" in data else data["peakChildRssMiB"]
            report["producer"].append({
                "source": file.name, "profile": data["profile"], "totalSeconds": data["totalSeconds"], "peakRssMiB": peak,
                "stages": [{"stage": s["stage"], "seconds": s["seconds"], "peakRssMiB": s.get("peakRssMiB")} for s in data["stages"]]})
        attempt(file, read_timings)
    for item in assets:
        name, _, folder = item.partition("=")
        sizes: dict[str, list[int]] = {}
        for path in sorted(Path(folder).rglob("*")) if folder else []:
            if path.is_file() and not path.is_symlink():
                sizes.setdefault(path.suffix.lower() or "other", []).append(path.stat().st_size)
        if not sizes:
            report["notMeasured"].append(f"assets {name}: no files")
            continue
        report["assets"].append({"name": name, "files": sum(map(len, sizes.values())), "bytes": sum(map(sum, sizes.values())),
                                 "byType": {k: {"files": len(v), "bytes": sum(v)} for k, v in sorted(sizes.items())}})
    for directory in captures:
        attempt(directory / "captures.json", lambda: report["captures"].append(read_captures(directory)))
    return report


def read_captures(directory: Path) -> dict[str, Any]:
    summary = json.loads((directory / "captures.json").read_text("utf-8"))
    cases = []
    for entry in summary["cases"]:
        case = entry["caseId"]
        image, record = directory / f"{case}.png", directory / f"{case}.json"
        receipt = (json.loads(record.read_text("utf-8")).get("receipt") if record.is_file() else None) or {}
        cases.append({"caseId": case, "passed": entry["passed"], "backend": entry["backend"],
                      "pngBytes": image.stat().st_size if image.is_file() else None,
                      "totalMs": (receipt.get("timingsMs") or {}).get("totalMs"),
                      "frameMs": (receipt.get("timingsMs") or {}).get("frameMs"),
                      "triangles": (receipt.get("frame") or {}).get("triangles")})
    return {"directory": directory.name, "backend": summary["backend"], "sceneRevision": summary["sceneRevision"],
            "requested": len(summary["expected"]), "captured": sum(c["pngBytes"] is not None for c in cases),
            "passed": sum(c["passed"] is True for c in cases), "cases": cases}


def cell(value: Any) -> str:
    """Text that cannot leave its table cell or become markup."""
    if value is None:
        return "not measured"
    text = "".join(c if c.isprintable() else " " for c in str(value))
    for old, new in (("&", "&amp;"), ("<", "&lt;"), ("|", "&#124;"), ("`", "&#96;"), ("[", "&#91;"), ("*", "&#42;"), ("@", "&#64;")):
        text = text.replace(old, new)
    return text


def table(head: list[str], rows: list[list[Any]]) -> list[str]:
    return ["| " + " | ".join(head) + " |", "|" + " --- |" * len(head),
            *("| " + " | ".join(map(cell, row)) + " |" for row in rows), ""]


def megabytes(size: int | None) -> str | None:
    return None if size is None else f"{size / 1e6:.2f} MB"


def markdown(report: dict[str, Any]) -> str:
    host = report["host"]
    out = [f"## {cell(report['title'])}", "",
           f"Commit {cell(report['commit'] or 'not given')} on {cell(host['system'])}, {cell(host['cpus'])} CPUs. All values are measured.", ""]
    if report["stages"]:
        out += table(["Stage", "Seconds", "Peak RSS (MiB)", "Exit"],
                     [[s.get("stage"), s.get("seconds"), s.get("peakRssMiB"), s.get("exitStatus")] for s in report["stages"]])
    for producer in report["producer"]:
        out += [f"### {cell(producer['source'])}, {cell(producer['profile'])} profile", ""]
        out += table(["Stage", "Seconds", "Peak RSS so far (MiB)"],
                     [[s["stage"], s["seconds"], s["peakRssMiB"]] for s in producer["stages"]]
                     + [["total", producer["totalSeconds"], producer["peakRssMiB"]]])
    if report["assets"]:
        out += table(["Assets", "Files", "Size", "By type"],
                     [[a["name"], a["files"], megabytes(a["bytes"]),
                       ", ".join(f"{k} {megabytes(v['bytes'])}" for k, v in a["byType"].items())] for a in report["assets"]])
    for capture in report["captures"]:
        out += [f"### Captures: {capture['passed']} passed, {capture['captured']} captured, {capture['requested']} requested", ""]
        out += table(["Case", "Passed", "Backend", "PNG", "Total (ms)", "Frame (ms)", "Triangles"],
                     [[c["caseId"], "yes" if c["passed"] is True else "no", c["backend"], megabytes(c["pngBytes"]),
                       c["totalMs"], c["frameMs"], c["triangles"]] for c in capture["cases"]])
        out += ["CPU software rendering times say nothing about hardware performance.", ""]
    if report["notMeasured"]:
        out += ["Not measured: " + "; ".join(map(cell, report["notMeasured"])) + ".", ""]
    if report["stages"] or report["producer"]:
        out += [f"Peak RSS: {report['peakRssMethod']}.", ""]
    return "\n".join(out)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    actions = parser.add_subparsers(dest="action", required=True)
    one = actions.add_parser("run")
    one.add_argument("--log", type=Path, required=True)
    one.add_argument("--name", required=True)
    one.add_argument("--cwd", type=Path)
    one.add_argument("command", nargs="+")
    many = actions.add_parser("summary")
    many.add_argument("--title", required=True)
    many.add_argument("--log", type=Path, action="append", default=[])
    many.add_argument("--timings", type=Path, action="append", default=[])
    many.add_argument("--assets", action="append", default=[], metavar="NAME=DIR")
    many.add_argument("--captures", type=Path, action="append", default=[])
    many.add_argument("--json", type=Path)
    many.add_argument("--markdown", type=Path, help="appended to, so $GITHUB_STEP_SUMMARY works")
    a = parser.parse_args(argv)
    if a.action == "run":
        return run(a.log, a.name, a.command, a.cwd)
    report = collect(a.title, a.log, a.timings, a.assets, a.captures)
    text = markdown(report)
    if a.json:
        a.json.parent.mkdir(parents=True, exist_ok=True)
        a.json.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    if a.markdown:
        with a.markdown.open("a", encoding="utf-8") as file:
            file.write(text + "\n")
    print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""Build a landscape, photograph it twice and lay the pictures beside those of an earlier run: one turn of the loop
generate, render, inspect, correct.

    python scenes/review_landscape.py --out DIR [--before EARLIER_DIR] [--scene AF-LANDSCAPE-001] [--cases camera:light,...]
        [--quality preview|inspection|full] [--size WIDTHxHEIGHT] [--samples N] [--seed N] [--threads N] [--renderers cycles,webgpu] [--allow-dirty] [--cache DIR | --no-cache] [--package PACKAGE]

Every case is drawn with Cycles (producer/af_producer/blender_scene.py) and in the software WebGPU viewer (runtime/capture.mjs),
from the same camera and in the same size. Land, structures and pictures come from the cache of build_landscape.py while nothing
they depend on has changed. --package photographs an existing package and builds nothing.

DIR/sheet.png shows each case before, after and the difference; DIR/sheet.html is the same with links to the pictures.
DIR/review.json holds sizes of the differences, places that may be wrong, settings, times and hashes. Each picture keeps the receipt of
its renderer beside it. The marks on the sheet come from simple measures and prove nothing: look at the picture.

Run it with Blender's own Python, as build_landscape.py. `npm ci` in runtime/ comes first; setup_cloud.sh does both.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import signal
import subprocess
import sys
import time
from pathlib import Path

import build_landscape as b
from review_cache import package_identity, inspect_picture, restore_picture, sha

ROOT = b.ROOT
RUNTIME = ROOT / "runtime"
sys.path.insert(0, str(ROOT / "producer"))
from af_producer.render_quality import QUALITY, review_settings, water_scattering_density
VIEWER = ("src", "index.html", "main.js", "capture.mjs", "vite.config.js", "package-lock.json", "tools/browser.mjs", "tools/preview.mjs", "tools/serve.mjs")
# A close view: it shows the surfaces. Name a wide one too with --cases when shapes change.
CASES = {"AF-LANDSCAPE-001": "fjord-coast:clear-daylight", "AF-LANDSCAPE-002": "settlement-village:afternoon-daylight",
         "AF-LANDSCAPE-004": "bay-bears:clear-daylight", "AF-LANDSCAPE-005": "home-ice:clear-daylight",
         "AF-LANDSCAPE-006": "office-yard:clear-daylight",
         "AF-LANDSCAPE-008": "harbour-boat:afternoon-daylight", "AF-LANDSCAPE-009": "estate-lane:afternoon-daylight"}
# What a descriptor says about where it came from, and not about how it looks.
ORIGIN = {"revision", "contentSha256", "producer", "dependencies", "limitations", "adapters", "sources", "licence", "stage", "stageReceipt", "title",
          "clearanceAnchors", "visualCollisionHints", "anchors", "defects", "measurements", "build", "cameras", "lightingProfiles"}


def read(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def appearance(value):
    """A descriptor without its origin, so that a new commit that changes nothing visible is the same landscape."""
    if isinstance(value, dict):
        return {k: appearance(v) for k, v in value.items() if k not in ORIGIN}
    return [appearance(v) for v in value] if isinstance(value, list) else value


def contents(package: Path) -> tuple[dict, dict]:
    """The scene of a package, and everything in the package that can show in a picture, but for cameras and lights."""
    def descriptor(reference):
        return read(package / reference["assetId"] / reference["revision"] / "descriptor.json")
    scene = descriptor(read(package / "af-package.json")["scene"])
    assets = [appearance(descriptor(d)) for d in scene["dependencies"]]
    for asset in assets:
        asset["files"] = [f for f in asset["files"] if f["role"] != "metadata"]
    return scene, {"scene": appearance(scene), "assets": assets}


def names(case: str) -> list[str]:
    """Files of a picture: itself and its receipt."""
    return [f"{case.replace(':', '--')}{end}" for end in (".png", ".json")]


def plan(scene: dict, text: str) -> list[tuple[str, dict, dict]]:
    cameras, lights = ({item["id"]: item for item in scene[key]} for key in ("cameras", "lightingProfiles"))
    cases = []
    for case in text.split(","):
        camera, _, light = case.partition(":")
        if camera not in cameras or light not in lights:
            raise b.BuildError(f"unknown case {case}; cameras {', '.join(cameras)}; lights {', '.join(lights)}")
        if case in (known[0] for known in cases):
            raise b.BuildError(f"case {case} is asked for twice")
        cases.append((case, cameras[camera], lights[light]))
    return cases


def blender() -> str:
    found = os.environ.get("AF_BLENDER") or str(Path(sys.executable).resolve().parents[3] / "blender")
    if not Path(found).is_file():
        raise b.BuildError("no Blender: run setup_cloud.sh, source its env.sh and use $AF_BLENDER_PYTHON")
    return found


def display(command: list[str]) -> list[str]:
    return ["xvfb-run", "-a", "-s", "-screen 0 1920x1080x24", *command] if shutil.which("xvfb-run") else command


def draw_cycles(run, package: Path, folder: Path, cases: list[str], a) -> None:
    run([blender(), "-b", "--factory-startup", "-P", str(ROOT / "producer/af_producer/blender_scene.py"), "--", "--package", str(package),
         "--out", str(folder), "--cases", ",".join(cases), "--size", a.size, "--samples", str(a.samples),
         "--quality", a.quality, "--seed", str(a.seed), "--threads", str(a.threads),
         "--water-scattering", str(getattr(a, "water_scattering", 0.0))], ROOT)
    report = read(folder / "renders.json")
    for case in report.pop("cases"):                            # one receipt per picture, as the viewer writes them
        (folder / f"{case['caseId']}.json").write_text(json.dumps({**report, **case}, indent=2) + "\n", encoding="utf-8")


def draw_webgpu(run, package: Path, folder: Path, cases: list[str], a) -> None:
    run(display(["node", str(RUNTIME / "tools/preview.mjs"), "--package", str(package), "--out", str(folder), "--cases", ",".join(cases),
                 "--size", a.size]), RUNTIME)


DRAW = {"cycles": draw_cycles, "webgpu": draw_webgpu}


def cycle_settings(a):
    return {"quality": a.quality, "samples": a.samples, "seed": a.seed, "threads": a.threads,
            "waterScattering": getattr(a, "water_scattering", 0.0)}


def review(a) -> dict:
    begin, out = time.perf_counter(), a.out.resolve()
    if out.is_relative_to(ROOT.parent) or (out.exists() and any(out.iterdir())):
        raise b.BuildError(f"--out must be new or empty and outside the repository: {out}")
    before = read(a.before / "review.json") if a.before else None
    if before and before["size"] != a.size:
        raise b.BuildError(f"the earlier pictures are {before['size']}, not {a.size}")
    directory = None if a.no_cache else b.cache_directory(a.cache)
    camera_plan = getattr(a, "camera_plan", None)
    decoration_plan = getattr(a, "decoration_plan", None)
    if a.package and (camera_plan or decoration_plan):
        raise b.BuildError("a camera or decoration plan requires a new package; cannot alter an existing revision")
    if a.package:
        package, built = a.package.resolve(), None
        out.mkdir(parents=True, exist_ok=True)
    else:
        built = b.build(out / "landscape", "full", a.allow_dirty, a.scene, directory, camera_plan=camera_plan,
                        **({"decoration_plan": decoration_plan} if decoration_plan is not None else {}))
        (out / "landscape" / "build-report.json").write_text(json.dumps(built, indent=2) + "\n", encoding="utf-8")
        package = out / "landscape" / "package"
    from af_producer.cache import Cache, _files, digest, forget
    cache, run = Cache(directory), b.Runner(str(directory or ""))
    for name in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS"):     # Cycles and the browser may use every CPU
        run.environment.pop(name)
    run.environment["PYTHONPATH"] = str(ROOT / "contracts")
    scene, _ = contents(package)
    identity = package_identity(package)
    commit = b.git("rev-parse", "HEAD")
    run.environment["AF_COMMIT"] = commit
    cases = plan(scene, a.cases or CASES.get(scene["sceneId"], ""))
    renderers = a.renderers.split(",")
    browser = (run(["node", "--input-type=module", "-e", "import { loadPlaywright } from './tools/browser.mjs';"
                    "console.log(process.env.AF_CHROMIUM || loadPlaywright().chromium.executablePath())"], RUNTIME).strip()
               if "webgpu" in renderers else None)
    tools = {"cycles": lambda: {"blender": run([blender(), "-b", "--version"], ROOT).splitlines()[0],
                               "binarySha256": sha(Path(blender())), "settings": cycle_settings(a)},
             "webgpu": lambda: {"viewer": digest(tuple(f for name in VIEWER for f in _files(RUNTIME / name))),
                               "browser": browser, "binarySha256": sha(Path(browser)),
                               "node": run(["node", "--version"], RUNTIME).strip()}}

    def keys(renderer):
        forget()
        tool = tools[renderer]()
        return {case: cache.key("picture-exact-v1", ["blender_scene"] if renderer == "cycles" else [],
                                renderer=renderer, tool=tool, size=a.size, camera=camera, light=light,
                                package=identity, sceneRevision=scene["revision"], commit=commit) for case, camera, light in cases}
    pictures, seconds = {}, {"build": built["totalSeconds"] if built else 0}
    expected = {"identity": identity, "revision": scene["revision"], "commit": commit,
                "size": a.size, "settings": cycle_settings(a)}
    inputs = {case: (camera, light) for case, camera, light in cases}

    def photograph(renderer):
        start, folder = time.perf_counter(), out / renderer
        folder.mkdir()
        kept = {case for case, key in wanted[renderer].items()
                if restore_picture(cache, key, folder, case, renderer, **expected)}
        missing = [case for case in wanted[renderer] if case not in kept]
        if missing:
            DRAW[renderer](run, package, out / f".{renderer}", missing, a)
            for case in missing:
                for name in names(case):
                    (out / f".{renderer}" / name).rename(folder / name)
            shutil.rmtree(out / f".{renderer}")
        pictures[renderer] = [{"renderer": renderer, "case": case, "image": f"{renderer}/{names(case)[0]}", "key": key, "reused": case in kept}
                              | {"camera": inputs[case][0], "lighting": inputs[case][1]}
                              | inspect_picture(folder, case, renderer, **expected)
                              for case, key in wanted[renderer].items()]
        seconds[renderer] = round(time.perf_counter() - start, 1)
        print(f"{renderer:<11}{seconds[renderer]:>8.2f} s  {len(missing)} drawn, {len(kept)} from the cache", flush=True)

    wanted = {renderer: keys(renderer) for renderer in renderers}
    for renderer in renderers:                                  # in turn: each of them keeps every CPU busy
        photograph(renderer)
        if package_identity(package) != identity:
            raise b.BuildError("package changed during review; refusing to publish cache entries")
        if keys(renderer) == wanted[renderer]:                  # nobody changed the renderer while it was being used
            for p in pictures[renderer]:
                if not p["reused"]:
                    cache.put(p["key"], out / renderer, names(p["case"]), f"{renderer} {p['case']}")
    cache.trim()
    result = {"scene": scene["sceneId"], "sceneRevision": scene["revision"], "commit": commit, "packageIdentity": identity, "cacheMode": "exact-revision", "size": a.size,
              "samples": a.samples, "cyclesSettings": cycle_settings(a), "before": str(a.before.resolve()) if before else None, "seconds": seconds, "pictures": [p for renderer in renderers for p in pictures[renderer]]}
    (out / "review.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    start = time.perf_counter()
    print(run(display(["node", str(RUNTIME / "compare.mjs"), "--out", str(out)]), RUNTIME), end="")
    result = read(out / "review.json")
    result["seconds"] |= {"compare": round(time.perf_counter() - start, 1), "total": round(time.perf_counter() - begin, 1)}
    (out / "review.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0], allow_abbrev=False)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--before", type=Path, help="DIR of an earlier run, to compare with")
    parser.add_argument("--scene", choices=b.SCENES, default=b.SCENES[0])
    parser.add_argument("--package", type=Path, help="photograph this package instead of building one")
    parser.add_argument("--camera-plan", type=Path, help="append explicit cameras when building a new scene package")
    parser.add_argument("--decoration-plan", type=Path, help="append baseline-bound decorative proposals to a new DEV review package")
    parser.add_argument("--cases", help="camera:light,...; default one close view")
    parser.add_argument("--quality", choices=QUALITY, default="preview", help="Cycles path-tracing profile")
    parser.add_argument("--size", help="WIDTHxHEIGHT for both renderers; defaults to the chosen profile")
    parser.add_argument("--samples", type=int, help="override Cycles sample limit")
    parser.add_argument("--seed", type=int, default=1, help="Cycles sampling seed")
    parser.add_argument("--threads", type=int, default=0, help="Cycles CPU threads; 0 uses all available")
    parser.add_argument("--water-scattering", type=water_scattering_density, default=0.0, help="experimental Cycles scattering coefficient per metre")
    parser.add_argument("--renderers", default="cycles,webgpu", choices=("cycles,webgpu", "cycles", "webgpu"))
    parser.add_argument("--allow-dirty", action="store_true", help="build uncommitted work")
    parser.add_argument("--cache", type=Path)
    parser.add_argument("--no-cache", action="store_true")
    a = parser.parse_args()
    try:
        vars(a).update(review_settings(a.quality, a.size, a.samples, a.seed, a.threads))
    except ValueError as error:
        parser.error(str(error))
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    try:
        result = review(a)
    except (b.BuildError, subprocess.CalledProcessError, OSError, ValueError, KeyError, TypeError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    print(f"total      {result['seconds']['total']:>8.2f} s\n{a.out / 'sheet.png'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

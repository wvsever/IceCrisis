"""Produce complete, canonically validated Arctic Leap candidates from source code.

Writes <out>/candidates/<category>/<id>/<revision>/ outside the repository. It never
publishes, leases, accepts or promotes anything; see docs/producer.md.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time

from factory_paths import ROOT as REPOSITORY

HERE = Path(__file__).resolve().parent
MANIFEST = json.loads((HERE / "manifest.json").read_text())
# The cars are made by producer/vehicle.py and producer/rally_car.py with NumPy alone, without the Blender worker. test_vehicle.py and test_rally_car.py check them.
OWN_SCRIPT = frozenset({"arctic-pickup", "rally-car"})
SPECS = {a["id"]: a for a in MANIFEST["assets"] if a["id"] not in OWN_SCRIPT}
BLENDER = "4.5.14"
VALIDATE = """
const fs=require('fs'),v=require('./validate.cjs'),[dir,id]=process.argv.slice(1);
const spec=require('./manifest.json').assets.find(a=>a.id===id);
v.validateCandidate(dir,spec).then(r=>console.log(JSON.stringify(r))).catch(e=>{console.error(e.message);process.exitCode=1;});
"""
REVISION = "process.stdout.write(require('./validate.cjs').revision(JSON.parse(require('fs').readFileSync(0,'utf8'))))"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def environment(home):
    env = {k: v for k, v in os.environ.items() if k in {"PATH", "LANG", "LC_ALL", "SYSTEMROOT"}}
    return dict(env, HOME=str(home), BLENDER_USER_CONFIG=str(home / "config"), PYTHONDONTWRITEBYTECODE="1", OPENBLAS_NUM_THREADS="1")


def blender_worker(blender, home, *args):
    # One thread: Blender accumulates tangents across threads, so more would change the last bits.
    result = subprocess.run(
        [str(blender), "--background", "--factory-startup", "--disable-autoexec", "--threads", "1",
         "--python-exit-code", "1", "--python", str(HERE / "producer" / "worker.py"), "--", *map(str, args)],
        env=environment(home), timeout=900, capture_output=True, text=True)
    require(result.returncode == 0, "Producer failed:\n" + (result.stdout + result.stderr)[-4000:])
    # The worker emits measurements outside deterministic asset facts. Forward
    # only these structured lines, not the entire captured Blender log.
    for line in result.stdout.splitlines():
        if line.startswith("BEAR_PERF "):
            print(line, flush=True)



def node(script, *args, data=None):
    result = subprocess.run(["node", "-e", script, *map(str, args)], cwd=HERE, input=data, timeout=180,
                            capture_output=True, text=True)
    require(result.returncode == 0, "Canonical validator: " + result.stderr.strip()[-4000:])
    return result.stdout


def describe(asset, folder, facts, author, license_name):
    """Descriptor fields shared by both contracts, then the kind-specific ones."""
    spec = SPECS[asset]
    m = {"schemaVersion": 1, "id": asset, "author": author, "license": license_name,
         # Part of every revision, so this text stays when the producer moves.
         "provenance": "Authored procedurally by games/arctic-leap/factory/producer; no third-party geometry, "
                       "textures, recordings or generative-model output. Draft for independent artistic review.",
         "dependencies": []}
    if spec["kind"] == "model":
        m.update(exporter="Blender " + BLENDER + " glTF exporter", units=MANIFEST["units"],
                 orientation=MANIFEST["coordinateSystem"], origin=facts["origin"], collision=facts["collision"],
                 runtime={"path": "model.glb", "sha256": sha(folder / "model.glb")},
                 source={"path": "master.blend", "sha256": sha(folder / "master.blend")})
    else:
        files = {f["role"]: f for f in facts["files"]}
        require(set(files) == set(spec["roles"]), "Producer roles do not match the manifest: " + asset)
        m.update(kind=spec["kind"], exporter="Arctic Leap producer (numpy)", layout=facts["layout"],
                 files=[{"role": r, **{k: {"path": files[r][k], "sha256": sha(folder / files[r][k])}
                                       for k in ("runtime", "source")}} for r in spec["roles"]])
    m["revision"] = node(REVISION, data=json.dumps(m))
    return m


def install(staged, out, spec):
    """Place a validated candidate atomically; an existing folder must validate again."""
    parent = out / "candidates" / spec["category"] / spec["id"]
    parent.mkdir(parents=True, exist_ok=True)
    real = parent.resolve()
    require(real.is_relative_to(out) and not real.is_relative_to(REPOSITORY), "Output path escapes the output folder")
    destination = parent / staged.name
    if destination.exists():
        node(VALIDATE, destination, spec["id"])
        return destination
    with tempfile.TemporaryDirectory(prefix=".incomplete-", dir=parent) as tmp:
        shutil.copytree(staged, Path(tmp) / staged.name).rename(destination)
    return destination


def produce(asset, blender, out, author, license_name):
    """Build in private staging; only a validated candidate is moved into place."""
    started, spec = time.monotonic(), SPECS[asset]
    with tempfile.TemporaryDirectory(prefix="arctic-produce-") as tmp:
        home, folder = Path(tmp) / "home", Path(tmp) / "asset"
        home.mkdir(), folder.mkdir()
        blender_worker(blender, home, "--asset", asset, "--folder", folder)
        facts = json.loads((folder / "facts.json").read_text())
        (folder / "facts.json").unlink()
        row = {"id": asset, "kind": spec["kind"]}
        if spec["kind"] == "model":
            # A fresh process must reproduce the runtime from the saved master, byte for byte.
            require(facts["report"]["blender"].split()[0] == BLENDER, "Producer requires Blender " + BLENDER)
            again = Path(tmp) / "again.glb"
            blender_worker(blender, home, "--asset", asset, "--folder", folder, "--reexport", again)
            require(again.read_bytes() == (folder / "model.glb").read_bytes(), "Master does not reproduce its GLB: " + asset)
            row["masterReproducesRuntime"] = True
        m = describe(asset, folder, facts, author, license_name)
        (folder / "candidate.json").write_text(json.dumps(m, indent=2, sort_keys=True) + "\n")
        staged = Path(tmp) / m["revision"]
        folder.rename(staged)
        result = json.loads(node(VALIDATE, staged, asset))
        require(result["id"] == asset and result["revision"] == m["revision"], "Validator identity mismatch")
        destination = install(staged, out, spec)
        metrics = result["metrics"]
        if spec["kind"] == "model":
            row.update({k: metrics[k] for k in ("dimensions", "triangles", "drawCalls", "textureBytes", "clips")})
        row.update(revision=m["revision"], path=str(destination.relative_to(out)),
                   runtimeBytes=sum((destination / p).stat().st_size for p in
                                    ([m["runtime"]["path"]] if "runtime" in m else [f["runtime"]["path"] for f in m["files"]])),
                   structuralValidation=True, elapsedSeconds=round(time.monotonic() - started, 1))
    return row


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--blender", type=Path, required=True, help="Pinned Blender %s executable" % BLENDER)
    parser.add_argument("--out", type=Path, required=True, help="Output folder outside the repository")
    parser.add_argument("--asset", action="append", choices=sorted(SPECS), help="Repeatable; default is all assets")
    parser.add_argument("--jobs", type=int, default=2, help="Parallel builds (about 2 GB of memory each)")
    parser.add_argument("--author", default="IceCrisis Arctic Leap Factory")
    parser.add_argument("--license", default="Proprietary - IceCrisis project")
    args = parser.parse_args()
    out = args.out.resolve()
    require(not out.is_relative_to(REPOSITORY), "Output must remain outside the repository")
    require(1 <= args.jobs <= 16, "Use between 1 and 16 jobs")
    out.mkdir(parents=True, exist_ok=True)
    rows, failures = [], {}

    def attempt(asset):
        try:
            return asset, produce(asset, args.blender.resolve(), out, args.author, args.license), None
        except (ValueError, OSError, subprocess.SubprocessError) as exc:
            return asset, None, str(exc)
    with ThreadPoolExecutor(args.jobs) as pool:
        for asset, row, error in pool.map(attempt, dict.fromkeys(args.asset or SPECS)):
            print(("ok    " if row else "FAIL  ") + asset + ("  %.1fs" % row["elapsedSeconds"] if row else "\n" + error), flush=True)
            if row:
                rows.append(row)
            else:
                failures[asset] = error
    missing = [a for a in SPECS if a not in {r["id"] for r in rows}]
    selection = {r["id"]: r["revision"] for r in rows}
    models = [r for r in rows if r["kind"] == "model"]
    report = {"schemaVersion": 1, "assets": rows, "failures": failures, "notProduced": missing, "selection": selection,
              "totals": {"triangles": sum(r["triangles"] for r in models), "drawCalls": sum(r["drawCalls"] for r in models),
                         "runtimeBytes": sum(r["runtimeBytes"] for r in rows),
                         "provisionalPayloadBudgetBytes": MANIFEST["budgets"]["desktop"]["initialPayloadBytes"]},
              "published": False, "artisticAcceptance": False, "runtimeAcceptance": False, "releaseReady": False}
    (out / "production.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report["totals"]))
    raise SystemExit(1 if failures else 0)


if __name__ == "__main__":
    main()

"""Build one asset, or re-export its saved master, inside Blender's Python."""
import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))  # trusted sibling modules


def pair(folder, role, master, runtime, suffix):
    """Write a master and runtime file for one role and describe them."""
    names = {"runtime": role + suffix, "source": role + "-master" + suffix}
    (folder / names["runtime"]).write_bytes(runtime)
    (folder / names["source"]).write_bytes(master)
    return {"role": role, **names}


def build(asset, folder):
    if asset == "polar-bear-cub":
        import bear
        make = bear.build
    elif asset == "polar-bear-young":
        import bear
        def make():
            return bear.build(young=True)
    elif asset == "arctic-fish":
        import fish
        make = fish.build
    elif asset in ("ice-floe-a", "ice-floe-b", "ice-floe-c", "ice-floe-d", "ice-floe-e"):
        import ice
        def make():
            return ice.floe(asset)
    elif asset == "iceberg":
        import ice
        make = ice.iceberg
    else:
        make = None
    if make:
        import blender_io
        profile = None
        if asset == "polar-bear-cub":
            from bear_perf import StageProfile
            profile = StageProfile("bear-worker")
        facts = make()
        if profile:
            profile.mark("model-build")
        report = blender_io.report()
        if profile:
            profile.mark("scene-report")
        blender_io.save(folder / "master.blend")
        if profile:
            profile.mark("master-save")
        blender_io.reexport(folder / "master.blend", folder / "model.glb")
        if profile:
            profile.mark("runtime-reexport")
        return {**facts, "report": report}
    if asset in ("arctic-ambience", "gameplay-effects"):
        import audio
        # PCM is already the runtime format, so master and runtime carry the same samples.
        return {"files": [pair(folder, r, b, b, ".wav") for r, b in audio.tracks(asset).items()], "layout": None}
    import flat
    layout = None
    if asset in flat.MATERIALS:
        maps = flat.MATERIALS[asset]()
    elif asset in flat.EFFECTS:
        maps, layout = flat.EFFECTS[asset]()
    elif asset == "game-hud":
        maps = flat.hud()
    else:
        raise SystemExit("No producer for " + asset)
    return {"files": [pair(folder, r, m, small, ".png") for r, (m, small) in maps.items()], "layout": layout}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--asset", required=True)
    parser.add_argument("--folder", type=Path, required=True)
    parser.add_argument("--reexport", type=Path, help="Only export this existing master to the given GLB path")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    if args.reexport:
        import blender_io
        blender_io.reexport(args.folder / "master.blend", args.reexport)
        return
    facts = build(args.asset, args.folder)
    (args.folder / "facts.json").write_text(json.dumps(facts))


if __name__ == "__main__":
    main()

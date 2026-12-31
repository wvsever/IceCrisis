"""Review-only integrated torso-v3/coat factorial slice on one immutable checkout."""
import argparse
from pathlib import Path
import subprocess
import sys

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
LANE = HERE.parent
COAT = LANE / "fr2-01-coat-integration-v1"
TORSO = LANE / "pb-02/torso-v3/torso_refinement.py"
MEASURE = LANE / "pb-02/torso-v3-review-v1"
FACTORY = LANE.parents[4] / "3d-factory"
sys.path[:0] = [str(FACTORY), str(FACTORY / "producer"), str(COAT), str(TORSO.parent), str(LANE / "pb-02/torso-v2"), str(MEASURE)]
import review as coat
import pb11_assemble as assembly

VARIANTS = {
    "coat-control": (False, True),
    "torso-winding-only": (True, False),
    "torso-coat": (True, True),
}
require, sha, read, write = coat.require, coat.sha, coat.read, coat.write


def inputs():
    return coat.inputs() + [
        {"path": p.relative_to(coat.REPO).as_posix(), "sha256": sha(p)}
        for p in (Path(__file__), TORSO, MEASURE / "measure_body.py",
                  LANE / "pb-02/torso-v2/measure_contours.py")
    ]


def components(original, variant, enabled):
    return original(variant) + [(TORSO, enabled)]


def build(args):
    import core
    import bear_rig
    import bear_coat
    import adult_body_profile as torso
    import torso_refinement
    from atlas_coverage_profile import wrap
    enabled, atlas = VARIANTS[args.variant]
    builder = coat.load_unique("fr2_torso_winding_builder", coat.WINDING / "build_winding.py")
    original_field, original_components = torso.review_field, assembly.expected_components
    original_bake, saved = core.rasterize, sys.argv
    calls = {"configured": 0, "evaluated": 0}
    records = []

    def compose(baseline, shift):
        calls["configured"] += 1
        field = original_field(baseline, shift)
        if enabled:
            field = torso_refinement.review_field(field, shift)

        def evaluate(points):
            calls["evaluated"] += 1
            return field(points)
        return evaluate

    try:
        torso.review_field = compose
        assembly.expected_components = lambda variant: components(original_components, variant, enabled)
        core.rasterize = wrap(original_bake, bear_rig.reach, bear_coat.FUR, atlas, records)
        sys.argv = [str(coat.WINDING / "build_winding.py"), "--", "--expected-head",
                    args.head, "--variant", "winding", "--out", str(args.out)]
        builder.main()
    finally:
        torso.review_field, assembly.expected_components = original_field, original_components
        core.rasterize, sys.argv = original_bake, saved
    require(calls["configured"] == 1 and calls["evaluated"] > 0 and len(records) == 1,
            "Expected one actual torso configuration and atlas bake")
    # Retain even zero-witness diagnostics after a topology remap. A zero-witness
    # result is NOT evidence that the old artifact is fixed, and blocks qualification.
    write(args.out / "torso-coat-review.json", {
        "head": args.head, "variant": args.variant, "torsoApplied": enabled,
        "atlasApplied": atlas, "fieldCalls": calls, "inputs": inputs(),
        "assemblySha256": sha(args.out / "assembly.json"),
        "windingSha256": sha(args.out / "winding-review.json"),
        "guardSha256": sha(args.out / "guard-review.json"),
        "coverage": records[0], "artisticAcceptance": False, "runtimeAcceptance": False,
    })


def verify_atlas_pair(before, after):
    for key in ("originalMaskSha256", "proposedTexels", "rescuedTriangles",
                "skippedConflicts", "witnesses"):
        require(before[key] == after[key], "Unmatched remapped atlas witness: " + key)
    require(before["addedTexels"] == 0 and before["resultMaskSha256"] == before["originalMaskSha256"],
            "Atlas-off control modified the bake")
    require(after["addedTexels"] == after["proposedTexels"] > 0
            and after["resultMaskSha256"] != after["originalMaskSha256"]
            and after["rescuedTriangles"] >= 2,
            "Remapped atlas has insufficient isolated witnesses; review actual face images before changing the profile")


def verify(args):
    import pb11_qualify_assembly as qualification
    from verify_winding import guard_export, read_glb
    from measure_body import measure, compare
    qualified, reports, guards, winding, visuals = {}, {}, {}, {}, {}
    original = qualification.expected_components
    qualification.RENDER_MODES = coat.MODES
    for variant, (enabled, atlas) in VARIANTS.items():
        folder = args.out / variant
        r = read(folder / "torso-coat-review.json")
        require(r["head"] == args.head and r["variant"] == variant and r["torsoApplied"] is enabled
                and r["atlasApplied"] is atlas and r["inputs"] == inputs()
                and r["fieldCalls"]["configured"] == 1 and r["fieldCalls"]["evaluated"] > 0
                and r["assemblySha256"] == sha(folder / "assembly.json")
                and r["windingSha256"] == sha(folder / "winding-review.json")
                and r["guardSha256"] == sha(folder / "guard-review.json")
                and not r["artisticAcceptance"] and not r["runtimeAcceptance"], "Integration receipt mismatch")
        reports[variant] = r
        a = read(folder / "assembly.json")
        visuals[variant] = a
        winding[variant] = read(folder / "winding-review.json")["orientation"]
        guards[variant] = read(folder / "guard-review.json")["cards"]
        w = winding[variant]
        require(w["triangles"] > 0 and w["reversedBefore"] == w["triangles"]
                and w["reversedAfter"] == 0, "Guard winding not corrected")
        try:
            qualification.expected_components = lambda v: components(original, v, enabled)
            qualified[variant] = qualification.qualify(folder, args.head, "frost", args.blender.resolve())
        finally:
            qualification.expected_components = original
    base, off, on = VARIANTS
    for v in (off, on):
        for key in ("producerInputs", "headFraction", "blender"):
            require(visuals[base][key] == visuals[v][key], "Unmatched " + key)
        require(visuals[base]["componentInputs"][:-1] == visuals[v]["componentInputs"][:-1],
                "Non-torso components changed")
        for key in ("profile", "resolution", "views", "lights", "renderInputs"):
            require(visuals[base]["visualReview"][key] == visuals[v]["visualReview"][key],
                    "Unmatched visual configuration: " + key)
    require(visuals[off]["componentInputs"] == visuals[on]["componentInputs"]
            and winding[off] == winding[on] and guards[off] == guards[on]
            and visuals[off]["visualReview"]["groomStatistics"] == visuals[on]["visualReview"]["groomStatistics"],
            "Atlas intervention changed the remapped guard/geometry recipe")
    original_bake = reports[base]["coverage"]
    require(original_bake["addedTexels"] == original_bake["proposedTexels"] > 0
            and original_bake["rescuedTriangles"] >= 2
            and original_bake["originalMaskSha256"] != original_bake["resultMaskSha256"],
            "Coat control did not exercise the existing atlas correction")
    verify_atlas_pair(reports[off]["coverage"], reports[on]["coverage"])
    glbs = {v: q[0] for v, q in qualified.items()}
    exported = {v: guard_export(p) for v, p in glbs.items()}
    for v, (g, _, _) in exported.items():
        require(g["reversed"] == 0 and g["triangles"] == winding[v]["triangles"],
                "Unexpected actual exported guard winding: " + v)
    require(exported[off] == exported[on], "Remapped guard export differs across atlas pair")
    geometry = coat.verify_geometry(glbs[off], glbs[on], read_glb)
    rest = {v: measure(p) for v, p in glbs.items()}
    require(rest[off] == {**rest[on], "sha256": rest[off]["sha256"]},
            "Atlas intervention changed measured contours")
    delta = compare(rest[base], rest[on])
    require(any(abs(x) > 1e-6 for section in delta["sections"].values() for x in section.values()),
            "No measurable torso correction")
    same_mesh = coat.compatibility(glbs[off], glbs[on], args.out / "atlas-compatibility.json")
    require(same_mesh == "unchanged-interfaces", "Atlas-only interfaces changed")
    torso_status = coat.compatibility(glbs[base], glbs[on], args.out / "torso-compatibility.json")
    require(sha(coat.REGISTERED_PATH) == coat.REGISTERED_SHA, "Original Frost identity changed")
    historical = coat.compatibility(coat.REGISTERED_PATH, glbs[on], args.out / "original-frost-compatibility.json")
    write(args.out / "torso-coat-qualification.json", {
        "head": args.head, "variants": {v: {"runtimeSHA256": sha(p), "guard": exported[v][0],
                                             "coverage": reports[v]["coverage"], "rest": rest[v]}
                                      for v, p in glbs.items()},
        "atlasOnlyGeometry": geometry, "contourDelta": delta,
        "atlasCompatibility": same_mesh, "torsoCompatibility": torso_status,
        "originalFrostCompatibility": historical, "artisticAcceptance": False,
        "runtimeAcceptance": False, "classification": "review-only",
    })


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--head", required=True)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--variant", choices=tuple(VARIANTS))
    parser.add_argument("--blender", type=Path)
    argv = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else sys.argv[1:]
    args = parser.parse_args(argv)
    require(subprocess.check_output(["git", "-C", str(coat.REPO), "rev-parse", "HEAD"], text=True).strip()
            == args.head, "Wrong integration checkout")
    args.out = args.out.resolve()
    require(not args.out.is_relative_to(coat.REPO), "External output required")
    require(bool(args.variant) != bool(args.blender), "Specify generation or qualification")
    if args.variant:
        build(args)
    else:
        verify(args)


if __name__ == "__main__":
    main()

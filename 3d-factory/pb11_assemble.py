"""Generate matched, review-only integrated DEV drafts in Blender 4.5.14."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))  # Blender does not add the folder of the script.
from factory_paths import ROOT as REPO

LANE = REPO / "games/arctic-leap/development/assets/polar-bear-cub"
COMPONENTS = [
    LANE / "pb-02/torso-v2/adult_body_profile.py",
    LANE / "pb-06/shoulder-weights-v1/shoulder_weights.py",
]
FROST_COMPONENTS = [
    LANE / "pb-03/head-v4/head_profile_v4.py",
    LANE / "pb-05/limb-v1/limb_profile.py",
    LANE / "pb-08/finer-cards-v2/card_profile.py",
    LANE / "pb-08/compact-regions-v3/length_profile.py",
]
# Deliberately conservative experimental amplitude, not an accepted mesh audit.
HEAD_FRACTION = .5
GROOM_REVIEW = LANE / "pb-08/groom-review-v1"
RENDER_FILES = ("side", "front", "rear", "face", "forepaw", "hindpaw")
RENDER_MODES = ("cards-on", "clay")


def expected_components(variant):
    return [(p, variant != "baseline") for p in COMPONENTS] + [
        (p, variant == "frost") for p in FROST_COMPONENTS
    ]


def render_matched(out):
    """Fixed neutral Blender rest views of the saved, regenerated master.

    These are original offline renders, not browser screenshots or live shells.
    """
    import bpy
    sys.path.insert(0, str(GROOM_REVIEW))
    import build_review as review
    views = dict(review.VIEWS)
    review.VIEWS = {
        "side": views["side"],
        "front": ((0, .40, 0), (0, -1, .03), 1.65),
        "rear": ((0, .40, 0), (0, 1, .03), 1.65),
        "face": views["face"],
        "forepaw": views["forepaw"],
        "hindpaw": ((.118, .07, -.25), (1, 1, .35), .27),
    }
    review.MODES = RENDER_MODES
    folder = out / "renders"
    folder.mkdir()
    rig = bpy.data.objects["Bear rig"]
    fur = bpy.data.objects["Bear fur cards"]
    body = bpy.data.objects["Bear body"]
    rig.data.pose_position = "REST"
    bpy.context.view_layer.update()
    statistics = review.inspect_groom(body, fur)
    cameras, lights = review.render(folder, rig, fur)
    return {
        "kind": "offline-blender-rest-review", "runtimeShellsMeasured": False,
        "profile": "pb11-frost-neutral-v1", "views": cameras, "lights": lights,
        "resolution": [review.RESOLUTION, review.RESOLUTION],
        "groomStatistics": statistics,
        "renderInputs": [{"path": str(p.relative_to(REPO)), "sha256": sha(p)}
                         for p in sorted(GROOM_REVIEW.glob("*.py"))],
        "files": {p.name: {"bytes": p.stat().st_size, "sha256": sha(p)}
                  for p in sorted(folder.iterdir()) if p.is_file()},
    }


def sha(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def git(*args):
    return subprocess.check_output(["git", "-C", str(REPO), *args], text=True).strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head", required=True)
    parser.add_argument("--variant", choices=("baseline", "integrated", "frost"), required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    if git("rev-parse", "HEAD") != args.expected_head or git("status", "--porcelain"):
        parser.error("Exact clean checkout required")
    out = args.out.resolve()
    if out.is_relative_to(REPO) or out.exists():
        parser.error("Use a new output directory outside the repository")
    import bpy
    import numpy as np
    if bpy.app.version != (4, 5, 14):
        parser.error("Use Blender 4.5.14")
    sys.path.insert(0, str(HERE / "producer"))
    for component in COMPONENTS + FROST_COMPONENTS:
        sys.path.insert(0, str(component.parent))
    import bear
    import bear_rig
    import bear_face
    import bear_coat
    from head_profile_v4 import inverse_field
    from limb_profile import review_field as limb_field
    from card_profile import wrap as wrap_cards
    from length_profile import wrap as wrap_lengths
    import worker
    from adult_body_profile import review_field
    from shoulder_weights import correct
    from rig import limit
    from bear_rig_contract import skin_diagnostics

    out.mkdir(parents=True)
    folder = out / "candidate"
    folder.mkdir()
    original_field, original_weigh = bear.field, bear.weigh
    original_rows, original_lengths = bear_coat.card_rows, bear_coat.fur_length
    evidence = {}
    if args.variant != "baseline":
        bear.field = review_field(original_field, bear_rig.SHIFT)
        if args.variant == "frost":
            # Compose in author rest space; head support is longitudinally
            # disjoint from torso/limbs. Regenerate the shared skin and groom
            # instead of copying vertex indices between independent meshes.
            bear.field = limb_field(bear.field, bear_rig.SHIFT)
            bear.field = inverse_field(bear.field, bear_rig.SHIFT,
                                       bear_rig.EYE, bear_face.mouth, HEAD_FRACTION)
            bear_coat.card_rows = wrap_cards(original_rows)
            bear_coat.fur_length = wrap_lengths(original_lengths, bear_coat.regions)

        def weigh(verts, tri, kind, bones):
            names, baseline = original_weigh(verts, tri, kind, bones)
            changed, metrics = correct(verts, names, baseline, bones, limit)
            evidence.update({
                "shoulders": metrics,
                "changedVertices": int(np.count_nonzero(np.any(changed != baseline, axis=1))),
                "baseline": skin_diagnostics(names, baseline, bones),
                "proposal": skin_diagnostics(names, changed, bones)
            })
            return names, changed
        bear.weigh = weigh
    try:
        facts = worker.build("polar-bear-cub", folder)
    finally:
        bear.field, bear.weigh = original_field, original_weigh
        bear_coat.card_rows, bear_coat.fur_length = original_rows, original_lengths
    if args.variant != "baseline" and not evidence:
        raise ValueError("Shoulder correction did not execute")
    # Render after the producer saves/reopens the master. Never save the
    # diagnostic cameras, lights, material overrides or rest pose into it.
    before = {p.name: sha(p) for p in folder.iterdir() if p.is_file()}
    visual = render_matched(out) if args.variant in ("integrated", "frost") else None
    if before != {p.name: sha(p) for p in folder.iterdir() if p.is_file()}:
        raise ValueError("Rendering changed the saved asset pair")
    report = {
        "schemaVersion": 1, "head": args.expected_head, "variant": args.variant,
        "blender": bpy.app.version_string, "facts": facts,
        "componentInputs": [{
            "path": str(p.relative_to(REPO)), "sha256": sha(p),
            "applied": applied
        } for p, applied in expected_components(args.variant)],
        "headFraction": HEAD_FRACTION if args.variant == "frost" else None,
        "visualReview": visual,
        "producerInputs": [{"path": str(p.relative_to(REPO)), "sha256": sha(p)}
                           for p in sorted((HERE / "producer").glob("*.py"))],
        "skinDiagnostics": evidence,
        "files": {p.name: {"bytes": p.stat().st_size, "sha256": sha(p)}
                  for p in sorted(folder.iterdir()) if p.is_file()},
        "classification": "regenerated-review-only-dev-draft",
        "approvedMaster": False, "published": False, "artisticAcceptance": False
    }
    (out / "assembly.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()

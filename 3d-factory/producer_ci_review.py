"""Combine independent producer reviews without widening acceptance authority."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
from scene_render_profile import profile, validate_profile


def require(condition, message):
    if not condition:
        raise ValueError(message)


def exact_ids(value, expected):
    return isinstance(value, list) and len(value) == len(expected) and set(value) == expected


def combine(head, raw, source, scene, specs, expected_profile="full-review"):
    production = json.loads(raw)
    ids = set(specs)
    models = {asset for asset, kind in specs.items() if kind == "model"}
    digest = hashlib.sha256(raw).hexdigest()
    require(production["failures"] == {} and production["notProduced"] == [], "Incomplete production")
    require(set(production["selection"]) == ids and exact_ids(
        [row["id"] for row in production["assets"]], ids), "Incomplete canonical inventory")
    for row in production["assets"]:
        require(row["revision"] == production["selection"][row["id"]] and
                row["kind"] == specs[row["id"]] and row["structuralValidation"] is True,
                "Invalid production row")
    for review in (source, scene):
        require(review["head"] == head and review["productionReportSHA256"] == digest,
                "Review head or input digest mismatch")
        require(review["notReviewed"] == [] and exact_ids(review["publishedInIsolation"], ids),
                "Incomplete isolated publication")
        require(all(review[key] is False for key in
                    ("artisticAcceptance", "runtimeAcceptance", "releaseReady")),
                "Unexpected acceptance claim")
    require(exact_ids(source["sourceVerified"], models) and source["scene"] is None,
            "Incomplete source review or unexpected scene")
    require(scene["sourceVerified"] == [] and isinstance(scene["scene"], dict) and
            all(type(scene["scene"].get(key)) is int and scene["scene"][key] > 0
                for key in ("images", "packageBytes")), "Incomplete scene review")
    require(scene["scene"]["images"] == 44, "Incomplete unmapped producer scene schedule")
    validate_profile(scene["scene"].get("renderProfile"), profile(expected_profile))
    return dict(source, scene=scene["scene"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--head", required=True)
    parser.add_argument("--root", required=True, type=Path)
    parser.add_argument("--render-profile", choices=("full-review", "pr-regression"), default="full-review")
    args = parser.parse_args()
    manifest = json.loads(Path(__file__).with_name("manifest.json").read_text())
    specs = {row["id"]: row["kind"] for row in manifest["assets"]}
    root = args.root
    raw = (root / "produced/production.json").read_bytes()
    source = json.loads((root / "review-source/review.json").read_text())
    scene = json.loads((root / "review-scene/review.json").read_text())
    result = combine(args.head, raw, source, scene, specs, args.render_profile)
    scene_dir = root / "review-scene/scene"
    require(scene_dir.is_dir() and any(p.is_file() for p in scene_dir.rglob("*")),
            "Missing scene artifacts")
    review = json.loads((scene_dir / "scene-review.json").read_text())
    require(review["head"] == args.head and review["evidenceImages"] == result["scene"]["images"],
            "Scene review report identity mismatch")
    validate_profile(review["renderProfile"], profile(args.render_profile))
    out = root / "review"
    out.mkdir()
    shutil.move(str(scene_dir), str(out / "scene"))
    (out / "review.json").write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()

"""Produce evidence-linked paw-motion review candidates, never artistic verdicts."""
import argparse
import json
import math
from pathlib import Path
import re
from PIL import Image
from review_animation import digest, require

PAWS = ("fingers.L", "fingers.R", "toes.L", "toes.R")


def indexed(items, field):
    result = {item[field]: item for item in items}
    require(len(result) == len(items), "duplicate evidence identity")
    return result


def near(contact, threshold):
    clearance, shade = contact["clearanceMetres"], contact["shade"]
    return (contact["supported"] is True and clearance is not None
            and math.isfinite(clearance) and abs(clearance) <= threshold["contactClearanceMetres"]
            and math.isfinite(shade) and shade >= threshold["contactShadeMinimum"])


def check_motion(run, index):
    motion = run["motionAnalysis"]
    require(motion == index["motionAnalysis"] and motion["schema"] == 1
            and motion["status"] == "screened-for-review", "inconsistent motion receipt")
    require(run["settings"]["diagnosticPose"] == "metrics"
            and run["settings"]["diagnosticView"] in ("left", "right")
            and index["diagnosticView"] == run["settings"]["diagnosticView"], "not a side-on metrics capture")
    threshold = motion["thresholds"]
    require(threshold["contactClearanceMetres"] == .025 and threshold["contactShadeMinimum"] == .1
            and threshold["slideMetresPerTick"] == .012 and threshold["renderTimeToleranceSeconds"] == .00001,
            "unsupported screening thresholds")
    captures = run["captures"]
    by_id = indexed(captures, "id")
    require(0 < len(captures) <= 64 and
            all(a["tick"] < b["tick"] for a, b in zip(captures, captures[1:])), "unordered capture cases")
    for c in captures:
        f = c["frame"]
        require(f["camera"]["tick"] == f["animation"]["tick"] == c["tick"]
                and f["camera"]["diagnostic"]["view"] == index["diagnosticView"]
                and f["camera"]["diagnostic"]["pose"]["mode"] == "metrics", "wrong presented pose")
    expected = []
    skipped = []
    for a, b in zip(captures, captures[1:]):
        if b["tick"] != a["tick"] + 1:
            skipped.append({"from": a["id"], "to": b["id"], "reason": "nonconsecutive-ticks"})
        elif abs(b["frame"]["animation"]["time"]-a["frame"]["animation"]["time"]-1/60) > threshold["renderTimeToleranceSeconds"]:
            skipped.append({"from": a["id"], "to": b["id"], "reason": "render-time-gap"})
        else:
            expected.append((a["id"], b["id"]))
    require(motion["skipped"] == skipped and
            [(pair["from"]["id"], pair["to"]["id"]) for pair in motion["pairs"]] == expected,
            "incomplete interval inventory")
    candidates = []
    comparable = 0
    for pair in motion["pairs"]:
        a, b = [by_id[pair[end]["id"]] for end in ("from", "to")]
        for end, c in zip(("from", "to"), (a, b)):
            require(pair[end] == {k: c[k] for k in ("id", "tick", "sha256")}, "pair original identity mismatch")
        af, bf = a["frame"], b["frame"]
        anim_a, anim_b = af["animation"], bf["animation"]
        same = anim_a["supportFloe"] is not None and anim_a["supportFloe"] == anim_b["supportFloe"]
        require(pair["supportFloe"] == (anim_a["supportFloe"] if same else None), "support identity mismatch")
        contacts_a, contacts_b = [indexed(f["camera"]["diagnostic"]["pose"]["pawContacts"], "joint") for f in (af, bf)]
        joints_a, joints_b = [indexed(anim["joints"], "name") for anim in (anim_a, anim_b)]
        observed = indexed(pair["pawContacts"], "joint")
        require(set(contacts_a) == set(contacts_b) == set(observed) == set(PAWS), "wrong contact inventory")
        for name in PAWS:
            pa, pb, item = contacts_a[name], contacts_b[name], observed[name]
            eligible = same and near(pa, threshold) and near(pb, threshold)
            if not eligible:
                require(item["status"] == "not-comparable" and item["slideMetres"] is None
                        and item["flagged"] is False, "invalid unsupported contact")
                continue
            comparable += 1
            require(item["status"] == "contact-proxy", "missing comparable contact")
            ja, jb = joints_a[name], joints_b[name]
            # Confirm the renderer's contact-proxy position is the same named
            # joint sampled by the animation evidence. Floe-local coordinates
            # are still observed CPU telemetry, not independent physics.
            for j, contact in ((ja, pa), (jb, pb)):
                require(j["world"] is not None and j["floeLocal"] is not None
                        and math.isclose(j["world"][0], contact["x"], rel_tol=0, abs_tol=1e-8)
                        and math.isclose(j["world"][2], contact["z"], rel_tol=0, abs_tol=1e-8),
                        "contact and landmark disagree")
            slide = math.hypot(jb["floeLocal"]["x"]-ja["floeLocal"]["x"], jb["floeLocal"]["z"]-ja["floeLocal"]["z"])
            flag = slide > threshold["slideMetresPerTick"]
            require(math.isclose(slide, item["slideMetres"], rel_tol=0, abs_tol=1e-8)
                    and item["flagged"] is flag, "inconsistent sliding candidate")
            if flag:
                candidates.append({"joint": name, "from": pair["from"], "to": pair["to"],
                                   "slideMetres": slide, "supportFloe": anim_a["supportFloe"],
                                   "fromClearanceMetres": pa["clearanceMetres"], "toClearanceMetres": pb["clearanceMetres"],
                                   "fromShade": pa["shade"], "toShade": pb["shade"],
                                   "disposition": "REQUIRES_VISUAL_REVIEW"})
    require(comparable == motion["indicators"]["comparableContactPairs"]
            and len(candidates) == motion["indicators"]["slidingCandidates"], "inconsistent screening totals")
    return {"schema": 1, "checkout": run["checkout"], "model": run["settings"]["model"],
            "backend": run["settings"]["backend"], "profile": index["profile"],
            "diagnosticView": index["diagnosticView"], "thresholds": threshold,
            "comparableContactPairs": comparable, "skipped": skipped,
            "candidates": candidates, "byJoint": {name: sum(c["joint"] == name for c in candidates) for name in PAWS},
            "limitations": ["Contact proxies use rig origins and cosmetic snow displacement, not plantar geometry or forces.",
                            "Cross-check uses the same presented telemetry, not an independent physical contact measurement.",
                            "A candidate is not a confirmed defect; no flags does not establish correct gait."]}


def review(source):
    index = json.loads((source/"animation-index.json").read_text())
    run = json.loads((source/"frames"/"capture-run.json").read_text())
    require(run["status"] == "captured" and index["checkout"] == run["checkout"]
            and index["model"] == run["settings"]["model"] and index["backend"] == run["settings"]["backend"],
            "capture identity mismatch")
    for c in run["captures"]:
        require(re.fullmatch(r"animation-(locomotion|catch|recovery)-[0-9]{5}", c["id"])
                and c["file"] == c["id"]+".png", "unsafe original name")
        path = source/"frames"/c["file"]
        raw = path.read_bytes()
        require(len(raw) == c["bytes"] and digest(raw) == c["sha256"], "original digest mismatch")
        with Image.open(path) as im:
            require(im.format == "PNG" and im.size == (c["width"], c["height"]), "wrong image dimensions")
            im.load()
    return check_motion(run, index)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    result = review(args.source)
    with args.output.open("x") as f:
        json.dump(result, f, indent=2)
        f.write("\n")

"""Explicit VPT-01C slice catalogue bindings (compatible versions 2–9)."""
import json
from pathlib import PurePosixPath


SLICE = {
    "pb-preview-left": ("full body", "diagnostic-preview", "left", False),
    "pb-preview-face": ("head and face", "diagnostic-preview", "face", False),
    "pb-gameplay-steady": ("gameplay readability", "gameplay", None, True),
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def anatomy_plan(files, origin, backend):
    indexes = [p for p in files if p.endswith("/anatomy/anatomy-index.json")]
    require(len(indexes) == 1, "missing or ambiguous anatomy index")
    path = indexes[0]
    index = json.loads(files[path])
    require(type(index["catalogueVersion"]) is int and index["catalogueVersion"] in (2, 3, 4, 5, 6, 7, 8, 9)
            and index["profile"] == "slice" and index["complete"] is True and "execution" not in index,
            "unsupported or incomplete anatomy slice")
    require(index["backend"] == backend and index["seed"] == 20261227
            and index["viewport"] == {"width": 1920, "height": 1080}
            and index["dpr"] == 1 and index["quality"] == "low"
            and index.get("baseLight", index.get("light")) == "daylight",
            "anatomy index configuration mismatch")
    require(index["model"]["sha256"] == origin["modelSha256"], "anatomy index model mismatch")
    cases = {c["id"]: c for c in index["cases"]}
    results = {r["id"]: r for r in index["results"]}
    require(len(index["cases"]) == len(index["results"]) == len(SLICE)
            and set(cases) == set(results) == set(SLICE), "anatomy slice case set mismatch")
    base = PurePosixPath(path).parent
    plan = {}
    for case, (region, kind, view, hud) in SLICE.items():
        spec, result = cases[case], results[case]
        require(spec["region"] == region and spec["kind"] == kind and spec.get("view") == view
                and spec["hud"] is hud and spec["tick"] == 0 and spec["profile"] == "steady"
                and not any(k in spec for k in ("blockedBy", "diagnosticSurface", "diagnosticLight", "diagnosticPose", "diagnosticEnvironment", "diagnosticCameraBatch", "diagnosticCameraSequence", "requiredBackend")),
                "anatomy case specification mismatch")
        receipt = case + "/capture-run.json"
        png = case + "/" + case + ".png"
        require(result["status"] == "captured" and result["checkout"] == origin["head"]
                and result["receipt"] == receipt and result["png"] == png,
                "anatomy index result mismatch")
        plan[str(base / receipt)] = (spec, result)
    require(set(plan) == {p for p in files if p.endswith("/capture-run.json")},
            "anatomy receipt set mismatch")
    return index, plan


def verify_anatomy_case(receipt, capture, spec, result, index):
    settings = receipt["settings"]
    camera = capture["frame"]["camera"]
    require(settings["model"] == index["model"] and
            all(settings[k] == index[k] for k in ("backend", "seed", "viewport", "dpr", "quality"))
            and settings["light"] == index.get("baseLight", index.get("light"))
            and settings["camera"] == spec["profile"],
            "anatomy capture configuration mismatch")
    require(capture["id"] == spec["id"] and capture["tick"] == camera["tick"] == spec["tick"]
            and capture["hud"] is spec["hud"] and capture["sha256"] == result["sha256"],
            "anatomy capture identity mismatch")
    view = spec.get("view")
    diagnostic = camera.get("diagnostic")
    require(settings.get("diagnosticView") == view and not settings.get("diagnosticLight")
            and not settings.get("diagnosticSurface") and not settings.get("diagnosticPose")
            and not settings.get("diagnosticEnvironment") and "diagnosticCameraBatch" not in settings
            and "diagnosticCameraSequence" not in settings and "cameraBatch" not in receipt and "diagnosticView" not in capture,
            "anatomy requested presentation mismatch")
    if view is None:
        require(diagnostic is None, "unexpected gameplay diagnostic view")
    else:
        require(isinstance(diagnostic, dict) and diagnostic["view"] == view
                and "pose" not in diagnostic and "isolation" not in diagnostic
                and diagnostic["landmark"] and diagnostic["targetProjection"]["inFrustum"] is True
                and camera["resolved"]["fov"] == 40, "anatomy observed view mismatch")
    return {"anatomyKind": spec["kind"], "anatomyRegion": spec["region"], "diagnosticView": view}

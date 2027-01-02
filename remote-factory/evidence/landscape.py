"""Checks all originals of a fixed landscape capture using the Factory checker."""
import importlib.util
import json

import evidence as e

SIZE = (1920, 1080)


def checker():
    path = e.ROOT / "arctic-factory/tests/check_captures.py"
    spec = importlib.util.spec_from_file_location("af_check_captures", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.check_captures


def verify(response, request_bytes, run, artifacts, folder, download):
    resolved = e.identity(response, request_bytes)
    e.check_run(response, run)
    name = f"ref-landscape-{response['requestId']}"
    parameters = response["parameters"]
    camera = parameters["camera"]
    operation = e.REGISTRY["operations"]["landscape.capture"]
    profile = operation.get("fixedCameraProfiles", {}).get(camera)
    if profile is not None:
        e.check(profile["scene"] == parameters["scene"], "CAPTURE_INVALID", "profile scene mismatch")
        cases = [f"{id}--{parameters['lighting']}" for id in profile["cameras"]]
        e.check(len(cases) == len(set(cases)) == 3 and
                resolved.get("casesSha256") == e.sha(("\n".join(cases) + "\n").encode()),
                "CAPTURE_INVALID", "fixed profile case digest mismatch")
    else:
        cases = [f"{camera}--{parameters['lighting']}"]
        e.check("casesSha256" not in resolved, "CAPTURE_INVALID", "unexpected profile digest")
    artifact, digest, view = e.single_archive(name, run, artifacts, folder, download, 10)
    e.check(artifact["size_in_bytes"] <= operation["budget"]["bytes"], "BUDGET_EXCEEDED", "landscape archive budget")
    if parameters["backend"] == "cycles":
        pilot = operation.get("cyclesPreview", {})
        e.check(len(cases) == 1 and pilot.get("cameras", {}).get(parameters["scene"]) == camera,
                "CAPTURE_INVALID", "unsupported CPU preview")
        import sys
        sys.path.insert(0, str(e.ROOT / "arctic-factory/tests"))
        from check_cycles_preview import verify as verify_preview
        try:
            proof = verify_preview(view, commit=resolved["sceneCommit"], case=cases[0], scene=parameters["scene"])
        except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
            raise e.EvidenceError("CAPTURE_INVALID", str(error)) from error
        return (dict(manifestSha256=proof["manifestSha256"], verifiedCaseCount=1, backends=["cycles"],
                     modelRevision=proof["revision"], pictures=[dict(artifact=name, file=cases[0] + ".png",
                         case=cases[0], backend="cycles", width=960, height=540, bytes=proof["bytes"], sha256=proof["sha256"])]),
                [e.artifact_row(artifact, digest)])
    problems = checker()(view, commit=resolved["sceneCommit"], cases=cases, size=SIZE, backend=parameters["backend"])
    e.check(not problems, "CAPTURE_INVALID", "; ".join(problems)[:1000])
    summary = json.loads((view / "captures.json").read_bytes())
    pictures = []
    for case in cases:
        png = (view / f"{case}.png").read_bytes()
        pictures.append(dict(artifact=name, file=f"{case}.png", case=case, backend=summary["backend"],
                             width=SIZE[0], height=SIZE[1], bytes=len(png), sha256=e.sha(png)))
    return (dict(manifestSha256=e.sha((view / "captures.json").read_bytes()), verifiedCaseCount=len(cases),
                 backends=[summary["backend"]], modelRevision=summary["sceneRevision"], pictures=pictures),
            [e.artifact_row(artifact, digest)])

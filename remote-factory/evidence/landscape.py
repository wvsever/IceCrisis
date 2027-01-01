"""Checks the archive of one landscape view with the Arctic Factory's own checker."""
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
    artifact, digest, view = e.single_archive(name, run, artifacts, folder, download, 10)
    parameters = response["parameters"]
    case = f"{parameters['camera']}--{parameters['lighting']}"
    problems = checker()(view, commit=resolved["sceneCommit"], cases=[case], size=SIZE, backend=parameters["backend"])
    e.check(not problems, "CAPTURE_INVALID", "; ".join(problems)[:1000])
    png = (view / f"{case}.png").read_bytes()
    summary = json.loads((view / "captures.json").read_bytes())
    return (dict(manifestSha256=e.sha((view / "captures.json").read_bytes()), verifiedCaseCount=1,
                 backends=[summary["backend"]], modelRevision=summary["sceneRevision"],
                 pictures=[dict(artifact=name, file=f"{case}.png", case=case, backend=summary["backend"],
                                width=SIZE[0], height=SIZE[1], bytes=len(png), sha256=e.sha(png))]),
            [e.artifact_row(artifact, digest)])

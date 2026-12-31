"""Checks the archive of one landscape view with the Arctic Factory's own checker."""
import importlib.util
import json
import zipfile
from pathlib import Path

import evidence as e

SIZE = (1920, 1080)
MAX_FILES = 10


def checker():
    path = e.ROOT / "arctic-factory/tests/check_captures.py"
    spec = importlib.util.spec_from_file_location("af_check_captures", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.check_captures


def unpack(archive, folder):
    with zipfile.ZipFile(archive) as z:
        entries = z.infolist()
        e.check(len(entries) <= MAX_FILES and sum(i.file_size for i in entries) <= e.MAX_BYTES,
                "BUDGET_EXCEEDED", "expanded ZIP budget")
        names = [i.filename for i in entries]
        e.check(len(set(names)) == len(names) and all("/" not in n and "\\" not in n for n in names),
                "ARTIFACT_CORRUPT", "unexpected file names")
        folder.mkdir()
        for i in entries:
            (folder / i.filename).write_bytes(z.read(i))


def verify(response, request_bytes, run, artifacts, folder, download):
    resolved = e.identity(response, request_bytes)
    e.check_run(response, run)
    name = f"ref-landscape-{response['requestId']}"
    matches = [a for a in artifacts if a["name"] == name]
    e.check(len(matches) == 1, "ARTIFACT_MISSING", name)
    artifact = matches[0]
    e.check_artifact(artifact, run)
    archive = folder / "landscape.zip"
    download(artifact, archive)
    digest = e.sha(archive.read_bytes())
    e.check(archive.stat().st_size == artifact["size_in_bytes"] and
            artifact.get("digest") in (None, "sha256:" + digest), "ARTIFACT_CORRUPT", "ZIP does not match its listing")
    view = folder / "view"
    try:
        unpack(archive, view)
    except zipfile.BadZipFile as error:
        raise e.EvidenceError("ARTIFACT_CORRUPT", str(error)) from error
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

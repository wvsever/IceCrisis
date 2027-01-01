"""Checks the archive of one part of the fixed views of the games.

baseline.mjs of the same commit has looked at the pictures: not blank, drawn with WebGPU.
Here: is this that set, complete, and are the files the ones it looked at?
"""
import json
import subprocess

from PIL import Image

import evidence as e


def views_at(commit):
    return subprocess.run(["git", "show", commit + ":docs/programme/baselines/views.json"],
                          cwd=e.ROOT, check=True, capture_output=True, timeout=120).stdout


def verify(response, request_bytes, run, artifacts, folder, download, views=views_at):
    resolved = e.identity(response, request_bytes)
    e.check_run(response, run)
    name, part = f"ref-games-{response['requestId']}", response["parameters"]["part"]
    listed = views(resolved["gameCommit"])
    e.check(e.sha(listed) == resolved["viewsSha256"], "MANIFEST_MISMATCH", "another list of views")
    listed = json.loads(listed)
    size = tuple(map(int, listed["size"].split("x")))
    artifact, digest, view = e.single_archive(name, run, artifacts, folder, download, 100)
    e.check((view / "part.json").is_file(), "INVENTORY_INCOMPLETE", "part.json")
    record_bytes = (view / "part.json").read_bytes()
    record = json.loads(record_bytes)
    e.check(record["good"] is True and record["part"] == part and record["commit"] == resolved["gameCommit"] and
            record["changed"] == [], "CAPTURE_INVALID", "not a good set of this part and commit")
    rows, files = record["pictures"], sorted(p.name for p in view.glob("*.png"))
    e.check(sorted(r["file"] for r in rows) == files and len(files) == listed["parts"][part]["pictures"],
            "INVENTORY_INCOMPLETE", "pictures")
    if "names" in listed["parts"][part]:
        e.check(sorted(listed["parts"][part]["names"]) == files, "INVENTORY_INCOMPLETE", "named pictures")
    pictures = []
    for row in rows:
        data = (view / row["file"]).read_bytes()
        e.check(e.sha(data) == row["sha256"] and len(data) == row["bytes"], "ARTIFACT_CORRUPT", row["file"])
        try:
            with Image.open(view / row["file"], formats=["PNG"]) as image:
                image.load()
                e.check(image.size == size, "CAPTURE_INVALID", row["file"])
        except (OSError, SyntaxError) as error:
            raise e.EvidenceError("ARTIFACT_CORRUPT", row["file"]) from error
        pictures.append(dict(artifact=name, file=row["file"], case=f"{part}/{row['file'].removesuffix('.png')}",
                             backend="webgpu", width=size[0], height=size[1], bytes=len(data), sha256=row["sha256"]))
    return (dict(manifestSha256=e.sha(record_bytes), verifiedCaseCount=len(pictures), backends=["webgpu"],
                 pictures=pictures), [e.artifact_row(artifact, digest)])

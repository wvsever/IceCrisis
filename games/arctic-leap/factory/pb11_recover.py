"""Recover the observed Linux producer baseline from its exact retained artifact.

This is a review-only development baseline, NOT the Windows owner-approved master.
No network access, Git writes, Blender execution, or production publication.
"""
import argparse
import hashlib
import json
from pathlib import Path
import tempfile
import zipfile

REPO = Path(__file__).resolve().parents[3]
ARCHIVE_SHA = "945ec14f92e235a1342180d60d8ac2dc958d0a30bf688fbcb8d9bda2559ca47a"
REVISION = "5c66629f306dd3b132c2552da3e45870746c56844cc64b3c75c552daa24c8a29"
APPROVED_REVISION = "9459e9e3329bdb04b0bacd0de84122f9ca0b723aba0388b3ecad1d9329cba4ad"
APPROVED_RUNTIME = "d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a"
PREFIX = "candidates/characters/polar-bear-cub/" + REVISION + "/"
FILES = {
    "candidate.json": (990, "b7ab3ce4f0d60955ba43ed0979460fd2ad9121053f75ff1afe3ba5905db77ba9"),
    "master.blend": (18227499, "be749966873fce674244eab3b6968af761c4bb6f25308bf2e5f80b352a43748b"),
    "model.glb": (6094156, "1b9218ba74ebe7b21d42034cc830d91402f3899fad0bacff0e4680e8f739d301"),
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def recover(archive, output):
    output = output.resolve()
    require(not output.is_relative_to(REPO), "Recovery output must be outside the repository")
    require(not output.exists(), "Recovery destination already exists")
    with archive.open("rb") as source:
        require(hashlib.file_digest(source, "sha256").hexdigest() == ARCHIVE_SHA,
                "Unexpected producer archive digest")
        source.seek(0)
        with zipfile.ZipFile(source) as z:
            members = z.infolist()
            files = {}
            for name, (size, digest) in FILES.items():
                matches = [i for i in members if i.filename == PREFIX + name]
                require(len(matches) == 1 and matches[0].file_size == size,
                        "Missing, duplicate or wrong-sized artifact member: " + name)
                with z.open(matches[0]) as member:
                    data = member.read(size + 1)
                require(len(data) == size and hashlib.sha256(data).hexdigest() == digest,
                        "Artifact member digest mismatch: " + name)
                files[name] = data
    m = json.loads(files["candidate.json"])
    require(m["id"] == "polar-bear-cub" and m["revision"] == REVISION and not m["dependencies"],
            "Unexpected recovered candidate identity or dependencies")
    require(m["source"] == {"path": "master.blend", "sha256": FILES["master.blend"][1]}
            and m["runtime"] == {"path": "model.glb", "sha256": FILES["model.glb"][1]},
            "Recovered descriptor/file mismatch")
    require(files["master.blend"].startswith(b"BLENDER") and files["model.glb"].startswith(b"glTF"),
            "Unexpected source/runtime signatures")
    require(REVISION != APPROVED_REVISION and FILES["model.glb"][1] != APPROVED_RUNTIME,
            "Unexpected identity with historical approved model")
    receipt = {
        "schemaVersion": 1, "classification": "linux-development-baseline",
        "producerCommit": "820725ea9b8581d800546b9ede4f0bfa30e6fa71",
        "runId": 52551637891, "artifactId": 18157732929,
        "archiveSha256": ARCHIVE_SHA, "revision": REVISION,
        "historicalApprovedRevision": APPROVED_REVISION,
        "historicalApprovedRuntimeSha256": APPROVED_RUNTIME,
        "files": {name: {"bytes": size, "sha256": digest} for name, (size, digest) in FILES.items()},
        "exactApprovedMaster": False, "editableInspection": "not-run",
        "freshReexport": "not-run", "productionPublication": False,
        "artisticAcceptance": False, "runtimeAcceptance": False
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    # Reserve the destination atomically; never overwrite a recovered revision.
    output.mkdir()
    try:
        for name, data in files.items():
            (output / name).write_bytes(data)
        (output / "recovery.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    except BaseException:
        for name in (*FILES, "recovery.json"):
            (output / name).unlink(missing_ok=True)
        output.rmdir()
        raise
    return receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    print(json.dumps(recover(args.archive, args.output), indent=2))


if __name__ == "__main__":
    main()

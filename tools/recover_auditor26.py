"""Recover exact saved binary payloads; do not generate or substitute artwork."""
import base64
import json
import os
from pathlib import Path
from types import SimpleNamespace
from publish_artwork import API, token, digest, publish, scoped_files

CHUNKS = ["9a25b576f9f2cbd5f5730749b6c1874d53e3bc6b","ea27f12dc0b21cc2c29af970cd01dc8355bde970","eb01a5265c63a1eda9af80ec4c14624192a7abcf","44b2515a23a64731f5e18b25ebbd6d0e4ab93015","cb72e9cb308f7e098754ae5c40dca954989ecce9","3a1cef050a8c6946faa3e532f40483ec83cc33b0","0e76b0cbb6e7f7ac382e46f0af1f6e1c87fca5b5","f0d371efee4accdd634075338b8de3cc54351cc3"]
EXPECTED = {
    "candidates/characters/auditor-a.png": (774800, "6626d1fd6bfcaa4d49e49b00360736115ce2b7dd", "e7a1c1b683a4cc87c5bce99fba5c5e8f56a87c77266d96e88af46063a10ce428"),
    "candidates/characters/auditor-b.png": (734804, "94172206400cda2a96e73e2cb96cf6d679635d91", "206a60e41b4f78c843604f901cb72ee4799434da20050ae175a1b7493d12df25"),
    "validation/auditor/actions.gif": (67633, "ac5a29c26e17cbd5de699567ea2d25805483a5ca", "43a40153ea5ddd58a164dc5df1dbd0da6cdc6d9159b18f69bd227ccfaf5e55c1"),
    "validation/auditor/swim.gif": (15789, "6972df8beadf447e9f64cc22513540c5f7098e29", "a2a890704816be936454ee0996adcf6056eecd3464b11c041a6e6c8838f52c33"),
    "validation/auditor/walk.gif": (54391, "99977ba5f5bcd298f4a707617a7b1c923ca686e8", "46dea989361faf5342d339d133843c616da5635238f68ef6753d773d9ba955ec"),
    "validation/auditor/gameplay-scale.png": (484708, "d94c0da36fffeffc298b4c01e700b49a9f2c6a33", "2ff304c309aef181030e326e0cf4f9bd6d4dfe9e563fc8fde3e12282ed97f192"),
}

api = API(os.environ["GITHUB_REPOSITORY"], token())
out = Path(os.environ["RUNNER_TEMP"]) / "auditor-recovery"
out.mkdir()
parts = []
for sha in CHUNKS:
    raw = api.get(f"git/blobs/{sha}")
    data = base64.b64decode("".join(raw["content"].split()), validate=True)
    assert digest(data)["sha"] == sha == raw["sha"]
    parts.append(data)
lines = b"".join(parts).decode("ascii").splitlines()
files, header, encoded = {}, None, []
for line in lines:
    if line.startswith("FILE "):
        assert header is None
        _, path, size, sha, sha256 = line.split()
        assert path in EXPECTED and path not in files
        assert (int(size), sha, sha256) == EXPECTED[path]
        header, encoded = path, []
    elif line == "END FILE":
        assert header is not None
        data = base64.b64decode("".join(encoded), validate=True)
        meta = digest(data)
        assert (meta["bytes"], meta["sha"], meta["sha256"]) == EXPECTED[header]
        path = out / header
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        files[header] = path
        header = None
    elif line.strip():
        assert header is not None
        encoded.append(line.strip())
assert header is None and set(files) == set(EXPECTED)
marker = out / "recovery.md"
marker.write_text("# Auditor exact payload recovery\n\nThe prior correction-publication-pending.md is retained as historical evidence of the original transfer failure. All six original replacement binaries were recovered from saved Base64 payloads and matched the exact previously recorded byte lengths, SHA-1 Git blob identifiers and SHA-256 checksums before publication. No regeneration or substitution. Independent artistic approval and runtime verification remain outstanding. Review the exact-head Artwork QA workflow and publication receipt; do not promote automatically.\n")
files["validation/auditor/recovery.md"] = marker
specs = [f"{dest}={path}" for dest, path in files.items()]
prepared = scoped_files(["auditor"], specs, [])
args = SimpleNamespace(role=["auditor"], sheet=[], branch="artwork/auditor-qa-correction",
                       expected_main="37ab7194cdd8e037e6b6900cc16f821e66b3d2fb",
                       expected_head="9021da57edf2be15cfacb518cb1bd5003762d5bb",
                       pr=26, title="Recover exact saved auditor correction binaries (refs #16)",
                       issue=16, notes="Original saved binary hashes matched; artistic acceptance pending.")
receipt = publish(api, args, prepared)
(out / "receipt.json").write_text(json.dumps(receipt, indent=2))
print("AUDITOR_RECOVERY " + json.dumps(receipt))

"""Recover exact saved colleague binary payloads; do not generate or substitute artwork."""
import base64
import json
import os
from pathlib import Path
from types import SimpleNamespace
from PIL import Image
from publish_artwork import API, token, digest, publish, scoped_files

CHUNKS = ["1da9bd9d5859b54fbea9b4527e2997b7544c386b","29ce93096fc11eac9da4ff7cc85815d668786fe3","912454020ab8f09894f8e6ac7edb3e11c2863a05","7ae14440fb269b9a304b794b25420ec3e89bcaef","ca6236e0112d3cc8fc74696f5c2890bad021b41b","e6d8c4ad5ecfd925843be9ab1e5542d763a41159","ea0481c3430a8edc61a981fcef7e39149cc4bcdc","59e12562ca88280e500405ee1ca5abccd7978726","e7af7bc44637c3ab88deb9ccdb446bd6ee973a1c","ebd8088c4451cc59fefa5d03c1e5fcbb6da1c820","eac13cddf297af37b6157b0e5bf422f76d8b00df","9f050645b1e23544dc063f48d2cf651618cea868","4533fc067c1faa37e8e71ab25a51f58659338d1e","1166e997774755eebed3855ca3116a6e15d2ec62"]
EXPECTED = {
    "candidates/characters/colleague-a.png": (1078173, "6ef462edfd7ab161bbcbb40b7bf50d6d179bb84e", "6b0266c90ad5c78170df148ba4cd953637613a6366f7cdc64290253fb6839ac9"),
    "candidates/characters/colleague-b.png": (1260356, "14ba9e3fda32ef61f936589997b3e1d711e1fb2f", "560741101d5daf539601193325f13066bb093f2c967477bba9acea9f57c4ab91"),
    "validation/colleague/checksums.json": (1718, "bd906dc42af0d75da468ad767d3fa7fa3ff3100a", "0eaf08d79558aeb14c3dcb38b7ee1baebf05ab31e9825deef5c2e18ce61561d0"),
    "validation/colleague/complete.gif": (279542, "f9127906b51a648964d2d698fb86c4ac49edb72d", "0face32c29f8efd72ef78bc932e6cf00b04d2abf24df5e0ad020765042d32a59"),
    "validation/colleague/contact-dark.png": (561136, "37834e42c843912b8420a6d46da7daed889f2888", "d4492ba2853f38e994a5429a71a9e4a05cb14e3611e76854c730c16ed966b1cc"),
    "validation/colleague/contact-light.png": (590487, "1152352374c4031d1e8d2a8b8249ff7756abfc7b", "5b2557fb1c3f1b7f97c9e7b79fc76e43befba6d98fddc4229faf575a0e316ddc"),
    "validation/colleague/structural.json": (15751, "7c697d5471181794ebcbca701fee18ac4638b87f", "fbcee0b623de5bcad661295307669185f49054e6205c197e05d6baa73669d6eb"),
    "validation/colleague/swim.gif": (28846, "ff7ead40bd71b48957606a70b8df890a1a7708ca", "592f50fe2d09cdc4884e1cd71e49630c7585063738d2a897faa03c2360e0c2dd"),
    "validation/colleague/walk.gif": (97575, "71b61dc5eb74bad6152cb40df12851dae9770f35", "fcb5cef6cdfbdc2c855ac39e41bdd264639caf064b6f910203ca5264cf7ec815"),
}
api = API(os.environ["GITHUB_REPOSITORY"], token())
out = Path(os.environ["RUNNER_TEMP"]) / "colleague-recovery"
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
for name, frames in [("walk", 6), ("swim", 2), ("complete", 16)]:
    with Image.open(files[f"validation/colleague/{name}.gif"]) as im:
        assert im.n_frames == frames
marker = out / "recovery.md"
marker.write_text("# Colleague exact payload recovery\n\nThe prior draft submission and local reconciliation are historical records of the original transfer failure. Nine original files (two candidate PNGs, three animation GIFs, two comparison PNGs, and two JSON reports) were recovered from saved Base64 payloads, independently matched against the complete saved ZIP before transfer, and matched exact recorded byte lengths, SHA-1 Git blob identifiers and SHA-256 checksums before publication. No regeneration or substitution. Adult olive-coat/orange-scarf art direction is owner-approved; independent artistic approval and runtime identity/scale verification remain outstanding. Review the exact-head Artwork QA workflow and publication receipt; do not promote automatically.\n")
files["validation/colleague/recovery.md"] = marker
prepared = scoped_files(["colleague"], [f"{dest}={path}" for dest, path in files.items()], [])
args = SimpleNamespace(role=["colleague"], sheet=[], branch="artwork/colleague-review-draft",
                       expected_main="37ab7194cdd8e037e6b6900cc16f821e66b3d2fb",
                       expected_head="bab837d5cd3f5588d55cc7dd6ec0ad433125499b",
                       pr=23, title="Recover exact saved colleague candidate binaries (refs #16)",
                       issue=16, notes="Original saved binary hashes matched; artistic acceptance pending.")
receipt = publish(api, args, prepared)
(out / "receipt.json").write_text(json.dumps(receipt, indent=2))
print("COLLEAGUE_RECOVERY " + json.dumps(receipt))

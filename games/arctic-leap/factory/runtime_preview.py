#!/usr/bin/env python3
"""Build a deterministic, internal-only *preview* asset package from committed bytes."""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
PREFIX = "games/arctic-leap/candidates/"
INVENTORY = "games/arctic-leap/factory/manifest.json"
SHA = re.compile(r"[a-f0-9]{40}")
HEX = re.compile(r"[a-f0-9]{64}")
ID = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]*")
OBJECT = re.compile(r"objects/[a-f0-9]{64}\.(?:glb|png|wav)")
MAX_FILE = 50 * 1024 * 1024
MAX_TOTAL = 250 * 1024 * 1024
MAX_MANIFEST = 1024 * 1024
MIMES = {".glb": "model/gltf-binary", ".png": "image/png", ".wav": "audio/wav"}
PROFILES = ("core-glb-gap-repack-v1", "core-glb-u16-indices-v1", "core-glb-identical-image-views-v1", "core-glb-exact-vertex-tuples-v1", "core-glb-exact-step-keys-v1", "core-glb-exact-linear-trs-keys-v1", "core-glb-exact-quaternion-plateaus-v1", "core-glb-combined-lossless-v1", "core-glb-contiguous-shared-primitive-consolidation-v1", "core-glb-disjoint-primitive-consolidation-v1", "core-glb-identical-animation-timelines-v1")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha(b):
    return hashlib.sha256(b).hexdigest()


def git_sha(b):
    return hashlib.sha1(("blob %d\0" % len(b)).encode() + b).hexdigest()


def canonical(o):
    return (json.dumps(o, sort_keys=True, separators=(",", ":"), ensure_ascii=True, allow_nan=False) + "\n").encode()


def parse(b):
    def pairs(items):
        d = {}
        for k, v in items:
            require(k not in d, "Duplicate JSON property")
            d[k] = v
        return d
    return json.loads(b, object_pairs_hook=pairs, parse_constant=lambda x: (_ for _ in ()).throw(ValueError("Nonfinite JSON")))


class GitSource:
    def __init__(self, head, root=ROOT):
        require(isinstance(head, str) and SHA.fullmatch(head), "Invalid exact head")
        self.root, self.head, self.total = root, head, 0
        require(self.git("rev-parse", "HEAD").decode().strip() == head, "Checkout does not match exact head")

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.root, timeout=60)

    def entries(self, prefix):
        listing = self.git("ls-tree", "-r", "-z", self.head, "--", prefix)
        records = {}
        for item in listing.split(b"\0"):
            if not item:
                continue
            meta, name = item.split(b"\t", 1)
            mode, kind, oid = meta.decode("ascii").split()
            path = name.decode("utf-8")
            require(mode == "100644" and kind == "blob" and SHA.fullmatch(oid) and path not in records, "Nonregular or duplicate committed entry")
            records[path] = oid
        return records

    def blob(self, oid, maximum=MAX_FILE):
        size = int(self.git("cat-file", "-s", oid))
        require(0 < size <= maximum and self.total + size <= MAX_TOTAL, "Committed byte budget exceeded")
        b = self.git("cat-file", "blob", oid)
        require(len(b) == size and git_sha(b) == oid, "Committed blob mismatch")
        self.total += size
        return b

    def inventory(self):
        e = self.entries(INVENTORY)
        require(set(e) == {INVENTORY}, "Missing inventory")
        return self.blob(e[INVENTORY], 65536)

    def candidate(self, prefix):
        e = self.entries(prefix)
        require(1 < len(e) <= 11 and all(p.startswith(prefix + "/") for p in e), "Missing or oversized candidate tree")
        files = {}
        for p, oid in sorted(e.items()):
            name = p[len(prefix)+1:]
            require(NAME.fullmatch(name) and name not in files, "Unsafe candidate path")
            files[name] = self.blob(oid, 65536 if name == "candidate.json" else MAX_FILE)
        return files


def validate_snapshot(files, descriptor, spec):
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp) / descriptor["revision"]
        folder.mkdir()
        for name, b in files.items():
            (folder / name).write_bytes(b)
        env = {k: v for k, v in os.environ.items() if k in {"PATH", "SYSTEMROOT", "LANG", "LC_ALL"}}
        subprocess.run(["node", "--max-old-space-size=768", "-e",
            "require('./validate.cjs').validateCandidate(process.argv[1],JSON.parse(process.argv[2])).catch(e=>{console.error(e.message);process.exitCode=1;})",
            str(folder), json.dumps(spec)], cwd=HERE, env=env, check=True, timeout=120)


def descriptors(m, spec):
    if spec["kind"] == "model":
        return [("model", m["runtime"], m["source"], ".glb", ".blend")]
    require(spec["kind"] in {"material", "effect", "audio", "ui"} and m.get("kind") == spec["kind"], "Unsupported asset contract")
    require(isinstance(m.get("files"), list) and [f["role"] for f in m["files"]] == spec["roles"], "Missing category roles")
    suffix = ".wav" if spec["kind"] == "audio" else ".png"
    return [(f["role"], f["runtime"], f["source"], suffix, suffix) for f in m["files"]]


def build(source, selection, validate=validate_snapshot):
    inventory_bytes = source.inventory()
    inventory = parse(inventory_bytes)
    specs = {s["id"]: s for s in inventory["assets"]}
    require(isinstance(selection, dict) and 0 < len(selection) <= len(specs), "Explicit nonempty revision selection required")
    require(all(isinstance(k, str) and k in specs and isinstance(v, str) and HEX.fullmatch(v) for k,v in selection.items()), "Invalid revision selection")
    chosen = dict(selection)
    active, completed, rows, objects = set(), set(), {}, {}
    total = 0

    def visit(asset, revision):
        nonlocal total
        require(asset not in active, "Dependency cycle")
        require(chosen.setdefault(asset, revision) == revision, "Conflicting dependency revisions: " + asset)
        if asset in completed:
            return
        require(len(chosen) <= len(specs), "Dependency count exceeded")
        active.add(asset)
        spec = specs[asset]
        require(ID.fullmatch(asset) and ID.fullmatch(spec["category"]), "Invalid canonical asset scope")
        prefix = PREFIX + spec["category"] + "/" + asset + "/" + revision
        files = source.candidate(prefix)
        require("candidate.json" in files and len(files["candidate.json"]) <= 65536, "Missing descriptor")
        m = parse(files["candidate.json"])
        require(m["id"] == asset and m["revision"] == revision, "Candidate identity mismatch")
        total += sum(map(len, files.values()))
        require(total <= MAX_TOTAL and all(NAME.fullmatch(n) and 0 < len(b) <= MAX_FILE for n,b in files.items()), "Candidate byte limit")
        expected, folded, runtimes = {"candidate.json"}, {"candidate.json"}, []
        for role, runtime, master, rsuffix, ssuffix in descriptors(m, spec):
            for entry, suffix in ((runtime, rsuffix), (master, ssuffix)):
                name = entry["path"]
                require(isinstance(name, str) and NAME.fullmatch(name) and name.endswith(suffix) and name.lower() not in folded, "Unsafe/duplicate artifact name")
                require(name in files and sha(files[name]) == entry["sha256"], "Artifact checksum mismatch")
                expected.add(name); folded.add(name.lower())
            data = files[runtime["path"]]
            digest = sha(data)
            destination = "objects/" + digest + rsuffix
            require(destination not in objects or objects[destination] == data, "Content-address conflict")
            objects[destination] = data
            runtimes.append({"role": role, "originalName": runtime["path"], "path": destination,
                             "sha256": digest, "gitBlob": git_sha(data), "bytes": len(data), "mime": MIMES[rsuffix]})
        require(set(files) == expected, "Unexpected candidate file")
        deps = m["dependencies"]
        require(isinstance(deps, list) and len(deps) <= len(specs), "Invalid dependency list")
        last = ""
        for d in deps:
            require(isinstance(d, dict) and set(d) == {"id", "revision"} and isinstance(d["id"], str) and d["id"] in specs and d["id"] > last and isinstance(d["revision"], str) and HEX.fullmatch(d["revision"]), "Invalid dependency")
            last = d["id"]
            visit(d["id"], d["revision"])
        validate(files, m, spec)
        rows[asset] = {"id": asset, "category": spec["category"], "kind": spec["kind"], "revision": revision,
                       "descriptorSHA256": sha(files["candidate.json"]), "dependencies": deps, "runtime": runtimes,
                       "structural": "validated-snapshot", "artistic": "not-accepted", "runtimeAcceptance": "not-accepted",
                       "optimization": "not-performed"}
        active.remove(asset)
        completed.add(asset)

    for asset, rev in sorted(selection.items()):
        visit(asset, rev)
    required = sorted(s["id"] for s in specs.values() if s["required"])
    missing = sorted(set(required) - set(rows))
    total_runtime = sum(f["bytes"] for row in rows.values() for f in row["runtime"])
    stored = sum(map(len, objects.values()))
    report = {"version": 1, "type": "preview-not-release", "head": source.head,
              "inventorySHA256": sha(inventory_bytes), "required": required, "missing": missing,
              "assets": [rows[k] for k in sorted(rows)], "runtimeBytesBeforeDedup": total_runtime,
              "runtimeBytesAfterDedup": stored, "deduplicatedBytes": total_runtime-stored,
              "externalRuntimeDependencies": [], "engineDependencies": "not-verified",
              "performanceMeasurements": [], "releaseReady": False,
              "blockers": ["Independent artistic acceptance", "Private-engine runtime and decoder compatibility",
                           "Representative desktop/VPN performance measurements", "Release authorization and optimization"]}
    if missing:
        report["blockers"].insert(0, "Missing required assets: " + ", ".join(missing))
    return report, objects


def write_package(destination, report, objects):
    destination = Path(destination)
    require(not destination.exists() and not destination.is_symlink(), "Refusing to overwrite package")
    raw = canonical(report)
    require(len(raw) <= MAX_MANIFEST, "Manifest too large")
    digest = sha(raw)
    with tempfile.TemporaryDirectory(dir=destination.parent) as tmp:
        staged = Path(tmp) / "preview.zip"
        with zipfile.ZipFile(staged, "w", compression=zipfile.ZIP_STORED) as z:
            for name, b in sorted({"runtime-manifest.json": raw, **objects}.items()):
                info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                info.compress_type = zipfile.ZIP_STORED
                z.writestr(info, b)
        verify_package(staged, digest, report["head"])
        os.link(staged, destination)  # Atomic no-overwrite publication on same filesystem.
    return digest


def verify_dependency_graph(manifest):
    """Check graph consistency independently of the builder and object hashes.

    The trusted digest authenticates the manifest bytes, not their semantics.
    This checks the declared closure, not correspondence to a Git descriptor.
    """
    required = manifest["required"]
    assets = manifest["assets"]
    require(isinstance(required, list) and 0 < len(required) <= 160 and
            all(isinstance(a, str) and ID.fullmatch(a) for a in required) and
            required == sorted(set(required)), "Invalid required asset inventory")
    require(isinstance(assets, list) and 0 < len(assets) <= 160, "Invalid selected asset inventory")
    chosen = {}
    for row in assets:
        require(isinstance(row, dict), "Invalid asset row")
        asset, revision = row["id"], row["revision"]
        require(isinstance(asset, str) and ID.fullmatch(asset) and
                isinstance(revision, str) and HEX.fullmatch(revision), "Invalid asset identity")
        require(asset not in chosen, "Duplicate or conflicting asset revision: " + asset)
        require(isinstance(row["descriptorSHA256"], str) and HEX.fullmatch(row["descriptorSHA256"]),
                "Invalid descriptor identity")
        chosen[asset] = row
    require(list(chosen) == sorted(chosen), "Unsorted asset inventory")
    require(manifest["missing"] == sorted(set(required) - set(chosen)), "Incorrect missing asset inventory")
    graph = {}
    for asset, row in chosen.items():
        deps = row["dependencies"]
        require(isinstance(deps, list) and len(deps) <= len(chosen), "Invalid dependency list")
        graph[asset] = []
        last = ""
        for dep in deps:
            require(isinstance(dep, dict) and set(dep) == {"id", "revision"} and
                    isinstance(dep["id"], str) and ID.fullmatch(dep["id"]) and dep["id"] > last and
                    isinstance(dep["revision"], str) and HEX.fullmatch(dep["revision"]), "Invalid dependency")
            target = dep["id"]
            require(target in chosen, "Missing dependency: " + target)
            require(chosen[target]["revision"] == dep["revision"], "Conflicting dependency revisions: " + target)
            graph[asset].append(target)
            last = target
    active, done = set(), set()
    def visit(asset):
        require(asset not in active, "Dependency cycle: " + asset)
        if asset in done:
            return
        active.add(asset)
        for target in graph[asset]:
            visit(target)
        active.remove(asset)
        done.add(asset)
    for asset in chosen:
        visit(asset)


def derivative_identity(profile, asset, revision, master, original, derived):
    # Match the versioned optimizer's JSON.stringify property order exactly.
    return {"algorithm": profile, "assetId": asset, "sourceRevision": revision,
            "sourceMasterSHA256": master, "sourceRuntimeSHA256": original,
            "derivedRuntimeSHA256": derived}


def derivative_id(identity):
    ordered = derivative_identity(identity["algorithm"], identity["assetId"], identity["sourceRevision"],
                                  identity["sourceMasterSHA256"], identity["sourceRuntimeSHA256"],
                                  identity["derivedRuntimeSHA256"])
    return sha(json.dumps(ordered, separators=(",", ":"), ensure_ascii=True).encode())


def verify_optimized_manifest(m):
    profile = m["optimizationProfile"]
    require(profile in PROFILES, "Unsupported optimization profile")
    before, after = {}, {}
    before_sum = after_sum = 0

    def account(objects, f):
        key = f["path"]
        require(isinstance(key, str) and OBJECT.fullmatch(key) and
                key.split("/")[1].split(".")[0] == f["sha256"] and
                MIMES[Path(key).suffix] == f["mime"] and
                isinstance(f["gitBlob"], str) and SHA.fullmatch(f["gitBlob"]) and
                type(f["bytes"]) is int and 0 < f["bytes"] <= MAX_FILE,
                "Invalid optimization object metadata")
        require(objects.setdefault(key, (f["sha256"], f["gitBlob"], f["bytes"])) ==
                (f["sha256"], f["gitBlob"], f["bytes"]), "Conflicting optimization object metadata")
        return f["bytes"]

    for row in m["assets"]:
        if row["kind"] == "model":
            require(row["optimization"] == "lossless-profile-verified" and len(row["runtime"]) == 1,
                    "Missing model derivative")
        else:
            require(row["optimization"] == "not-performed", "Unexpected non-model optimization")
        for f in row["runtime"]:
            after_sum += account(after, f)
            if row["kind"] != "model":
                require(not any(k in f for k in ("sourceRuntime", "derivative", "origin")),
                        "Unexpected non-model derivative")
                before_sum += account(before, f)
                continue
            original, proof = f["sourceRuntime"], f["derivative"]
            require(f["role"] == original["role"] == "model" and
                    f["originalName"] == original["originalName"] and
                    f["mime"] == original["mime"] == MIMES[".glb"] and
                    f["origin"] == "derived-not-committed", "Invalid derivative role or origin")
            before_sum += account(before, original)
            master = proof["identity"]["sourceMasterSHA256"]
            require(isinstance(master, str) and HEX.fullmatch(master), "Invalid derivative master digest")
            identity = derivative_identity(profile, row["id"], row["revision"], master,
                                           original["sha256"], f["sha256"])
            require(proof["identity"] == identity and proof["derivativeId"] == derivative_id(identity),
                    "Derivative identity mismatch")
            require(f["bytes"] <= original["bytes"] and proof["bytesSaved"] == original["bytes"] - f["bytes"],
                    "Derivative size regression or inconsistent savings")
            require(proof["status"] == ("reduced" if f["bytes"] < original["bytes"] else "no-benefit")
                    and (f["bytes"] < original["bytes"] or f["sha256"] == original["sha256"]),
                    "Invalid derivative status")
    before_unique = sum(v[2] for v in before.values())
    after_unique = sum(v[2] for v in after.values())
    require(m["canonicalRuntimeBytesBeforeDedup"] == before_sum and
            m["canonicalRuntimeBytesAfterDedup"] == before_unique and
            m["runtimeBytesBeforeDedup"] == after_sum and m["runtimeBytesAfterDedup"] == after_unique and
            m["deduplicatedBytes"] == after_sum - after_unique and
            m["optimizationRuntimeBytesSaved"] == before_unique - after_unique,
            "Optimization aggregate accounting mismatch")
    require(m["engineDependencies"] == "not-verified" and m["performanceMeasurements"] == [],
            "Unexpected engine performance claim")


def verify_package(path, expected_manifest, expected_head):
    require(isinstance(expected_manifest, str) and HEX.fullmatch(expected_manifest) and isinstance(expected_head, str) and SHA.fullmatch(expected_head), "Trusted expected manifest/head required")
    with zipfile.ZipFile(path, "r") as z:
        entries = z.infolist()
        require(1 <= len(entries) <= 161 and len({i.filename for i in entries}) == len(entries), "Duplicate or oversized package inventory")
        require(all(i.compress_type == zipfile.ZIP_STORED and not i.flag_bits & 1 and (i.external_attr >> 16) == 0o100644 and
                    (i.filename == "runtime-manifest.json" or OBJECT.fullmatch(i.filename)) and 0 < i.file_size <= MAX_FILE for i in entries), "Unsafe package member")
        require(sum(i.file_size for i in entries) <= MAX_TOTAL + MAX_MANIFEST, "Package aggregate byte limit")
        require(z.getinfo("runtime-manifest.json").file_size <= MAX_MANIFEST, "Manifest too large")
        raw = z.read("runtime-manifest.json")
        require(sha(raw) == expected_manifest, "Manifest checksum mismatch")
        m = parse(raw)
        require(canonical(m) == raw and m["head"] == expected_head and m["releaseReady"] is False and
                (m["version"], m["type"]) in ((1, "preview-not-release"), (2, "optimized-preview-not-release")),
                "Package identity or release claim mismatch")
        require(m["externalRuntimeDependencies"] == [], "External package dependency")
        verify_dependency_graph(m)
        if m["version"] == 2:
            verify_optimized_manifest(m)
        else:
            require("optimizationProfile" not in m and all(a["optimization"] == "not-performed" for a in m["assets"]),
                    "Unexpected optimized data in canonical preview")
        expected = {}
        for a in m["assets"]:
            require(a["artistic"] == "not-accepted" and a["runtimeAcceptance"] == "not-accepted", "Unexpected acceptance claim")
            for f in a["runtime"]:
                p = f["path"]; digest = f["sha256"]
                require(OBJECT.fullmatch(p) and p.split("/")[1].split(".")[0] == digest and f["mime"] == MIMES[Path(p).suffix], "Invalid runtime object identity")
                value = (digest, f["gitBlob"], f["bytes"])
                require(p not in expected or expected[p] == value, "Conflicting object metadata")
                expected[p] = value
        require(set(z.namelist()) == {"runtime-manifest.json"} | set(expected), "Incomplete or unexpected package contents")
        for p, (digest, blob, size) in expected.items():
            b = z.read(p)
            require(len(b) == size and sha(b) == digest and git_sha(b) == blob, "Runtime object byte mismatch")
        return m


def verify_rebuild(path, expected_manifest, source):
    """Revalidate the canonical package against exact committed candidate bytes.

    The ordinary verifier establishes archive integrity and declared closure.
    Only regeneration establishes correspondence to the pinned inventory and
    descriptors, including required IDs, source/runtime digests and accounting.
    """
    manifest = verify_package(path, expected_manifest, source.head)
    require(manifest["version"] == 1, "Expected canonical preview")
    selection = {row["id"]: row["revision"] for row in manifest["assets"]}
    rebuilt, _ = build(source, selection)
    # verify_package already checked every archived object's SHA-256, Git blob
    # identity and size. Equality binds those checked values to the rebuild.
    require(rebuilt == manifest, "Committed canonical snapshot mismatch")
    return manifest


def summary(m):
    return "\n".join(["# Arctic Leap preview package", "Head: " + m["head"], "Release ready: NO",
                      "Required: " + str(len(m["required"])), "Selected: " + str(len(m["assets"])),
                      "Missing: " + str(len(m["missing"])), "Runtime bytes: " + str(m["runtimeBytesAfterDedup"]),
                      "Deduplicated bytes: " + str(m["deduplicatedBytes"]), "", "## Release blockers",
                      *("- " + s for s in m["blockers"])]) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="mode", required=True)
    b = sub.add_parser("preview")
    b.add_argument("--head", required=True)
    b.add_argument("--selection", required=True, type=Path)
    b.add_argument("--out", required=True, type=Path)
    v = sub.add_parser("verify")
    v.add_argument("--head", required=True)
    v.add_argument("--manifest-sha256", required=True)
    v.add_argument("--package", required=True, type=Path)
    r = sub.add_parser("verify-rebuild")
    r.add_argument("--head", required=True)
    r.add_argument("--manifest-sha256", required=True)
    r.add_argument("--package", required=True, type=Path)
    args = parser.parse_args()
    if args.mode == "verify":
        m = verify_package(args.package, args.manifest_sha256, args.head)
        print(summary(m))
        return
    source = GitSource(args.head)
    require(not source.git("status", "--porcelain", "--untracked-files=no", "--", "games/arctic-leap/factory").strip(), "Modified factory checkout")
    if args.mode == "verify-rebuild":
        print(summary(verify_rebuild(args.package, args.manifest_sha256, source)))
        return
    require(0 < args.selection.stat().st_size <= 65536, "Selection size limit")
    report, objects = build(source, parse(args.selection.read_bytes()))
    digest = write_package(args.out, report, objects)
    print(summary(report))
    print("Trusted manifest SHA-256: " + digest)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError, subprocess.SubprocessError, zipfile.BadZipFile) as exc:
        print("Package refused: " + str(exc), file=sys.stderr)
        sys.exit(1)

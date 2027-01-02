"""Synthetic candidates and a temporary Git repository for them: no network, no real artwork."""
import base64
import hashlib
import json
import os
from pathlib import Path
import struct
import subprocess
import tempfile
import zlib

from factory_paths import FACTORY as HERE
import candidates as pub

MANIFEST = (HERE / "manifest.json").read_bytes()
SPECS = {s["id"]: s for s in json.loads(MANIFEST)["assets"]}

def png(color_type, pixels, width):
    def chunk(kind, b):
        return struct.pack(">I", len(b)) + kind + b + struct.pack(">I", zlib.crc32(kind + b))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, 1, 8, color_type, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(b"\0" + pixels)) + chunk(b"IEND", b""))

def wav(seconds, channels):
    count = int(48000 * seconds)
    samples = struct.pack("<hh", 1000, -1000) * (count * channels // 2)
    fmt = struct.pack("<HHIIHH", 1, channels, 48000, 48000 * channels * 2, channels * 2, 16)
    body = b"WAVEfmt " + struct.pack("<I", len(fmt)) + fmt + b"data" + struct.pack("<I", len(samples)) + samples
    return b"RIFF" + struct.pack("<I", len(body)) + body

def fixture(asset, deps=(), label="Synthetic integration fixture"):
    spec = SPECS[asset]
    m = {"schemaVersion": 1, "id": asset, "author": label, "license": "CC0-1.0",
         "provenance": "Synthetic QA fixture, not artwork", "exporter": "test",
         "dependencies": [{"id": a, "revision": r} for a, r in sorted(deps)]}
    files = {}
    def entry(name, data):
        files[name] = data
        return {"path": name, "sha256": hashlib.sha256(data).hexdigest()}
    if spec["kind"] == "model":
        # The default tetrahedron measures 2 x 1 x 2 metres. Keep that
        # fixture where valid; otherwise choose an interior point of the
        # asset's own dimensional envelope (e.g. the longer pickup truck).
        default_dimensions = [2, 1, 2]
        dimensions = [d if lo <= d <= hi else (lo + hi) / 2
                      for d, lo, hi in zip(default_dimensions, spec["minDimensions"], spec["maxDimensions"])]
        scale = [d / original for d, original in zip(dimensions, default_dimensions)]
        data = subprocess.check_output(["node", "-e",
            "process.stdout.write(require('./synthetic_model_fixture.cjs').fixture({scale:JSON.parse(process.argv[1])}))",
            json.dumps(scale)], cwd=HERE)
        m.update(units="metres", orientation="right-handed Y-up +Z-forward", origin="center",
                 runtime=entry("model.glb", data), source=entry("master.blend", b"BLENDER synthetic header only"),
                 collision={"type": "box", "center": [0,0,0], "size": dimensions} if spec["collision"] else None)
    else:
        kind = spec["kind"]
        frames = spec.get("minFrames", 1)
        m.update(kind=kind, files=[], layout={"columns": frames, "rows": 1, "frames": frames,
                                             "fps": 12 if frames > 1 else 0} if kind == "effect" else None)
        for role in spec["roles"]:
            if kind == "audio":
                data, suffix = wav(spec["minSeconds"] + .05, spec["channels"][0]), ".wav"
            elif kind == "material":
                data = png(0, b"\x80\x80", 2) if role in ("metallic", "roughness") else png(2, b"\x80\x80\xff"*2, 2)
                suffix = ".png"
            else:
                data, suffix = png(6, b"\xff\x00\x00\xff\x00\x00\x00\x00" * frames, 2 * frames), ".png"
            m["files"].append({"role": role, "runtime": entry(role+suffix, data),
                               "source": entry(role+"-master"+suffix, data)})
    raw = json.dumps(m).encode()
    m["revision"] = subprocess.check_output(["node", "-e",
        "const fs=require('fs');process.stdout.write(require('./validate.cjs').revision(JSON.parse(fs.readFileSync(0,'utf8'))));"],
        cwd=HERE, input=raw).decode()
    files["candidate.json"] = json.dumps(m).encode()
    return m["revision"], files

class LocalGitAPI:
    """REST-shaped test adapter over actual temporary Git object storage; no credentials."""
    def __init__(self, root):
        self.root = root
        self.git("init", "-b", "main")
        self.git("config", "user.name", "Synthetic QA")
        self.git("config", "user.email", "qa@example.invalid")
        path = root / pub.MANIFEST
        path.parent.mkdir(parents=True)
        path.write_bytes(MANIFEST)
        self.git("add", ".")
        self.git("commit", "-m", "Synthetic baseline")
        self.ref_writes = 0
        self.lose_response = False

    def git(self, *args, data=None, env=None):
        return subprocess.check_output(["git", *args], cwd=self.root, input=data, env=env, stderr=subprocess.PIPE, timeout=30)

    def get(self, path):
        if path.startswith("git/ref/"):
            try:
                oid = self.git("show-ref", "--verify", "--hash", "refs/"+path[len("git/ref/"):]).decode().strip()
            except subprocess.CalledProcessError:
                raise ValueError("HTTP 404")
            return {"object": {"sha": oid}}
        oid = path.split("/")[-1]
        if path.startswith("git/commits/"):
            data = self.git("show", "-s", "--format=%T%n%P", oid).decode().splitlines()
            return {"sha": oid, "tree": {"sha": data[0]}, "parents": [{"sha": p} for p in data[1].split()]}
        if path.startswith("git/trees/"):
            entries = []
            for item in self.git("ls-tree", "-z", oid).split(b"\0"):
                if not item:
                    continue
                meta, name = item.split(b"\t", 1)
                mode, kind, sha = meta.decode().split()
                e = {"path": name.decode(), "mode": mode, "type": kind, "sha": sha}
                if kind == "blob":
                    e["size"] = int(self.git("cat-file", "-s", sha))
                entries.append(e)
            return {"tree": entries, "truncated": False}
        if path.startswith("git/blobs/"):
            try:
                b = self.git("cat-file", "blob", oid)
            except subprocess.CalledProcessError:
                raise ValueError("HTTP 404")
            return {"encoding": "base64", "content": base64.b64encode(b).decode(), "sha": oid, "size": len(b)}
        raise AssertionError(path)

    def call(self, method, path, body):
        assert method == "POST"
        if path == "git/blobs":
            return {"sha": self.git("hash-object", "-w", "--stdin", data=base64.b64decode(body["content"])).decode().strip()}
        if path == "git/trees":
            with tempfile.TemporaryDirectory() as tmp:
                env = dict(os.environ, GIT_INDEX_FILE=str(Path(tmp)/"index"))
                self.git("read-tree", body["base_tree"], env=env)
                for e in body["tree"]:
                    self.git("update-index", "--add", "--cacheinfo", e["mode"], e["sha"], e["path"], env=env)
                return {"sha": self.git("write-tree", env=env).decode().strip()}
        if path == "git/commits":
            return {"sha": self.git("commit-tree", body["tree"], "-p", body["parents"][0], "-m", body["message"]).decode().strip()}
        if path == "git/refs":
            self.git("update-ref", body["ref"], body["sha"], "0"*40)
            self.ref_writes += 1
            if self.lose_response:
                self.lose_response = False
                raise ValueError("Simulated lost create-ref response")
            return {}
        raise AssertionError(path)

    def main(self):
        return self.git("rev-parse", "main").decode().strip()

    def install(self, files):
        base = self.main()
        receipt = pub.publish(self, base, files, MANIFEST)
        # Re-read before advancing the isolated fixture repository.
        assert pub.publish(self, base, files, MANIFEST) == receipt
        self.git("merge", "--ff-only", receipt["commit"])
        return receipt

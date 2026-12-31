"""Verify immutable model master bytes using an explicitly isolated Blender process."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import struct
import subprocess
import tempfile
import time

from factory_paths import FACTORY_PATH
import runtime_preview as preview
from rigged_lifecycle import blender_run, candidate
from source_verify_glb import (verify_inverse_binds, mutation_regressions,
                               verify_vertex_weights, vertex_weight_mutation_regressions)
from source_verify_animation import (verify_animation, mutation_regression as animation_mutation_regression,
                                     transient_mutation_regression, root_translation_mutation, mesh_local_mutation,
                                     validate_bone_witness, unweighted_bone_mutation, BONE_WITNESS_LIMIT)

HERE = Path(__file__).resolve().parent
LIMIT = 50 * 1024 * 1024
PROFILE = "blender-4.5.14-nla-core-glb-v15"

def require(ok, message):
    if not ok:
        raise ValueError(message)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def validate_skeletal_contract(result, spec):
    contracts = result["skeletalContractByRig"]
    require(isinstance(contracts, dict), "Invalid skeletal contract")
    require(bool(contracts) == bool(spec["rig"]), "Skeletal contract coverage mismatch")
    count = 0
    for name, row in contracts.items():
        hierarchy, rest = row["hierarchy"], row["rest"]
        require(isinstance(name, str) and 0 < len(hierarchy) == len(rest) <= 256,
                "Invalid skeletal contract rows")
        bones = [v["bone"] for v in hierarchy]
        require(bones == sorted(set(bones)) == [v["bone"] for v in rest],
                "Invalid skeletal contract bone ordering")
        require(set(row["influencingBones"]) <= set(bones), "Invalid skeletal contract influence")
        for key, values in (("hierarchySHA256", hierarchy), ("restSHA256", rest)):
            encoded = json.dumps(values, sort_keys=True, ensure_ascii=True,
                                 separators=(",", ":"), allow_nan=False).encode()
            require(row[key] == digest(encoded), "Skeletal contract digest mismatch")
        count += len(bones)
    require(count <= 256, "Skeletal contract bone budget exceeded")


def validate_skin_bindings(result, spec):
    rows = result["skinBindingByMesh"]
    require(isinstance(rows, dict), "Invalid skin binding evidence")
    meshes = {row["name"]: row for row in result["meshObjects"]}
    require(set(rows) == (set(meshes) if spec["rig"] else set()), "Skin binding coverage mismatch")
    for name, row in rows.items():
        b = row["binding"]
        require(b["rig"] in result["skeletalContractByRig"] and
                b["vertexCount"] == meshes[name]["vertices"] and
                b["vertexCount"] <= b["positiveWeightEntries"] <= 8000000,
                "Skin binding identity mismatch")
        for key in ("deformWeightsSHA256", "authoredPositionsSHA256"):
            require(isinstance(b[key], str) and re.fullmatch(r"[a-f0-9]{64}", b[key]),
                    "Invalid skin binding digest")
        require((b["maskWeightsSHA256"] is None and not b["options"]["maskGroup"]) or
                (b["options"]["maskGroup"] and isinstance(b["maskWeightsSHA256"], str)
                 and re.fullmatch(r"[a-f0-9]{64}", b["maskWeightsSHA256"])),
                "Invalid skin mask binding digest")
        require(len(b["meshToRigMatrix"]) == 16, "Invalid skin binding matrix")
        encoded = json.dumps(b, sort_keys=True, ensure_ascii=True,
                             separators=(",", ":"), allow_nan=False).encode()
        require(row["bindingSHA256"] == digest(encoded), "Skin binding summary digest mismatch")


def verify(blender, spec, descriptor, files, test_weight_mutations=False, test_root_mutation=False, test_mesh_mutation=False, test_bone_mutation=False):
    started = time.monotonic()
    source = files[descriptor["source"]["path"]]
    runtime = files[descriptor["runtime"]["path"]]
    require(digest(source) == descriptor["source"]["sha256"] and digest(runtime) == descriptor["runtime"]["sha256"],
            "Candidate digest mismatch")
    require(0 < len(source) <= LIMIT and 0 < len(runtime) <= LIMIT, "Candidate byte limit")
    require(Path(blender).resolve().name == "blender" and Path(blender).resolve().is_file(), "Missing pinned Blender")
    bwrap = shutil.which("bwrap")
    require(bwrap is not None, "bubblewrap missing; refusing unsandboxed master verification")
    with tempfile.TemporaryDirectory(prefix="arctic-master-") as tmp:
        root = Path(tmp)
        root.chmod(0o711)  # allow the isolated UID to traverse this private staging path
        input_dir, output_dir = root / "input", root / "output"
        input_dir.mkdir()
        output_dir.mkdir(mode=0o777)
        output_dir.chmod(0o777)  # temporary private parent; sandbox UID cannot write elsewhere
        master = input_dir / "master.blend"
        master.write_bytes(source)
        master.chmod(0o444)
        worker = input_dir / "worker.py"
        shutil.copyfile(HERE / "source_verify_worker.py", worker)
        worker.chmod(0o444)
        cmd = ["sudo", "-n", bwrap, "--unshare-all", "--die-with-parent", "--new-session",
               "--uid", "65534", "--gid", "65534", "--cap-drop", "ALL", "--clearenv",
               "--ro-bind", "/usr", "/usr", "--symlink", "usr/bin", "/bin",
               "--symlink", "usr/lib", "/lib", "--symlink", "usr/lib64", "/lib64",
               "--ro-bind", "/etc/fonts", "/etc/fonts",
               "--ro-bind", "/etc/ld.so.cache", "/etc/ld.so.cache",
               "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp",
               "--ro-bind", str(Path(blender).resolve().parent), "/blender",
               "--ro-bind", str(input_dir), "/input", "--bind", str(output_dir), "/output",
               "--chdir", "/output", "--setenv", "HOME", "/tmp",
               "--setenv", "PATH", "/usr/bin:/bin", "--setenv", "XDG_CACHE_HOME", "/tmp/cache",
               "--setenv", "BLENDER_USER_CONFIG", "/tmp/config",
               "/usr/bin/prlimit", "--as=8589934592", "--cpu=120", "--fsize=52428800", "--nofile=512", "--",
               "/blender/blender", "--background", "--factory-startup", "--disable-autoexec",
               "--threads", "1", "--python-exit-code", "1", "--python", "/input/worker.py", "--",
               "--asset", spec["id"], "--clips", json.dumps(spec["clips"]), "--rig", "yes" if spec["rig"] else "no"]
        # A file-backed bounded diagnostic tail avoids buffering arbitrary
        # Blender output in the parent. prlimit also caps the child's writes.
        with tempfile.TemporaryFile() as logs:
            process = subprocess.run(cmd, check=False, timeout=150,
                                     env={"PATH": "/usr/bin:/bin", "LANG": "C.UTF-8"},
                                     stdout=logs, stderr=subprocess.STDOUT)
            logs.seek(max(0, logs.seek(0, os.SEEK_END)-20000))
            tail = logs.read(20000).decode("utf-8", errors="replace")
        print(tail)
        require(process.returncode == 0, "Isolated worker refused: " + tail[-4000:])
        exported = output_dir / "reexport.glb"
        evidence = output_dir / "source-evidence.json"
        witness = output_dir / "skin-vertices.jsonl"
        bone_witness = output_dir / "bone-transforms.bin"
        require(set(p.name for p in output_dir.iterdir()) == {exported.name, evidence.name, witness.name, bone_witness.name},
                "Unexpected sandbox output")
        for p, limit in ((exported, LIMIT), (evidence, 1024 * 1024), (witness, LIMIT),
                         (bone_witness, BONE_WITNESS_LIMIT)):
            st = p.lstat()
            require(stat.S_ISREG(st.st_mode) and 0 < st.st_size <= limit, "Invalid sandbox output")
        data = exported.read_bytes()
        result = json.loads(evidence.read_text())
        require(result["asset"] == spec["id"] and result["blenderVersionTuple"] == [4, 5, 14] and
                result["sourceSHA256"] == digest(source) and result["reexportSHA256"] == digest(data),
                "Source evidence identity mismatch")
        validate_skeletal_contract(result, spec)
        validate_skin_bindings(result, spec)
        require(master.read_bytes() == source, "Master modified")
        require(data == runtime, "Exact re-export mismatch; source/runtime correspondence not verified")
        inverse_binds = verify_inverse_binds(runtime, result)
        result["sourceBoneWitnessBytes"] = bone_witness.read_bytes()
        validate_bone_witness(result)
        animation_witness = result["sourceAnimationWitness"]
        sampled = {(name,i): None for name,indices in animation_witness.get("meshIndices", {}).items()
                   for i in indices}
        vertex_weights = verify_vertex_weights(runtime, result, witness, sampled_vertices=sampled)
        animation = verify_animation(runtime, result, sampled)
        mutations = vertex_weight_mutation_regressions(runtime, result, witness) if test_weight_mutations else []
        if test_weight_mutations:
            mutations.append(animation_mutation_regression(runtime, result, sampled))
            mutations.append(transient_mutation_regression(runtime, result, sampled))
        if test_root_mutation:
            mutations.append(root_translation_mutation(runtime, result, sampled))
        if test_mesh_mutation:
            mutations.append(mesh_local_mutation(runtime, result, sampled))
        if test_bone_mutation:
            mutations.append(unweighted_bone_mutation(runtime, result, sampled))
        # Keep the bounded report, not raw sampled point or joint coordinates.
        del result["sourceAnimationWitness"]
        del result["sourceBoneWitnessBytes"]
        return dict(result, exportedAnimatedSkinningEvidence=animation, exportedInverseBindEvidence=inverse_binds,
                    exportedVertexWeightEvidence=vertex_weights, vertexWeightMutationRegressions=mutations, profile=PROFILE, revision=descriptor["revision"],
                    runtimeSHA256=digest(runtime), exactReexport=True, sourceVerified=True,
                    runtimeAcceptance=False, artisticAcceptance=False,
                    elapsedSeconds=time.monotonic() - started)

def revised(descriptor, files, source=None, runtime=None):
    m = json.loads(json.dumps(descriptor))
    result = dict(files)
    for role, value in (("source", source), ("runtime", runtime)):
        if value is not None:
            result[m[role]["path"]] = value
            m[role]["sha256"] = digest(value)
    m["revision"] = subprocess.check_output(
        ["node", "-e", "const fs=require('fs');process.stdout.write(require('./validate.cjs').revision(JSON.parse(fs.readFileSync(0,'utf8'))));"],
        input=json.dumps(m).encode(), cwd=HERE, timeout=30).decode()
    result["candidate.json"] = json.dumps(m).encode()
    return m, result

def different_runtime(original):
    n = struct.unpack_from("<I", original, 12)[0]
    doc = json.loads(original[20:20+n])
    doc["asset"]["generator"] = "Synthetic valid GLB correspondence mismatch"
    raw = json.dumps(doc, separators=(",", ":")).encode()
    raw += b" " * ((-len(raw)) % 4)
    rest = original[20+n:]
    return b"glTF" + struct.pack("<II", 2, 20+len(raw)+len(rest)) + struct.pack("<I4s", len(raw), b"JSON") + raw + rest

def fixture(blender):
    rows, refused = [], []
    specs = {s["id"]: s for s in json.loads((HERE / "manifest.json").read_text())["assets"]}
    def refuse(spec, m, files, name, reason):
        try:
            verify(blender, spec, m, files)
        except ValueError as exc:
            require(reason in str(exc), "Wrong rejection for " + name + ": " + str(exc))
            refused.append(name)
        else:
            raise ValueError("Defective source accepted: " + name)
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        for asset in ("polar-bear-cub", "arctic-fish"):
            spec = specs[asset]
            folder = root / asset
            folder.mkdir()
            blender_run(blender, asset, folder, "build")
            blender_run(blender, asset, folder, "reopen")
            m, files = candidate(asset, folder)
            preview.validate_snapshot(files, m, spec)
            verified = verify(blender, spec, m, files, test_weight_mutations=asset == "polar-bear-cub")
            require(all(verified["movingBoundPoseCurvesByClip"].get(clip, 0) > 0
                        for clip in spec["clips"]), "Positive skeletal clip coverage incomplete")
            require(set(verified["evaluatedMeshMotionByClip"]) == set(spec["clips"]) and
                    all(v["maxDisplacement"] > 1e-6 and v["samples"] >= 17
                        and v["maxArmatureContributionChange"] > 1e-6
                        and v["maxArmatureContribution"] > 0
                        and v["pairedVertexSamples"] > 0
                        and v["authoredVertexIdentityVerified"] is True
                        for v in verified["evaluatedMeshMotionByClip"].values()),
                    "Positive evaluated mesh motion coverage incomplete")
            require(verified["exportedInverseBindEvidence"]["jointCount"] == 2,
                    "Positive fixture inverse-bind coverage incomplete")
            animated = verified["exportedAnimatedSkinningEvidence"]
            require(animated["status"]=="matched" and set(animated["clips"])==set(spec["clips"])
                    and all(v["samples"]==25 and v["vertices"]==8 and v["nativeFramesAvailable"]==25
                            and v["maxNativeFrameGap"]==1 and not v["budgetLimited"]
                            for v in animated["clips"].values()),
                    "Positive fixture animated skinning equivalence incomplete")
            require(animated["rootMotionStatus"]=="matched"
                    and all(v["rootMotion"]["sourceSampledPathLengthMetres"]<1e-6
                            for v in animated["clips"].values()), "Static root fixture not verified")
            require(animated["boneTransformStatus"]=="matched"
                    and all(v["boneTransforms"]["boneCount"]==2
                            and v["boneTransforms"]["comparisons"]==50
                            for v in animated["clips"].values()), "Direct bone comparison incomplete")
            weight_evidence = verified["exportedVertexWeightEvidence"]
            require(weight_evidence["sourceVertices"] == 8 and weight_evidence["runtimeVertices"] > 8,
                    "Positive fixture did not exercise split runtime vertices")
            refused.extend(verified["vertexWeightMutationRegressions"])
            rows.append(verified)
            if asset == "polar-bear-cub":
                refused.extend(mutation_regressions(files[m["runtime"]["path"]], verified))
            modified = dict(files)
            original = files[m["runtime"]["path"]]
            modified[m["runtime"]["path"]] = original[:-1] + bytes([original[-1] ^ 1])
            refuse(spec, m, modified, asset + "-runtime-digest", "digest mismatch")
        spec = specs["polar-bear-cub"]
        folder = root / spec["id"]
        m, files = candidate(spec["id"], folder)
        other, changed = revised(m, files, runtime=different_runtime(files[m["runtime"]["path"]]))
        preview.validate_snapshot(changed, other, spec)
        refuse(spec, other, changed, "valid-runtime-correspondence-mismatch", "Exact re-export mismatch")
        for mode, reason in (("text", "Embedded text/script datablocks forbidden"),
                             ("external-image", "Unpacked external image"),
                             ("weight", "Missing or non-normalized deform weights"),
                             ("clip", "Required editable named action/track missing"),
                             ("static-clip", "Required clip lacks varying bound skeletal channel"),
                             ("object-only-clip", "Required clip lacks varying bound skeletal channel"),
                             ("muted-clip", "Required clip lacks varying bound skeletal channel"),
                             ("unweighted-clip", "Required clip lacks varying bound skeletal channel"),
                             ("rotation-mode-clip", "Required clip lacks varying bound skeletal channel"),
                             ("inactive-armature", "Inactive vertex-group armature deformation"),
                             ("constrained-clip", "Required clip lacks evaluated mesh movement"),
                             ("shape-key-masks-static-rig", "Required clip lacks changing armature contribution"),
                             ("duplicated-vertices", "Evaluated authored vertex identity count mismatch"),
                             ("reordered-vertices", "Evaluated authored vertex identity order mismatch"),
                             ("singular-binding", "Singular skin binding transform")):
            defect = root / (mode + ".blend")
            subprocess.run([str(blender), "--background", "--factory-startup", "--disable-autoexec",
                            "--python-exit-code", "1", "--python", str(HERE / "source_verify_defect.py"),
                            "--", str(folder / "master.blend"), str(defect), mode], check=True, timeout=60)
            changed_m, changed_files = revised(m, files, source=defect.read_bytes())
            refuse(spec, changed_m, changed_files, mode, reason)
        packed = root / "packed.blend"
        subprocess.run([str(blender), "--background", "--factory-startup", "--disable-autoexec",
                        "--python-exit-code", "1", "--python", str(HERE / "source_verify_defect.py"),
                        "--", str(folder / "master.blend"), str(packed), "packed"], check=True, timeout=60)
        packed_m, packed_files = revised(m, files, source=packed.read_bytes(), runtime=packed.with_suffix(".glb").read_bytes())
        preview.validate_snapshot(packed_files, packed_m, spec)
        positive = verify(blender, spec, packed_m, packed_files)
        require(any(i["source"] == "FILE" and i["packed"] for i in positive["images"]), "Packed image fixture not exercised")
        require(sum(o["blendedWeightVertices"] for o in positive["meshObjects"]) == 1,
                "Positive blended-weight fixture not exercised")
        positive["fixtureVariant"] = "packed-file-image-and-blended-weights"
        rows.append(positive)
        ancestor = root / "ancestor.blend"
        subprocess.run([str(blender), "--background", "--factory-startup", "--disable-autoexec",
                        "--python-exit-code", "1", "--python", str(HERE / "source_verify_defect.py"),
                        "--", str(folder / "master.blend"), str(ancestor), "ancestor-clip"], check=True, timeout=60)
        ancestor_m, ancestor_files = revised(m, files, source=ancestor.read_bytes(),
                                             runtime=ancestor.with_suffix(".glb").read_bytes())
        preview.validate_snapshot(ancestor_files, ancestor_m, spec)
        positive = verify(blender, spec, ancestor_m, ancestor_files)
        require(positive["meshObjects"][0]["positiveWeightBones"] == ["tip"]
                and any("root" in names for names in positive["skinInfluencingBonesByRig"].values()),
                "Positive unweighted ancestor fixture not exercised")
        positive["fixtureVariant"] = "unweighted-ancestor-animation"
        rows.append(positive)
        multi = root / "multi-mesh.blend"
        subprocess.run([str(blender), "--background", "--factory-startup", "--disable-autoexec",
                        "--python-exit-code", "1", "--python", str(HERE / "source_verify_defect.py"),
                        "--", str(folder / "master.blend"), str(multi), "multi-mesh"], check=True, timeout=60)
        multi_m, multi_files = revised(m, files, source=multi.read_bytes(),
                                       runtime=multi.with_suffix(".glb").read_bytes())
        preview.validate_snapshot(multi_files, multi_m, spec)
        multi_result = verify(blender, spec, multi_m, multi_files, test_mesh_mutation=True)
        report = multi_result["exportedAnimatedSkinningEvidence"]
        require(report["status"]=="matched" and report["meshCount"]==2
                and sorted(report["sampledVerticesByMesh"].values())==[8,8]
                and all(v["vertices"]==16 and len(v["meshes"])==2 and v["samples"]==25
                        and all(m["status"]=="matched" for m in v["meshes"].values())
                        for v in report["clips"].values()), "Multi-mesh animation comparison incomplete")
        multi_result["fixtureVariant"] = "two-mesh-shared-rig"
        refused.extend(multi_result["vertexWeightMutationRegressions"])
        rows.append(multi_result)
        auxiliary = root / "unweighted-bone.blend"
        subprocess.run([str(blender), "--background", "--factory-startup", "--disable-autoexec",
                        "--python-exit-code", "1", "--python", str(HERE / "source_verify_defect.py"),
                        "--", str(folder / "master.blend"), str(auxiliary), "unweighted-bone"], check=True, timeout=60)
        auxiliary_m, auxiliary_files = revised(m, files, source=auxiliary.read_bytes(),
                                               runtime=auxiliary.with_suffix(".glb").read_bytes())
        preview.validate_snapshot(auxiliary_files, auxiliary_m, spec)
        auxiliary_result = verify(blender, spec, auxiliary_m, auxiliary_files, test_bone_mutation=True)
        auxiliary_report = auxiliary_result["exportedAnimatedSkinningEvidence"]
        require(auxiliary_report["status"]=="matched" and auxiliary_report["boneTransformStatus"]=="matched"
                and all(v["boneTransforms"]["boneCount"]==3
                        and "synthetic_auxiliary" in v["boneTransforms"]["bones"]
                        for v in auxiliary_report["clips"].values()), "Unweighted joint fixture incomplete")
        auxiliary_result["fixtureVariant"] = "unweighted-leaf-joint"
        refused.extend(auxiliary_result["vertexWeightMutationRegressions"])
        rows.append(auxiliary_result)
        moving_root = root / "root-motion.blend"
        subprocess.run([str(blender), "--background", "--factory-startup", "--disable-autoexec",
                        "--python-exit-code", "1", "--python", str(HERE / "source_verify_defect.py"),
                        "--", str(folder / "master.blend"), str(moving_root), "root-motion"], check=True, timeout=60)
        moving_m, moving_files = revised(m, files, source=moving_root.read_bytes(),
                                         runtime=moving_root.with_suffix(".glb").read_bytes())
        preview.validate_snapshot(moving_files, moving_m, spec)
        moving = verify(blender, spec, moving_m, moving_files, test_root_mutation=True)
        root_report = moving["exportedAnimatedSkinningEvidence"]
        require(root_report["rootMotionStatus"]=="matched" and any(
            row["rootMotion"]["sourceSampledPathLengthMetres"]>.1
            and row["rootMotion"]["sourceSampledAngularTravelRadians"]>.1
            for row in root_report["clips"].values()), "Moving root fixture not exercised")
        moving["fixtureVariant"] = "translated-and-rotating-root"
        refused.extend(moving["vertexWeightMutationRegressions"])
        rows.append(moving)
        stable = root / "stable-modifier.blend"
        subprocess.run([str(blender), "--background", "--factory-startup", "--disable-autoexec",
                        "--python-exit-code", "1", "--python", str(HERE / "source_verify_defect.py"),
                        "--", str(folder / "master.blend"), str(stable), "stable-modifier"], check=True, timeout=60)
        stable_m, stable_files = revised(m, files, source=stable.read_bytes(),
                                           runtime=stable.with_suffix(".glb").read_bytes())
        preview.validate_snapshot(stable_files, stable_m, spec)
        positive = verify(blender, spec, stable_m, stable_files)
        require(all(v["authoredVertexIdentityVerified"] is True
                    for v in positive["evaluatedMeshMotionByClip"].values()),
                "Topology-preserving modifier identity regression")
        require(positive["exportedAnimatedSkinningEvidence"]["status"]=="unsupported",
                "Additional modifier incorrectly claimed animated skinning equivalence")
        positive["fixtureVariant"] = "topology-preserving-smooth-modifier"
        baseline = next(row for row in rows if row["asset"] == spec["id"])
        require(positive["skeletalContractByRig"] == baseline["skeletalContractByRig"],
                "Mesh-only revision changed skeletal contract")
        rows.append(positive)
        packed_row = next(row for row in rows if row.get("fixtureVariant") == "packed-file-image-and-blended-weights")
        require(packed_row["skeletalContractByRig"] == baseline["skeletalContractByRig"],
                "Texture/weight revision changed skeletal contract")
        original_binding = next(iter(baseline["skinBindingByMesh"].values()))["binding"]
        packed_binding = next(iter(packed_row["skinBindingByMesh"].values()))["binding"]
        require(packed_binding["deformWeightsSHA256"] != original_binding["deformWeightsSHA256"]
                and packed_binding["authoredPositionsSHA256"] == original_binding["authoredPositionsSHA256"]
                and packed_binding["meshToRigMatrix"] == original_binding["meshToRigMatrix"],
                "Normalized weight revision not distinguished")
        require(positive["skinBindingByMesh"] == baseline["skinBindingByMesh"],
                "Topology-preserving modifier changed authored binding inputs")
        for mode in ("material-revision", "binding-revision", "position-revision"):
            changed = root / (mode + ".blend")
            subprocess.run([str(blender), "--background", "--factory-startup", "--disable-autoexec",
                            "--python-exit-code", "1", "--python", str(HERE / "source_verify_defect.py"),
                            "--", str(folder / "master.blend"), str(changed), mode], check=True, timeout=60)
            changed_m, changed_files = revised(m, files, source=changed.read_bytes(),
                                                runtime=changed.with_suffix(".glb").read_bytes())
            preview.validate_snapshot(changed_files, changed_m, spec)
            revision = verify(blender, spec, changed_m, changed_files)
            require(revision["skeletalContractByRig"] == baseline["skeletalContractByRig"],
                    "Non-skeletal revision changed hierarchy/rest contract")
            binding = next(iter(revision["skinBindingByMesh"].values()))["binding"]
            require(binding["deformWeightsSHA256"] == original_binding["deformWeightsSHA256"],
                    "Unchanged named weights changed digest")
            require((binding["meshToRigMatrix"] != original_binding["meshToRigMatrix"]) ==
                    (mode == "binding-revision"), "Relative binding revision not distinguished")
            require((binding["authoredPositionsSHA256"] != original_binding["authoredPositionsSHA256"]) ==
                    (mode == "position-revision"), "Authored position revision not distinguished")
            if mode == "material-revision":
                require(revision["skinBindingByMesh"] == baseline["skinBindingByMesh"],
                        "Material-only revision changed skin binding contract")
            revision["fixtureVariant"] = mode
            rows.append(revision)
        original = next(iter(baseline["skeletalContractByRig"].values()))
        for mode in ("rest-revision", "hierarchy-revision"):
            changed = root / (mode + ".blend")
            subprocess.run([str(blender), "--background", "--factory-startup", "--disable-autoexec",
                            "--python-exit-code", "1", "--python", str(HERE / "source_verify_defect.py"),
                            "--", str(folder / "master.blend"), str(changed), mode], check=True, timeout=60)
            changed_m, changed_files = revised(m, files, source=changed.read_bytes(),
                                                runtime=changed.with_suffix(".glb").read_bytes())
            preview.validate_snapshot(changed_files, changed_m, spec)
            positive = verify(blender, spec, changed_m, changed_files)
            contract = next(iter(positive["skeletalContractByRig"].values()))
            if mode == "rest-revision":
                require(contract["hierarchySHA256"] == original["hierarchySHA256"]
                        and contract["restSHA256"] != original["restSHA256"],
                        "Rest-only revision not distinguished")
            else:
                require(contract["hierarchySHA256"] != original["hierarchySHA256"],
                        "Hierarchy revision not distinguished")
            positive["fixtureVariant"] = mode
            rows.append(positive)
    return {"synthetic": True, "productionArtwork": False, "assets": rows,
            "defectsRefused": refused, "artisticAcceptance": False, "runtimeAcceptance": False}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--blender", type=Path, required=True)
    parser.add_argument("--head", required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--asset")
    parser.add_argument("--revision")
    args = parser.parse_args()
    require(bool(args.asset) == bool(args.revision), "Specify asset and revision together")
    source = preview.GitSource(args.head)
    require(not source.git("status", "--porcelain", "--untracked-files=no", "--", FACTORY_PATH).strip(),
            "Modified trusted Factory checkout")
    require(not args.out.resolve().is_relative_to(preview.ROOT), "Output must remain outside repository")
    if args.asset:
        inventory = preview.parse(source.inventory())
        spec = next((s for s in inventory["assets"] if s["id"] == args.asset and s["kind"] == "model"), None)
        require(spec is not None and preview.HEX.fullmatch(args.revision), "Invalid model/revision")
        # Validate exact committed bytes and full dependency closure before parsing the editable source.
        preview.build(source, {args.asset: args.revision})
        source = preview.GitSource(args.head)
        files = source.candidate(preview.PREFIX + spec["category"] + "/" + spec["id"] + "/" + args.revision)
        m = preview.parse(files["candidate.json"])
        require(m["id"] == args.asset and m["revision"] == args.revision, "Candidate identity mismatch")
        result = {"synthetic": False, "assets": [verify(args.blender.resolve(), spec, m, files)],
                  "artisticAcceptance": False, "runtimeAcceptance": False}
    else:
        result = fixture(args.blender.resolve())
    result["head"] = args.head
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with args.out.open("x") as f:
        json.dump(result, f, indent=2, allow_nan=False)
    print(json.dumps(result, indent=2, allow_nan=False))

if __name__ == "__main__":
    main()

"""Synthetic partition tests; complete Blender verification remains in producer CI."""
import copy
import hashlib
import json
from pathlib import Path
import tempfile
import unittest

from scene_sequence import plan
from scene_blend import blend_plan
from scene_effects import CONTROL_SAMPLE, EFFECTS
from scene_render_profile import profile
from scene_render_shards import assigned, image_rows, merge, SHARD_COUNT

DIGEST = "b"*64
PROFILE = profile("pr-regression")


def create(folder, shard):
    folder.mkdir()
    def row(name):
        file = name+".png"
        digest = None
        seconds = 0
        if file in assigned(shard):
            data = name.encode()
            (folder/file).write_bytes(data)
            digest = hashlib.sha256(data).hexdigest()
            seconds = 1.0
        return dict(file=file,sha256=digest,renderSeconds=seconds)
    frames = [dict(s, **row(s["name"])) for s in plan(4,2,1)]
    next(f for f in frames if f["name"]=="03-catch-01")["collisionOverlay"] = row("catch-collision")
    next(f for f in frames if f["name"]==CONTROL_SAMPLE)["effectControls"] = {
        k: row(CONTROL_SAMPLE+"-without-"+k) for k in EFFECTS}
    blends = [dict(s, **row(s["name"])) for s in blend_plan(frames)]
    report = dict(frames=frames,blendReviews=blends,materialSwatches=row("material-swatches"),
                  sceneInputSHA256=DIGEST,renderProfile=PROFILE,renderShard=shard,synthetic=False,
                  artisticAcceptance=False,runtimeAcceptance=False,elapsedSeconds=22.0+shard,
                  peakProcessRSSBytes=100+shard, sequenceBoundaryDiagnostics=[{"from":"a","to":"b","metric":1.0}])
    (folder/"render.json").write_text(json.dumps(report))


class RenderShardsTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.folders = [self.root/str(i) for i in range(SHARD_COUNT)]
        for i,p in enumerate(self.folders):
            create(p,i)

    def combine(self):
        return merge(self.folders,self.root/"merged",DIGEST,PROFILE)

    def edit(self, transform, shard=1):
        p = self.folders[shard]/"render.json"
        report = json.loads(p.read_text())
        transform(report)
        p.write_text(json.dumps(report))

    def test_partition_and_merge(self):
        self.assertEqual(len(assigned(0)),22)
        self.assertEqual(len(assigned(1)),22)
        self.assertFalse(assigned(0)&assigned(1))
        report = self.combine()
        self.assertEqual(len(image_rows(report)),44)
        self.assertTrue(all(row["sha256"] for row in image_rows(report).values()))
        self.assertEqual(len(list((self.root/"merged").glob("*.png"))),44)
        self.assertEqual([m["images"] for m in report["renderShardMetrics"]],[22,22])
        self.assertEqual(report["peakProcessRSSBytes"],101)

    def test_wrong_input(self):
        self.edit(lambda r:r.update(sceneInputSHA256="c"*64))
        with self.assertRaises(ValueError):
            self.combine()

    def test_wrong_profile(self):
        self.edit(lambda r:r.update(renderProfile=profile("full-review")))
        with self.assertRaises(ValueError):
            self.combine()

    def test_wrong_shard(self):
        self.edit(lambda r:r.update(renderShard=0))
        with self.assertRaises(ValueError):
            self.combine()

    def test_missing_image(self):
        (self.folders[1]/next(iter(assigned(1)))).unlink()
        with self.assertRaises(ValueError):
            self.combine()

    def test_extra_image(self):
        (self.folders[1]/next(iter(assigned(0)))).write_bytes(b"extra")
        with self.assertRaises(ValueError):
            self.combine()

    def test_corrupted_image(self):
        (self.folders[1]/next(iter(assigned(1)))).write_bytes(b"corrupt")
        with self.assertRaises(ValueError):
            self.combine()

    def test_duplicate_identity(self):
        self.edit(lambda r:r["frames"].append(copy.deepcopy(r["frames"][0])))
        with self.assertRaises(ValueError):
            self.combine()

    def test_disagreeing_diagnostics(self):
        self.edit(lambda r:r["sequenceBoundaryDiagnostics"][0].update(metric=2.0))
        with self.assertRaises(ValueError):
            self.combine()

    def test_unassigned_claim(self):
        def mutate(r):
            image_rows(r)[next(iter(assigned(0)))]["sha256"]="d"*64
        self.edit(mutate)
        with self.assertRaises(ValueError):
            self.combine()


if __name__=="__main__":
    unittest.main()

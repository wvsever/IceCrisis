"""Synthetic contract tests; never rendered evidence."""
import copy
import unittest
from unittest.mock import patch
from pathlib import Path
import review


def model(dielectric):
    # Small distinct byte views so a changed normal, color or geometry cannot
    # pass just because texture and accessor indices remain the same.
    payloads = [b"GEOM", b"coat-color", b"coat-orm", b"coat-normal",
                b"mouth-color", b"mouth-orm", b"guard-color"]
    views, data = [], b""
    for payload in payloads:
        views.append({"buffer":0, "byteOffset":len(data), "byteLength":len(payload)})
        data += payload
    images = [{"bufferView":i, "mimeType":"image/png"} for i in range(1,len(views))]
    textures = [{"source":i, "sampler":0} for i in range(len(images))]
    def material(name, color, orm, normal=None):
        m = {"name":name, "pbrMetallicRoughness":{
            "baseColorTexture":{"index":color},
            "metallicRoughnessTexture":{"index":orm}},
            "occlusionTexture":{"index":orm}}
        if normal is not None:
            m["normalTexture"] = {"index":normal}
        if dielectric:
            m["pbrMetallicRoughness"]["metallicFactor"] = 0
        return m
    doc = {"asset":{"version":"2.0"}, "scene":0, "scenes":[{}], "nodes":[],
           "meshes":[], "skins":[], "animations":[], "bufferViews":views,
           "accessors":[{"bufferView":0,"componentType":5121,"count":4,"type":"SCALAR"}],
           "textures":textures, "images":images, "samplers":[{"magFilter":9729}],
           "materials":[material("bear-coat",0,1,2),material("bear-mouth",3,4),
               {"name":"bear-fur","alphaMode":"MASK","pbrMetallicRoughness":{
                   "metallicFactor":0,"baseColorTexture":{"index":5}}}]}
    return doc,data


class ExportContract(unittest.TestCase):
    def setUp(self):
        self.base = model(False)
        self.next = model(True)

    def verify(self, error=0):
        with patch.object(review,"read_glb",side_effect=[self.base,self.next]):
            return review.verify_export(Path("before"),Path("after"),
                lambda a,b,c: {"maxAbsolute":error, "channel":c})

    def test_only_dielectric_factors_and_retained_channels(self):
        result = self.verify()
        self.assertEqual(result["accessorsVerified"],1)
        self.assertEqual(set(result["preservedChannels"]),{
            "bear-coat/roughness","bear-coat/occlusion",
            "bear-mouth/roughness","bear-mouth/occlusion"})
        self.assertEqual(result["preservedChannels"]["bear-coat/roughness"]["channel"],1)
        self.assertEqual(result["preservedChannels"]["bear-mouth/occlusion"]["channel"],0)

    def test_metallic_default_rejected(self):
        del self.next[0]["materials"][0]["pbrMetallicRoughness"]["metallicFactor"]
        with self.assertRaisesRegex(ValueError,"explicit dielectric"):
            self.verify()

    def test_geometry_change_rejected(self):
        self.next = (self.next[0], b"X"+self.next[1][1:])
        with self.assertRaisesRegex(ValueError,"accessor changed"):
            self.verify()

    def test_normal_change_rejected(self):
        data = self.next[1].replace(b"coat-normal",b"coat-normax")
        self.next = (self.next[0],data)
        with self.assertRaisesRegex(ValueError,"Unrelated image"):
            self.verify()

    def test_missing_roughness_rejected(self):
        del self.next[0]["materials"][0]["pbrMetallicRoughness"]["metallicRoughnessTexture"]
        with self.assertRaisesRegex(ValueError,"inventory changed"):
            self.verify()

    def test_channel_drift_rejected(self):
        with self.assertRaisesRegex(ValueError,"Authored map changed"):
            self.verify(2/255)

    def test_unrelated_material_change_rejected(self):
        self.next[0]["materials"][2]["alphaMode"] = "BLEND"
        with self.assertRaisesRegex(ValueError,"Material or map inventory"):
            self.verify()


if __name__ == "__main__":
    unittest.main()

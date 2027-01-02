"""CPU Blender graph regression for structural metal and snow.

From producer/:
    blender -b --factory-startup --python-exit-code 1 -P af_producer/tests/test_blender_metal_snow.py
"""
import sys
import unittest
from pathlib import Path

try:
    import bpy
except ImportError:
    bpy = None

if bpy is not None:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from af_producer.blender_scene_materials import Nodes, structure_metalness, snow_covered_surface


@unittest.skipIf(bpy is None, "requires Blender's embedded Python")
class MetalSnow(unittest.TestCase):
    def setUp(self):
        self.material = bpy.data.materials.new("test-metal-snow")
        self.material.use_nodes = True
        self.n = Nodes(self.material.node_tree)

    def tearDown(self):
        bpy.data.materials.remove(self.material)

    def test_only_exposed_metal_consumes_orm_metalness(self):
        n = self.n
        mapped = n.new("ShaderNodeValue")
        dirt = n.new("ShaderNodeValue")
        for surface in ("coated-aluminium", "painted-steel", "concrete", "solar"):
            self.assertEqual(structure_metalness(n, surface, mapped, dirt), 0.0)
        for surface, factor in (("metal", 0.8), ("brushed-stainless", 1.0)):
            with self.subTest(surface=surface):
                metal = structure_metalness(n, surface, mapped, dirt).node
                self.assertEqual(metal.operation, "MULTIPLY")
                scale = metal.inputs[0].links[0].from_node
                self.assertEqual(scale.operation, "MULTIPLY")
                self.assertEqual(scale.inputs[0].links[0].from_socket, mapped)
                self.assertAlmostEqual(scale.inputs[1].default_value, factor)
                clean = metal.inputs[1].links[0].from_node
                self.assertEqual(clean.operation, "SUBTRACT")
                self.assertTrue(clean.use_clamp)
                self.assertAlmostEqual(clean.inputs[0].default_value, 1)
                reduction = clean.inputs[1].links[0].from_node
                self.assertEqual(reduction.inputs[0].links[0].from_socket, dirt)
                self.assertAlmostEqual(reduction.inputs[1].default_value, 0.6)

    def test_snow_and_substrate_keep_distinct_normals_and_bsdfs(self):
        n = self.n
        cover = n.new("ShaderNodeValue")
        substrate_normal = n.new("ShaderNodeNormalMap")
        snow_normal = n.new("ShaderNodeBump")
        metal = structure_metalness(n, "brushed-stainless", 1.0, 0.0)
        mix = snow_covered_surface(n, cover, (0.5, 0.5, 0.5, 1), 0.3,
                                   substrate_normal, metal, (0.9, 0.9, 0.9, 1),
                                   0.8, snow_normal).node
        self.assertEqual(mix.type, "MIX_SHADER")
        self.assertEqual(mix.inputs[0].links[0].from_socket, cover)
        exposed = mix.inputs[1].links[0].from_node
        deposit = mix.inputs[2].links[0].from_node
        self.assertNotEqual(exposed, deposit)
        self.assertEqual(exposed.type, "BSDF_PRINCIPLED")
        self.assertEqual(deposit.type, "BSDF_PRINCIPLED")
        self.assertEqual(exposed.inputs["Metallic"].links[0].from_socket, metal)
        self.assertFalse(deposit.inputs["Metallic"].is_linked)
        self.assertEqual(deposit.inputs["Metallic"].default_value, 0)
        self.assertEqual(exposed.inputs["Normal"].links[0].from_socket, substrate_normal)
        self.assertEqual(deposit.inputs["Normal"].links[0].from_socket, snow_normal)
        self.assertAlmostEqual(deposit.inputs["Subsurface Weight"].default_value, 0.25)


if __name__ == "__main__":
    result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(MetalSnow))
    if bpy is None or not result.wasSuccessful():
        raise RuntimeError("Blender metal/snow regression did not pass")

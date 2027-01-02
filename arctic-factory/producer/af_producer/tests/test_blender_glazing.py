"""CPU Blender node-graph smoke tests; these do not assert visual acceptance.

From producer/:
    blender -b --factory-startup --python-exit-code 1 -P af_producer/tests/test_blender_glazing.py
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
    from af_producer.blender_scene_materials import Nodes, backed_glazing, lamp_group, LAMPS, srgb_to_linear


@unittest.skipIf(bpy is None, "requires Blender's embedded Python")
class BackedGlazing(unittest.TestCase):
    def test_shader_links_optics_backing_and_emission(self):
        material = bpy.data.materials.new("test-backed-glazing")
        material.use_nodes = True
        lamp_group()
        try:
            n = Nodes(material.node_tree)
            mask = n.attribute("AFMASK")[0]
            encoded, wear = n.attribute("AFTINT")
            paint = srgb_to_linear(n, encoded)
            bsdf = backed_glazing(n, mask, encoded, paint, wear).node
            self.assertEqual(bsdf.type, "BSDF_PRINCIPLED")
            for name in ("Base Color", "Roughness", "IOR", "Emission Color", "Emission Strength"):
                self.assertTrue(bsdf.inputs[name].is_linked, name)
            # Backed geometry must not be made physically transparent.
            self.assertFalse(bsdf.inputs["Transmission Weight"].is_linked)
            self.assertEqual(bsdf.inputs["Transmission Weight"].default_value, 0)
            self.assertTrue(any(node.type == "VECT_MATH" and node.operation == "DOT_PRODUCT"
                                for node in n.tree.nodes))
            self.assertTrue(any(node.type == "MATH" and node.operation == "POWER"
                                for node in n.tree.nodes))
        finally:
            bpy.data.materials.remove(material)
            bpy.data.node_groups.remove(bpy.data.node_groups[LAMPS])


if __name__ == "__main__":
    result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(BackedGlazing))
    if bpy is None or not result.wasSuccessful():
        raise RuntimeError("Blender glazing regression did not pass")

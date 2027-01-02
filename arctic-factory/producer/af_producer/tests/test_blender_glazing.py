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
    from af_producer.blender_scene_materials import Nodes, backed_glazing, glazing_edge_coverage, glazing_condensation_coverage, round_pane_distance, lamp_group, LAMPS, srgb_to_linear


@unittest.skipIf(bpy is None, "requires Blender's embedded Python")
class BackedGlazing(unittest.TestCase):
    def test_frost_band_numeric_contract(self):
        class ScalarNodes:
            def math(self, operation, a, b):
                return {"MAXIMUM": max, "MINIMUM": min, "DIVIDE": lambda x, y: x / y,
                        "SUBTRACT": lambda x, y: x - y}[operation](a, b)

            def add(self, a, b): return a + b
            def mul(self, a, b): return a * b

        n = ScalarNodes()
        def coverage(distance, size, corner=1, cold=1, grain=1, needles=1):
            return glazing_edge_coverage(n, distance, size, corner, grain, needles, cold)

        self.assertEqual(coverage(0, 1, cold=0), 0)
        self.assertAlmostEqual(coverage(0, 1), 0.45)
        for size in (0.02, 0.1, 1.0, 4.0):
            self.assertEqual(coverage(size / 2, size), 0)
            self.assertEqual(coverage(size * 0.12, size), 0)
        self.assertGreater(coverage(0.02, 1, corner=1), coverage(0.02, 1, corner=0))
        self.assertEqual(coverage(0.04, 1, cold=0.5), 0)
        values = [coverage(i / 1000, 1) for i in range(100)]
        self.assertTrue(all(0 <= b <= a <= 0.45 for a, b in zip(values, values[1:])))

    def test_condensation_numeric_contract(self):
        class ScalarNodes:
            def math(self, operation, a, b):
                return {"MAXIMUM": max, "MINIMUM": min, "SUBTRACT": lambda x, y: x - y}[operation](a, b)

            def add(self, a, b): return a + b
            def mul(self, a, b): return a * b

        n = ScalarNodes()
        self.assertAlmostEqual(round_pane_distance(n, 0, 1.4), 0.7)
        self.assertEqual(round_pane_distance(n, 1, 1.4), 0)
        self.assertEqual(round_pane_distance(n, 1.1, 1.4), 0)
        self.assertEqual(glazing_condensation_coverage(n, 0, 1, 1, 1, 0), 0)
        self.assertEqual(glazing_condensation_coverage(n, 1, 0, 1, 1, 0), 0)
        self.assertEqual(glazing_condensation_coverage(n, 1, 1, 1, 1, 1), 0)
        self.assertAlmostEqual(glazing_condensation_coverage(n, 1, 1, 1, 1, 0), 0.18)
        self.assertLess(glazing_condensation_coverage(n, 1, 1, 0, 1, 0), 0.18)

    def test_shader_links_optics_backing_and_emission(self):
        material = bpy.data.materials.new("test-backed-glazing")
        material.use_nodes = True
        lamp_group()
        try:
            n = Nodes(material.node_tree)
            mask = n.attribute("AFMASK")[0]
            encoded, wear = n.attribute("AFTINT")
            paint = srgb_to_linear(n, encoded)
            bsdf = backed_glazing(n, mask, encoded, paint, wear, condensation=0.6).node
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
            self.assertTrue(any(node.type == "UVMAP" and node.uv_map == "UVMap"
                                for node in n.tree.nodes))
            self.assertTrue(any(node.type == "MATH" and node.operation == "MODULO"
                                for node in n.tree.nodes))
        finally:
            bpy.data.materials.remove(material)
            bpy.data.node_groups.remove(bpy.data.node_groups[LAMPS])


if __name__ == "__main__":
    result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(BackedGlazing))
    if bpy is None or not result.wasSuccessful():
        raise RuntimeError("Blender glazing regression did not pass")

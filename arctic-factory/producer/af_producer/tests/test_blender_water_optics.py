"""CPU Blender water-optics node graph regression.

From producer/:
    blender -b --factory-startup --python-exit-code 1 -P af_producer/tests/test_blender_water_optics.py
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
    from af_producer.blender_scene_materials import Nodes, water_optics, WATER_IOR, WATER_SURFACE_BACKSCATTER
    from af_producer.scene_light import ABSORPTION_WATER
    from af_producer.render_quality import WATER_SCATTERING_ANISOTROPY


@unittest.skipIf(bpy is None, "requires Blender's embedded Python")
class WaterOptics(unittest.TestCase):
    def test_coupled_dielectric_and_shadow_proxy(self):
        material = bpy.data.materials.new("test-water-optics")
        material.use_nodes = True
        try:
            n = Nodes(material.node_tree)
            normal = n.new("ShaderNodeBump")
            roughness = n.new("ShaderNodeValue")
            surface, volume = water_optics(n, normal, roughness)
            shadow_mix = surface.node
            self.assertEqual(shadow_mix.type, "MIX_SHADER")
            self.assertEqual(shadow_mix.inputs[0].links[0].from_socket.name, "Is Shadow Ray")
            transparent = shadow_mix.inputs[2].links[0].from_node
            self.assertEqual(transparent.type, "BSDF_TRANSPARENT")
            f0 = ((WATER_IOR - 1) / (WATER_IOR + 1)) ** 2
            for channel in transparent.inputs["Color"].default_value[:3]:
                self.assertAlmostEqual(channel, 1 - f0)
            surface_mix = shadow_mix.inputs[1].links[0].from_node
            glass = surface_mix.inputs[1].links[0].from_node
            self.assertEqual(glass.type, "BSDF_GLASS")
            self.assertEqual(glass.distribution, "GGX")
            self.assertAlmostEqual(glass.inputs["IOR"].default_value, WATER_IOR)
            self.assertEqual(glass.inputs["Roughness"].links[0].from_socket, roughness)
            self.assertEqual(glass.inputs["Normal"].links[0].from_socket, normal)
            self.assertEqual(tuple(glass.inputs["Color"].default_value), (1, 1, 1, 1))
            self.assertEqual(surface_mix.inputs[2].links[0].from_node.type, "BSDF_DIFFUSE")
            gate = surface_mix.inputs[0].links[0].from_node
            self.assertEqual(gate.operation, "MULTIPLY")
            self.assertAlmostEqual(gate.inputs[1].default_value, WATER_SURFACE_BACKSCATTER)
            front = gate.inputs[0].links[0].from_node
            self.assertEqual(front.operation, "SUBTRACT")
            self.assertAlmostEqual(front.inputs[0].default_value, 1)
            self.assertEqual(front.inputs[1].links[0].from_socket.name, "Backfacing")

            # The existing depth-dependent absorption remains a separate volume.
            self.assertEqual(volume.node.type, "VOLUME_ABSORPTION")
            density = volume.node.inputs["Density"].default_value
            for colour, coefficient in zip(volume.node.inputs["Color"].default_value[:3], ABSORPTION_WATER):
                self.assertAlmostEqual((1 - colour) * density, coefficient)
        finally:
            bpy.data.materials.remove(material)

    def test_volume_scattering_replaces_surface_proxy(self):
        material = bpy.data.materials.new("test-water-scattering")
        material.use_nodes = True
        try:
            n = Nodes(material.node_tree)
            normal = n.new("ShaderNodeBump")
            roughness = n.new("ShaderNodeValue")
            surface, volume = water_optics(n, normal, roughness, 0.02)
            self.assertEqual(surface.node.inputs[1].links[0].from_node.type, "BSDF_GLASS")
            self.assertFalse(any(node.type == "BSDF_DIFFUSE" for node in n.tree.nodes))
            self.assertEqual(volume.node.type, "ADD_SHADER")
            absorb = volume.node.inputs[0].links[0].from_node
            scatter = volume.node.inputs[1].links[0].from_node
            self.assertEqual(absorb.type, "VOLUME_ABSORPTION")
            self.assertEqual(scatter.type, "VOLUME_SCATTER")
            self.assertAlmostEqual(scatter.inputs["Density"].default_value, 0.02)
            self.assertAlmostEqual(scatter.inputs["Anisotropy"].default_value, WATER_SCATTERING_ANISOTROPY)
            self.assertEqual(tuple(scatter.inputs["Color"].default_value), (1, 1, 1, 1))
            for colour, coefficient in zip(absorb.inputs["Color"].default_value[:3], ABSORPTION_WATER):
                self.assertAlmostEqual((1 - colour) * absorb.inputs["Density"].default_value, coefficient)
        finally:
            bpy.data.materials.remove(material)


if __name__ == "__main__":
    result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(WaterOptics))
    if bpy is None or not result.wasSuccessful():
        raise RuntimeError("Blender water optics regression did not pass")

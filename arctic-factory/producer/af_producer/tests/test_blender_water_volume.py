"""CPU Blender water-volume topology regression.

From producer/:
    blender -b --factory-startup --python-exit-code 1 -P af_producer/tests/test_blender_water_volume.py
"""
import sys
import unittest
from pathlib import Path

try:
    import bpy
    import bmesh
except ImportError:
    bpy = None

if bpy is not None:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from af_producer.blender_scene import add_sea, SEA_HALF_EXTENT_METRES, SEA_DEPTH_METRES
    from mathutils import Vector


@unittest.skipIf(bpy is None, "requires Blender's embedded Python")
class WaterVolume(unittest.TestCase):
    def test_closed_outward_facing_medium_preserves_surface(self):
        material = bpy.data.materials.new("test-water-volume")

        class Library:
            def water(self):
                return material

        sea = add_sea(Library())
        mesh = sea.data
        bm = bmesh.new()
        try:
            self.assertEqual(len(mesh.vertices), 8)
            self.assertEqual(len(mesh.polygons), 6)
            self.assertEqual(mesh.materials[0], material)
            self.assertTrue(all(face.material_index == 0 for face in mesh.polygons))
            self.assertEqual(tuple(mesh.polygons[0].normal), (0, 0, 1))
            half, depth = SEA_HALF_EXTENT_METRES, SEA_DEPTH_METRES
            self.assertEqual({tuple(mesh.vertices[i].co) for i in mesh.polygons[0].vertices},
                             {(-half, -half, 0), (half, -half, 0),
                              (half, half, 0), (-half, half, 0)})
            self.assertEqual(min(v.co.z for v in mesh.vertices), -depth)
            bm.from_mesh(mesh)
            bm.normal_update()
            self.assertEqual(len(bm.edges), 12)
            self.assertTrue(all(edge.is_manifold and edge.is_contiguous for edge in bm.edges))
            centre = Vector((0, 0, -depth / 2))
            for face in bm.faces:
                self.assertGreater(face.normal.dot(face.calc_center_median() - centre), 0)
            expected = (2 * half) ** 2 * depth
            self.assertAlmostEqual(bm.calc_volume(signed=True) / expected, 1.0, places=5)
        finally:
            bm.free()
            bpy.data.objects.remove(sea, do_unlink=True)
            bpy.data.meshes.remove(mesh)
            bpy.data.materials.remove(material)


if __name__ == "__main__":
    result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(WaterVolume))
    if bpy is None or not result.wasSuccessful():
        raise RuntimeError("Blender water volume regression did not pass")

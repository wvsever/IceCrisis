"""Small CPU-only Blender regression for the shared scene and part importer.

From arctic-factory/producer:
    blender -b --factory-startup --python-exit-code 1 -P af_producer/tests/test_blender_scene_import.py

Normal Python discovery skips these tests when bpy is unavailable.
"""
import sys
import unittest
from pathlib import Path

import numpy as np

try:
    import bpy
except ImportError:
    bpy = None

if bpy is not None:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from af_producer.blender_scene import blender_mesh
    from af_producer.mesh import Mesh


@unittest.skipIf(bpy is None, "requires Blender's embedded Python")
class SceneImport(unittest.TestCase):
    def test_authored_normals_and_split_vertices(self):
        # Two perpendicular triangles with coincident but intentionally split edge vertices.
        # The first face's supplied normals differ from its geometric normal, as on terrain.
        positions = [(0, 0, 0), (1, 0, 0), (0, 0, -1),
                     (0, 0, 0), (0, 0, -1), (0, 1, 0)]
        normals = [(0, .8, .6), (0, 1, 0), (0, .6, .8)] + [(1, 0, 0)] * 3
        mesh = Mesh(positions, normals, np.zeros((6, 2)), [(0, 1, 2), (3, 4, 5)],
                    "af-rock", name="reference-normal-fixture")

        material = bpy.data.materials.new("reference-normal-fixture")

        class Library:
            def landscape(self, name, placed):
                return material

        data = None
        try:
            data = blender_mesh(mesh, Library(), False)
            self.assertEqual(len(data.vertices), 6)
            self.assertEqual(len(data.polygons), 2)
            self.assertTrue(all(face.use_smooth for face in data.polygons))
            self.assertTrue(data.has_custom_normals)
            # Runtime Y-up to Blender Z-up: (x, y, z) -> (x, -z, y).
            expected = np.asarray(normals)[:, [0, 2, 1]] * (1, -1, 1)
            actual = np.asarray([tuple(data.corner_normals[i].vector) for i in range(6)])
            np.testing.assert_allclose(actual, expected, atol=1e-3, rtol=0)
            self.assertEqual(tuple(data.vertices[0].co), tuple(data.vertices[3].co))
            self.assertGreater(np.linalg.norm(actual[0] - actual[3]), 1.0)
        finally:
            if data is not None:
                bpy.data.meshes.remove(data)
            bpy.data.materials.remove(material)


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(SceneImport)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    if not result.wasSuccessful() or bpy is None:
        raise RuntimeError("Blender scene import regression did not pass")

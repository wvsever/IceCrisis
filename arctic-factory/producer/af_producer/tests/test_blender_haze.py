"""CPU Blender graph regression for the distance-haze approximation.

From producer/:
    blender -b --factory-startup --python-exit-code 1 -P af_producer/tests/test_blender_haze.py
"""
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace

try:
    import bpy
except ImportError:
    bpy = None

if bpy is not None:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from af_producer.blender_scene_materials import AIR, LAMPS, air_group, lamp_group, set_air


@unittest.skipIf(bpy is None, "requires Blender's embedded Python")
class CameraHaze(unittest.TestCase):
    def test_only_camera_rays_mix_in_haze(self):
        air_group()
        lamp_group()
        try:
            light = SimpleNamespace(haze_height=900, haze_per_metre=0.00004,
                                    haze=(0.2, 0.3, 0.4), haze_sunward=(0.4, 0.3, 0.2),
                                    lamp_exposure=0.01)
            set_air(light, (1, 0, 1))
            tree = bpy.data.node_groups[AIR]
            output = next(node for node in tree.nodes if node.type == "GROUP_OUTPUT")
            mix = output.inputs[0].links[0].from_node
            self.assertEqual(mix.type, "MIX_SHADER")
            gate = mix.inputs[0].links[0].from_node
            self.assertEqual(gate.operation, "MULTIPLY")
            camera = gate.inputs[0].links[0].from_socket
            self.assertEqual(camera.node.type, "LIGHT_PATH")
            self.assertEqual(camera.name, "Is Camera Ray")
            self.assertEqual(mix.inputs[1].links[0].from_node.type, "GROUP_INPUT")
            self.assertEqual(mix.inputs[2].links[0].from_node.type, "EMISSION")
            distance_share = gate.inputs[1].links[0].from_node
            self.assertEqual(distance_share.operation, "SUBTRACT")
            self.assertTrue(distance_share.use_clamp)
            # The distance-share branch, not merely an unused node, must use
            # Geometry.Position, Incoming Z, and Ray Length to integrate the ray.
            def upstream(node, seen):
                key = node.as_pointer()
                if key in seen:
                    return []
                seen.add(key)
                links = [link for socket in node.inputs for link in socket.links]
                return links + [parent for link in links for parent in upstream(link.from_node, seen)]

            links = upstream(distance_share, set())
            geometry = {link.from_socket.name for link in links if link.from_node.type == "NEW_GEOMETRY"}
            self.assertEqual(geometry, {"Position", "Incoming"})
            self.assertTrue(any(link.from_node == camera.node and link.from_socket.name == "Ray Length" for link in links))
            # Reconstruct the origin height with Incoming.Z * Ray Length.
            def from_incoming_z(socket):
                if not socket.is_linked:
                    return False
                link = socket.links[0]
                split = link.from_node
                return (split.type == "SEPXYZ" and link.from_socket.name == "Z"
                        and split.inputs[0].is_linked
                        and split.inputs[0].links[0].from_socket.name == "Incoming")

            def from_ray_length(socket):
                return (socket.is_linked and socket.links[0].from_node == camera.node
                        and socket.links[0].from_socket.name == "Ray Length")

            self.assertTrue(any(link.from_node.type == "MATH" and link.from_node.operation == "MULTIPLY"
                                and from_incoming_z(link.from_node.inputs[0])
                                and from_ray_length(link.from_node.inputs[1])
                                for link in links))
            self.assertTrue(any(link.from_node.type == "MATH" and link.from_node.operation == "LESS_THAN"
                                for link in links))
        finally:
            bpy.data.node_groups.remove(bpy.data.node_groups[AIR])
            bpy.data.node_groups.remove(bpy.data.node_groups[LAMPS])


if __name__ == "__main__":
    result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(CameraHaze))
    if bpy is None or not result.wasSuccessful():
        raise RuntimeError("Blender haze regression did not pass")

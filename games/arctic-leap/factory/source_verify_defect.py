"""Trusted synthetic defect creator only."""
import sys
import bpy
args = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=args[0], load_ui=False, use_scripts=False)
text = bpy.data.texts.new("synthetic-refused-script")
text.write("raise RuntimeError('This text must never execute')")
text.use_fake_user = True
bpy.ops.wm.save_as_mainfile(filepath=args[1], compress=False)

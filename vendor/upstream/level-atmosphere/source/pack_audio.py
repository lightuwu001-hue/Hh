"""Embed one stereo ambience mix per Blender scene. Reusable on a fresh build."""
import sys,bpy
from pathlib import Path
P=Path(__file__).resolve().parents[1]
assert bpy.app.background and len(bpy.data.scenes)==8
for s in bpy.data.scenes:
    if s.sequence_editor:raise ValueError("Run on a fresh build before packing")
    key=s.name.split('-')[1]+'-'+s.name[-1]+'.wav'
    ed=s.sequence_editor_create()
    strip=ed.strips.new_sound('Environment '+key,str(P/'Audio'/key),channel=1,frame_start=1)
    strip.sound.name=key
    s.render.use_sequencer=False
    s.sync_mode='AUDIO_SYNC'
    s['Sound']='Packed stereo mix. Start playback at frame 1.'
bpy.ops.file.pack_all()
for sound in bpy.data.sounds:
    assert sound.packed_file
    sound.filepath='//Audio/'+Path(sound.filepath).name
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[-1]).resolve()),relative_remap=False,compress=True)

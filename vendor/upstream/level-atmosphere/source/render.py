"""Render the selected native shots to a new frame directory in background Blender."""
from pathlib import Path
import sys,bpy,time
a=sys.argv[sys.argv.index('--')+1:]
for s in sorted(bpy.data.scenes,key=lambda s:s.name):
    if a[1:] and s.name not in a[1:] and s.name[:2] not in a[1:]:continue
    bpy.context.window.scene=s
    target=Path(a[0]).resolve()/s.name
    target.mkdir(parents=True,exist_ok=True)
    s.render.filepath=str(target/'f####')
    s.render.resolution_percentage=100
    s.render.use_overwrite=False
    bpy.ops.render.render(animation=True,scene=s.name)
    print('FINISHED',s.name,time.ctime(),flush=True)

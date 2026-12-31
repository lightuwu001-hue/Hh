"""Validate native paired shots after a fresh background load, writing only the report."""
import bpy, json, sys
from pathlib import Path
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
cases=['01-Farm-2D','02-Farm-3D','03-Plaza-2D','04-Plaza-3D']
assert sorted(s.name for s in bpy.data.scenes)==[c+'-'+t for c in cases for t in 'AB'], 'Expected two takes of four shots'
report={}
for c in cases:
    routes=[]
    for take in 'AB':
        s=bpy.data.scenes[c+'-'+take]
        bpy.context.window.scene=s
        assert (s.frame_start,s.frame_end,s.render.fps)==(1,192,24)
        assert s.sequence_editor and len(s.sequence_editor.strips)==1, 'Missing native sound strip'
        track=s.sequence_editor.strips[0]
        assert track.type=='SOUND' and track.sound.packed_file and track.frame_start==1
        assert track.sound.filepath.replace(chr(92),'/')=='//Audio/'+c.split('-')[1]+'-'+take+'.wav',track.sound.filepath
        assert track.frame_final_duration==192
        assert s.camera.data.type==('ORTHO' if c.endswith('2D') else 'PERSP')
        root=s.objects[s.name+' Feet']
        assert any('Eye L' in ob.name for ob in s.objects)
        assert any('Roof slash 3' in ob.name for ob in s.objects)
        animated=[o for o in s.objects if o.name.startswith('FX_') and o.animation_data]
        if take=='B':assert len(animated)>2
        seq=[]
        for f in range(1,193):
            s.frame_set(f)
            loc=root.matrix_world.translation.copy()
            p=world_to_camera_view(s,s.camera,loc)
            assert .035<p.x<.965 and .04<p.y<.78 and p.z>0,(s.name,f,p)
            seq.append([round(x,5) for x in (*loc,*s.camera.matrix_world.translation,*s.camera.rotation_euler,s.camera.data.lens,s.camera.data.ortho_scale)])
        assert max(v[2] for v in seq)>.3 and seq[-1][0]-seq[0][0]>6
        routes.append(seq)
    assert routes[0]==routes[1],c
    tris=sum(len(p.vertices)-2 for ob in s.objects if ob.type=='MESH' for p in ob.data.polygons)
    assert tris<180000,(c,tris)
    report[c]=dict(matched_frames=len(seq),motion_groups=len(animated),triangles=tris,camera=s.camera.data.type)
print(report)
Path(sys.argv[-1]).write_text(json.dumps(report,indent=2))

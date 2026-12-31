"""Create original native Blender 5.2 shots. Run only with --background --factory-startup."""
from pathlib import Path
import sys,math,random,bpy
from math import sin,cos,pi,sqrt,exp,radians
from mathutils import Vector,Matrix
sys.path.insert(0,str(Path(__file__).resolve().parent))
import pilot
if not bpy.app.background or bpy.data.filepath or bpy.data.is_dirty:raise RuntimeError("Use a clean background process")
bpy.ops.wm.read_factory_settings(use_empty=True)
P=Path(__file__).resolve().parents[1]
cli=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
END=192
PI=pi
TAU=2*pi
def group(name,parent=None):
    c=bpy.data.collections.new(name)
    (parent or s.collection).children.link(c)
    return c
def obj(name,d,loc=(0,0,0),par=None,c=None):
    o=bpy.data.objects.new(name,d)
    (c if c is not None else col).objects.link(o)
    o.parent=par;o.location=loc
    return o
def pivot(name,loc=(0,0,0),par=None,c=None):
    o=obj(name,None,loc,par,c)
    o.empty_display_size=.14
    return o
def key(o,k,f,i=-1):o.keyframe_insert(data_path=k,index=i,frame=f)
def data_color(v):
    return ((v+.055)/1.055)**2.4 if v>.04045 else v/12.92
def rgb(h):return tuple(data_color(int(h[i:i+2],16)/255) for i in (0,2,4))
mats={}
def mat(h):
    if h not in mats:
        m=bpy.data.materials.new('MAT_Alpine_'+h)
        m.diffuse_color=(*rgb(h),1);mats[h]=m
    return mats[h]
class Shapes:
    def __init__(self):self.v=[];self.f=[];self.c=[]
    def poly(self,h,y,points):
        start=len(self.v)
        self.v.extend((x,y,z) for x,z in points)
        self.f.append(tuple(range(start,len(self.v))));self.c.append(h)
    def rect(self,h,y,x,z,w,t):
        self.poly(h,y,[(x,z),(x+w,z),(x+w,z+t),(x,z+t)])
    def disk(self,h,y,x,z,rx,rz=None,n=48):
        self.poly(h,y,[(x+cos(2*pi*i/n)*rx,z+sin(2*pi*i/n)*(rz or rx)) for i in range(n)])
    def stripe(self,h,y,x,z,w,t,slant):
        self.poly(h,y,[(x,z),(x+w,z),(x+w+slant,z+t),(x+slant,z+t)])
    def flat(self,name,par=None,loc=(0,0,0)):
        m=bpy.data.meshes.new(name);m.from_pydata(self.v,[],self.f)
        colors=list(dict.fromkeys(self.c))
        for h in colors:m.materials.append(mat(h))
        mi={h:i for i,h in enumerate(colors)}
        m.polygons.foreach_set('material_index',[mi[h] for h in self.c]);m.update()
        return obj(name,m,loc,par)
def rounded(w,h,rad,n=6):
    return [(x+rad*cos(a+i*pi/2/n),z+rad*sin(a+i*pi/2/n)) for x,z,a in
        [(w/2-rad,h/2-rad,0),(-w/2+rad,h/2-rad,pi/2),(-w/2+rad,-h/2+rad,pi),(w/2-rad,-h/2+rad,1.5*pi)] for i in range(n+1)]
def block(name,parent,w,h,d,rad,bevel,x,y,z,colors):
    rings=[(w-bevel*2,h-bevel*2,max(.01,rad-bevel),-d*.5),
           (w,h,rad,-d*.5+bevel),(w,h,rad,d*.5-bevel),
           (w-bevel*2,h-bevel*2,max(.01,rad-bevel),d*.5)]
    vs=[(xx,yy,zz) for ww,hh,rr,yy in rings for xx,zz in rounded(ww,hh,rr)]
    n=len(vs)//4;fs=[tuple(range(n)),tuple(reversed(range(3*n,4*n)))];ci=[0,0]
    for j in range(3):
        for i in range(n):
            a=j*n+i;b=j*n+(i+1)%n
            fs.append((a,a+n,b+n,b))
            light=vs[a][2]/h+vs[b][2]/h-.4*(vs[a][0]+vs[b][0])/w
            ci.append((1 if light>.57 else 2 if light>0 else 3) if j!=1 else (1 if vs[a][2]>.49*h else 3))
    m=bpy.data.meshes.new(name);m.from_pydata(vs,[],fs)
    for c in colors:m.materials.append(mat(c))
    m.polygons.foreach_set('material_index',ci);m.update()
    return obj(name,m,(x,y,z),parent)

# Flat palette with a directional face tint and carefully placed contact shadows.
def tint(h,k):
    return ''.join('%02X'%min(255,max(0,int(int(h[i:i+2],16)*k))) for i in (0,2,4))
def mix(a,b,t):
    return ''.join('%02X'%round(int(a[i:i+2],16)*(1-t)+int(b[i:i+2],16)*t) for i in (0,2,4))
class Form:
    def __init__(q):q.v=[];q.f=[];q.cs=[]
    def face(q,pts,c):
        offset=len(q.v);q.v.extend(pts);q.f.append(tuple(range(offset,offset+len(pts))));q.cs.append(c)
    def poly(q,c,y,pts):q.face([(x,y,z) for x,z in pts],c)
    def box(q,x,y,z,w,d,h,c,ang=0,turn=0,pitch=0):
        # Origin at bottom center. Angles tilt around Y, Z and X.
        u=w/2;v=d/2
        vs=[(i,j,k) for k in [0,h] for i,j in [(-u,-v),(u,-v),(u,v),(-u,v)]]
        R=None
        if ang or turn or pitch:
            R=Matrix.Rotation(turn,3,'Z')@Matrix.Rotation(ang,3,'Y')@Matrix.Rotation(pitch,3,'X')
            vs=[R@Vector(t) for t in vs]
        vs=[(x+i,y+j,z+k) for i,j,k in vs]
        for ix,f in [((0,1,5,4),1),((1,2,6,5),.76),((2,3,7,6),.78),((3,0,4,7),.91),((4,5,6,7),1.12),((0,3,2,1),.64)]:
            q.face([vs[i] for i in ix],tint(c,f))
    def rail(q,a,b,r,c,n=7,end=None):
        a=Vector(a);b=Vector(b);w=(b-a).normalized();u=w.orthogonal().normalized();v=w.cross(u)
        ns=[u*cos(i*TAU/n)+v*sin(i*TAU/n) for i in range(n)]
        rings=[[tuple(p+t*sz) for t in ns] for p,sz in [(a,r),(b,end if end is not None else r)]]
        for i in range(n):
            j=(i+1)%n; k=round((.93+.19*(ns[i]+ns[j]).normalized().dot(Vector((-.48,-.45,.75))))*12)/12
            q.face([rings[0][i],rings[0][j],rings[1][j],rings[1][i]],tint(c,k))
        q.face(rings[0][::-1],tint(c,.74));q.face(rings[1],tint(c,1.07))
    def ball(q,x,y,z,w,d,h,c,n=8,rings=4):
        vs=[]
        for k in range(rings+1):
            a=(k/rings-.5)*pi
            vs.append([(x+cos(a)*cos((i+.24*(k%2))*TAU/n)*w,y+cos(a)*sin((i+.24*(k%2))*TAU/n)*d,z+h*sin(a)) for i in range(n)])
        for k in range(rings):
            for i in range(n):
                j=(i+1)%n
                a=[vs[k][i],vs[k][j],vs[k+1][j],vs[k+1][i]]
                if not k:del a[1]
                if k==rings-1:del a[2]
                l=round((.92+.19*sin(pi*((k+.5)/rings-.5))-.1*cos(TAU*(i+.6)/n)-.07*sin(TAU*(i+.6)/n))*12)/12
                q.face(a,tint(c,l))
    def disk(q,x,y,z,rx,ry,c,n=18,vert=False):
        q.face([(x+rx*cos(i*TAU/n),y if vert else y+ry*sin(i*TAU/n),z+ry*sin(i*TAU/n) if vert else z) for i in range(n)],c)
    def tube(q,x,y,z,r,h,c,n=12,top=None):q.rail((x,y,z),(x,y,z+h),r,c,n,top)
    def obj(q,name,at=(0,0,0),p=None):
        m=bpy.data.meshes.new(name)
        m.from_pydata(q.v,[],q.f)
        hues=list(dict.fromkeys(q.cs));lookup={c:i for i,c in enumerate(hues)}
        for c in hues:m.materials.append(mat(c))
        m.polygons.foreach_set('material_index',[lookup[c] for c in q.cs]);m.update()
        return obj(name,m,at,p)
def duplicate(base,name,at,p=None):
    return obj(name,base.data,at,p)
def anim(o,fn,step=6):
    for i in range(0,END+1,step):
        fn(o,i/24)
        for k in ('location','rotation_euler','scale'):key(o,k,i+1)
    o.animation_data.action.name='AN_'+o.name
def sway(o,amp,speed,phase=0,axis=1):
    def f(ob,t):ob.rotation_euler[axis]=amp*(.52+sin(t*speed+phase)+.23*sin(t*speed*2.1+phase))
    anim(o,f)
def layer(n):
    global col
    col=group('COL_'+s.name+' '+n)
def shadow(q,x,y,w,d,c,z=.012):
    if three:q.disk(x,y,z,w,d,c)
def sign(q,text,x,y,z,w,color):
    cr=bpy.data.curves.new('Handletter','FONT');cr.body=text;cr.align_x='CENTER';cr.align_y='CENTER';cr.space_character=1.12
    tmp=obj('Letters',cr);bpy.context.view_layer.update()
    me=bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp,do_unlink=True);bpy.data.curves.remove(cr)
    u=w/max(.1,max(v.co.x for v in me.vertices)-min(v.co.x for v in me.vertices))
    for f in me.polygons:q.face([(x+me.vertices[i].co.x*u,y,z+me.vertices[i].co.y*u) for i in f.vertices],color)
    bpy.data.meshes.remove(me)
def stage(name):
    global s,col,hero,three,farm,live,rng
    live=name.endswith('B');farm='Farm' in name;three='3D' in name;rng=random.Random(312)
    s=bpy.data.scenes.new(name);bpy.context.window.scene=s
    layer('Cameras')
    r=s.render;r.engine='BLENDER_WORKBENCH';r.resolution_x=1280;r.resolution_y=720;r.resolution_percentage=100;r.fps=24
    r.image_settings.file_format='PNG';r.image_settings.color_mode='RGB';r.image_settings.compression=7
    r.use_compositing=False;r.dither_intensity=0;r.filepath='//frames/'+name+'/f####'
    s.frame_start=1;s.frame_end=END;s.view_settings.view_transform='Standard';s.display.render_aa='5';s.display.viewport_aa='5'
    sh=s.display.shading;sh.light='FLAT';sh.color_type='MATERIAL';sh.show_shadows=False;sh.show_cavity=False;sh.show_specular_highlight=False;sh.show_object_outline=False
    s.world=bpy.data.worlds.new('Sky '+name);s.world.color=rgb('67BCD0')
    cam=bpy.data.cameras.new(name+' lens');cam.passepartout_alpha=1
    if three:
        cam.type='PERSP';cam.lens=47;target=Vector((0,2.5,2.08 if farm else 2.43));pos=Vector((4.6,-21.0,7.15))
    else:
        cam.type='ORTHO';cam.ortho_scale=18.4;target=Vector((0,0,2.66));pos=Vector((0,-30,2.66))
    s.camera=obj('CAM_'+name,cam,pos);s.camera.rotation_euler=(target-pos).to_track_quat('-Z','Y').to_euler()
    for i in range(0,193,8):
        t=i/24
        s.camera.location=pos+Vector((1.6*(t/8-.5),0,0))
        key(s.camera,'location',i+1)
    s.camera.animation_data.action.name='AN_'+name+' Tracking'
    s['View']='Perspective' if three else 'Side orthographic';s['Pass']='Life' if live else 'Structure'
    s['Study']='A keeps architecture and the identical pilot performance. B adds an ensemble of atmosphere cues.'
    for f,l in [(1,'Arrival'),(49,'Notice'),(89,'Pause'),(124,'Hop'),(170,'Exit')]:s.timeline_markers.new(l,frame=f)
def sky():
    layer('Sky and distant country')
    # Camera-space matte with near hills at a separate physical depth.
    plate=pivot('Distant landscape',(0,0,-75),s.camera);plate.rotation_euler.x=-pi/2
    if three:plate.scale=(75*36/47/18.4,)*3
    q=Form();lo='FFE8AF' if farm else 'FFD59F';hi='50B6CE' if farm else '45437A'
    for i in range(96):
        z=-1.7+i*.076
        q.poly(mix(lo,hi,min(1,i/92)),0,[(-11,z),(11,z),(11,z+.079),(-11,z+.079)])
    q.poly(lo,0,[(-11,-7),(11,-7),(11,-1.69),(-11,-1.69)])
    sunx=(7.55 if three else 6.8) if farm else -3.5;sz=3.78 if farm else 3.45
    if live:
        for i in range(12):
            r=1.42-i*.075
            q.disk(sunx,-.012-i*.002,sz,r,r,mix(mix(lo,hi,.74),'FFF3BE' if farm else 'FFE8AB',.03+.021*i),56,True)
        q.disk(sunx,-.05,sz,.55,.55,'FFF9D6',56,True)
    for j in range(3):
        y=-.2-.1*j;h=-.95 if not three else 1.38
        c=(['97C9BE','66AAA1','408982'] if farm else ['B5929A','827698','50597C'])[j]
        pts=[(-12,-6)]
        for i in range(61):
            x=i*.4-12
            z=h+1.8-j*.58+sin(x*.65+j)*.4+sin(x*1.29-j*.5)*.13+rng.random()*.15
            if three:z-=.6
            pts.append((x,z))
        pts.append((12,-6));q.poly(c,y,pts)
    q.obj('Dawn ridges' if farm else 'Twilight ridges',p=plate)
    if live:
        for i,(x,z,w) in enumerate([(-7,3.3,1.25),(-2.7,4.05,1.05),(1.3,3.25,.78),(7.7,2.4,.86),(-.5,2.8,.45)]):
            a=Form();clr='FFFAE2' if farm else 'FFBDAC'
            for j in range(5):
                a.disk((j-2)*.34,0,.125 if j in [1,2] else .018,.51,.13+(.13 if j==2 else .04),clr,20,True)
            o=a.obj('FX_Cloud',(x,-.13,z),plate);o.scale=(w,1,w)
            anim(o,lambda ob,t:setattr(ob,'location',(x+.14*t,-.13,z)),24)
        if not farm:
            a=Form()
            for i in range(85):a.disk(rng.uniform(-10,10),-.09,rng.uniform(1.8,5.2),rng.uniform(.008,.029),.018,'FFF8D9',6,True)
            a.obj('First stars',p=plate)
def actor():
    layer('Alpine pilot')
    root=pivot(s.name+' Feet');body=pivot('Breathing',par=root)
    pilot.create(s.name,body,block,Shapes,rounded,pivot,key,'D2FA32',chase=three)
    if three:body.rotation_euler.z=.10
    q=Form()
    if three:q.disk(0,.03,.024,.86,.59,'AC7F50' if farm else '49506B',24);q.disk(0,0,.025,.68,.42,'926B47' if farm else '3B415A',24)
    else:q.disk(0,-1.37,.002,.79,.071,'916239' if farm else '303953',36,True)
    sh=q.obj('Contact')
    def progress(t,a,b):return pilot.smooth((t-a)/(b-a))
    for i in range(193):
        t=i/24
        x=-6.55+5.9*progress(t,.18,3.22)+7.1*progress(t,4.0,7.88)
        x+=.04*sin(t*5)
        j=max(0,1-((t-5.25)/.455)**2)
        k=max(0,1-((t-1.72)/.33)**2)
        hop=.92*j+.43*k
        strain=1+.015*sin(t*5)+.019*sin(t*14)+.095*exp(-((t-4.89)/.105)**2)-.17*exp(-((t-4.72)/.08)**2)-.18*exp(-((t-5.74)/.087)**2)-.105*exp(-((t-2.08)/.1)**2)
        y=(-.45+.34*sin(t*pi/3)) if three else 0
        root.location=(x,y,hop);key(root,'location',i+1)
        size=.625 if three else .698
        body.scale=(size/sqrt(strain),size,size*strain);key(body,'scale',i+1)
        sh.location=(x,y,0);sh.scale=(1-.32*hop,1-.3*hop,1)
        key(sh,'location',i+1);key(sh,'scale',i+1)
    for o in s.objects:
        if o.animation_data and 'AN_' not in o.animation_data.action.name:
            act=o.animation_data.action;act.name='AN_'+o.name
            if 'Eye ' in o.name or 'Brow ' in o.name or 'Lid ' in o.name or 'Smile' in o.name:
                for layer0 in act.layers:
                    for strip in layer0.strips:
                        for bag in strip.channelbags:
                            for curve in bag.fcurves:
                                for p in curve.keyframe_points:p.co.x=(p.co.x-1)*1.6+1
                                curve.update()

def ground():
    layer('Terrain and path')
    q=Form(); R=random.Random(445)
    if three:
        if farm:
            q.box(0,4,-.42,60,27,.38,'8EBA51')
            q.box(0,0,-.12,44,4.1,.12,'ECC586')
            for i in range(2):q.box(0,(i-.5)*3.89,0,44,.16,.011,'D5A866')
            if live:
                for i in range(200):
                    x,y=R.uniform(-12,12),R.uniform(-2.02,2.02)
                    q.disk(x,y,.003+i*.000018,R.uniform(.03,.21),.04,R.choice(['DDB477','F6D197','E3BB7C']),7)
                for i in [-1,1]:
                    for j in range(76):
                        x,y=R.uniform(-13,13),i*R.uniform(2.16,2.45)
                        q.disk(x,y,.001,.18,.13,'759F4D',7)
        else:
            q.box(0,9,-.44,60,42,.42,'616686')
            for i in range(3):
                radius=4.8-i*.36
                q.disk(0,4,-.016+.003*i,radius,radius,['9291A3','555E7A','85839A'][i],48)
            for i in [-1,1]:q.box(0,3+i*5.3,-.012,38,.18,.013,'BAB2AE')
            if live:
                for j in range(-11,14):
                    for i in range(-12,12):
                        x=i*1.15+(j%2)*.57;y=j*.68
                        if (x*x+(y-4)**2)**.5>4.95:
                            q.box(x,y,-.04,1.105,.65,.015+R.uniform(.010,.012),R.choice(['7A7894','777792','80809C','85829A']))
    else:
        c=['B96B3F','DF9651','FFE09A','7EB54D'] if farm else ['353953','535772','B4B3C0','9F99AE']
        q.box(0,0,-3.8,32,3.2,3.6,c[0]);q.box(0,0,-.38,32,3.24,.3,c[1]);q.box(0,0,-.12,32,3.28,.12,c[2])
        q.box(0,3,-.03,32,3.4,.23,c[3])
        if live:
            if farm:
                for j in range(3):
                    for i in range(38):
                        x=R.uniform(-11,11);z=-.59-.56*j+R.uniform(-.19,.18)
                        q.disk(x,-1.62-j*.02,z,R.uniform(.06,.25),R.uniform(.03,.105),R.choice(['D17E47','9E5739','EC9951']),6,True)
                for i in range(112):
                    x=R.uniform(-11,11)
                    q.poly('995737',-1.61,[(x,-.38),(x+.18,-.38),(x+.19,-.38-R.uniform(.03,.2))])
            else:
                for j in range(5):
                    for i in range(-12,13):
                        q.box(i*1.07+.535*(j%2),-1.62,-.88-.51*j,1.03,.08,.466,R.choice(['464B69','4A4D6B','454967']))
                for i in range(-10,11):q.box(i*1.1,-1.65,-.27,1.065,.12,.235,'828199')
            for i in range(18):
                x=R.uniform(-11,11)
                q.box(x,-1.72,-.1,.05,.02,.098,c[1])
    q.obj('Footing and pavers')
def roof(q,x,y,z,w,d,rise,c,trim):
    for side in [-1,1]:
        a=x+side*w/2
        for dy in [-d*.5,d*.5]:
            q.rail((a,y+dy,z),(x,y+dy,z+rise),.105,trim,6)
        q.face([(a,y-d/2,z),(a,y+d/2,z),(x,y+d/2,z+rise),(x,y-d/2,z+rise)],c if side<0 else tint(c,.86))
        q.box(a,y,z-.12,.13,d,.17,trim)
        if live:
            for i in range(1,8):
                b=-d*.5+d*i/8;q.rail((a,y+b,z+.01),(x,y+b,z+rise+.01),.038,tint(c,.77),5)
    q.rail((x,y-d/2-.12,z+rise),(x,y+d/2+.12,z+rise),.112,tint(c,1.15),8)
def tree(x,y,h,seed):
    q=Form();R=random.Random(seed); trunk='82503A' if farm else '49384A'
    shadow(q,0,0,h*.405,h*.33,'699846' if farm else '4F516A')
    q.rail((0,0,0),(-.07,0,h*.72),h*.064,trunk,7,.073)
    for a in [-1,1]:q.rail((0,0,h*.26),(a*h*.27,.08,h*.6),.12,trunk,6,.06)
    q.obj('Forked trunk',(x,y,0))
    q=Form()
    for i,(u,v,r) in enumerate([(-.21,.6,.23),(.215,.62,.235),(.008,.77,.275),(-.107,.56,.19),(.06,.585,.165)]):
        c=(['629E42','82B044','B0C943','83AF3B','A3C842'] if farm else ['22686B','30827A','43A181','327D77','3B9180'])[i]
        q.ball(u*h,-.055*h*i,(v-.28)*h,r*h,.79*r*h,r*h,c,9,5)
    if live:
        for i in range(31):
            u=R.uniform(-.32,.33);v=R.uniform(.52,.87)-abs(u)*.24
            q.ball(h*u,-h*.37,(v-.28)*h,h*.022,h*.014,h*.026,R.choice(['D7DB51','E3452A','FE6230'] if farm else ['67C18D','FFD277']),6,3)
    o=q.obj('FX_Orchard crown',(x,y,h*.28))
    if live:sway(o,.031,2.24,-x*.59)
def farmstead():
    layer('Farmstead')
    q=Form();x=-4.72;y=4.95;front=y-2;w=5.65;red='C74735';cream='FFE7BA';dark='583335'
    shadow(q,x+.7,y-.08,4,2.75,'759846')
    q.box(x,y,0,w,4,3.45,red)
    q.poly(red,front-.006,[(x-w/2,3.43),(x+w/2,3.43),(x,5.32)])
    if live:
        for i in range(-7,8):
            dx=i*.365
            q.box(x+dx,front-.02,0,.055,.05,5.3-abs(dx)*.68,'AC382C')
            if i%2==0:q.box(x+dx+.1,front-.026,0,.082,.05,5.25-abs(dx)*.68,'DC5335')
    roof(q,x,y,3.4,6.17,4.61,2.02,'334456',cream)
    for dx in [-2.735,2.735]:q.box(x+dx,front-.095,0,.18,.17,3.49,cream)
    q.box(x,front-.095,3.21,w,.15,.17,cream)
    q.box(x,front-.11,.0,2.58,.16,2.73,cream)
    q.box(x,front-.22,.0,2.29,.17,2.52,dark)
    for i in [-1,1]:
        dx=x+i*.572
        q.box(dx,front-.33,.05,1.11,.16,2.4,'AE342D')
        if live:
            for j in [-1,1]:
                q.rail((dx-j*.49,front-.432,.11),(dx+j*.49,front-.432,2.37),.062,cream,5)
            q.box(dx,front-.44,2.33,1.13,.05,.12,cream)
            q.box(dx,front-.44,.07,1.13,.05,.12,cream)
            q.box(x+i*.56,front-.08,3.58,.092,.18,.82,cream)
        q.box(x+i*2.01,front-.12,1.57,.84,.11,1.04,cream)
        q.box(x+i*2.01,front-.20,1.67,.64,.09,.84,'3E626C')
        if live:
            q.box(x+i*2.01,front-.27,2.06,.71,.05,.055,cream)
            q.box(x+i*2.01,front-.27,1.67,.055,.05,.85,cream)
    q.box(x,front-.14,3.54,1.22,.18,.94,cream);q.box(x,front-.27,3.63,1.03,.18,.75,dark)
    if live:
        for j in range(4):q.box(x,front-.38,3.66+j*.17,1.05,.05,.065,'B84930')
    q.box(x+.04,front-.47,.02,.083,.05,2.39,cream)
    # Silo
    q.tube(-8.06,6.2,0,1.15,5.0,'A5C9BA',18)
    q.ball(-8.06,6.2,5.02,1.148,1.148,1.04,'446278',20,7)
    for i in range(6):q.tube(-8.06,6.2,1.01*i,1.18,.06,'618690',18)
    q.obj('Barn and grain silo')
    a=Form();X=3.42;Y=7.45;H=4.16
    a.tube(X,Y,0,1.55,H+.35,'FFE3AC',16,.94)
    a.tube(X,Y,H+.23,1.18,1.48,'B23E2B',16,.08)
    a.tube(X,Y,H+.06,1.18,.20,'85402E',16)
    a.tube(X,Y,1.58,1.42,.14,'AE6643',16)
    a.box(X,Y-1.55,.0,.79,.23,1.32,'985035');a.box(X,Y-1.18,2.2,.45,.17,.81,'514144')
    if live:
        for j in range(18):
            t=j*TAU/18;a.tube(X+cos(t)*1.48,Y+sin(t)*1.48,1.6,.044,.41,'774A2F',5)
        a.tube(X,Y,1.97,1.52,.055,'9A5838',18)
    a.obj('Mill tower')
    b=Form()
    for i in range(4):
        t=i*pi*.5
        def pos(u,v,dep=0):return (u*cos(t)+v*sin(t),dep,v*cos(t)-u*sin(t))
        b.rail(pos(0,0),pos(0,2.8),.068,'774834',6)
        b.face([pos(.0,.67),pos(.36,.67),pos(.59,2.76),pos(0,2.76)],'FFF6D2')
        b.rail(pos(.36,.67),pos(.59,2.76),.035,'B47944',5)
        for j in range(6):b.rail(pos(0,.68+j*.41,-.018),pos(.38+j*.044,.68+j*.41,-.018),.027,'A96039',5)
    b.rail((0,-.21,0),(0,.25,0),.255,'673936',14);b.disk(0,-.23,0,.17,.17,'FFD169',16,True)
    o=b.obj('FX_Mill sails',(X,Y-1.64,H));o.rotation_euler.y=.63
    if live:anim(o,lambda ob,t:setattr(ob.rotation_euler,'y',.63+t*.63),4)
    tree(8.4,3.8,5.1,147);tree(-10.2,3.75,4.1,246)
    if three:tree(10.2,10.7,5.4,249);tree(-1.2,11.7,4.8,212)
    q=Form()
    for x in [-12,-10,-8,0,2,4,6,8,10,12]:
        q.box(x,2.35,0,.18,.18,1.18,'9E6639');q.box(x,2.35,1.18,.2,.2,.08,cream)
        if x not in [-8,12]:
            for z in [.33,.81]:q.box(x+1,2.34,z,2.03,.115,.145,'E4A65B')
    q.obj('Fence')

def bird(x,y,scale,phase,hen):
    # Body, articulated head, face, beak, wing, two legs and a contact patch.
    a=Form();feather='FFF9D1' if hen else '8DA6C7';wing='F6CE86' if hen else '3E5483'
    a.ball(0,0,.34,.37,.23,.29,feather,9,5)
    a.ball(-.03,-.17,.36,.232,.093,.142,wing,8,4)
    for i in range(3):
        a.rail((-.2,0,.34),(-.48-.035*i,0,.35+.117*i),.08,wing,6,.043)
    for u in [-.1,.1]:
        a.tube(u,0,.012,.021,.18,'E7882F',6)
        a.box(u+.04,0,.012,.115,.054,.028,'E7882F')
    ob=a.obj('FX_Hen' if hen else 'FX_Pigeon',(x,y,0))
    ob.scale=(scale,)*3
    a=Form()
    a.ball(.054,0,.19,.206,.181,.209,feather if hen else '405975')
    a.ball(.135,-.165,.224,.039,.023,.042,'152133',7,3)
    a.rail((.205,0,.155),(.396,0,.134),.082,'FFAE27',5,.002)
    if hen:
        for i in range(3):a.ball(-.055+i*.095,0,.36+.03*(i%2),.065,.059,.113,'E73525',6,4)
        a.ball(.17,0,.047,.072,.065,.08,'ED4532')
    else:a.tube(.056,0,.01,.148,.073,'36ABAC',8)
    head=a.obj('FX_Peck',(.205,0,.402),ob)
    q=Form()
    if three:q.disk(0,0,.024,.38*scale,.21*scale,'B38B51' if hen else '525671')
    else:q.disk(0,.02,.008,.41*scale,.049,'AC7F49' if hen else '525679',18,True)
    contact=q.obj('Bird shade',(x,y,0))
    for i in range(0,193,3):
        t=i/24;v=t+phase;step=max(0,sin(v*2.18))**6;dx=.31*pilot.smooth((v-.48)/.44)+.27*pilot.smooth((v-3.32)/.44)+.24*pilot.smooth((v-6.24)/.44)
        ob.location=(x+dx,y,.14*step*scale);key(ob,'location',i+1)
        contact.location.x=x+dx;key(contact,'location',i+1)
        head.rotation_euler.y=-.15+1.86*(max(0,sin(4.65*v))**4)*(1-step)
        key(head,'rotation_euler',i+1)
def flowers(q,x,y,z,sz,clr):
    q.rail((x,y,z),(x,y,z+.62*sz),.03*sz,'487D43',4)
    for j in range(5):
        a=j*TAU/5
        q.disk(x+.11*sz*cos(a),y-.045,z+sz*(.62+.11*sin(a)),.095*sz,.095*sz,clr,6,True)
    q.disk(x,y-.052,z+.62*sz,.084*sz,.084*sz,'F5A628',8,True)
def farm_life():
    layer('Field and work')
    R=random.Random(99);q=Form()
    # The far field and the lane read as separate ribbons in both views.
    if three:
        for j in range(7):
            yy=9.8+j*1.08
            q.box(0,yy,-.1,40,1.12,.18,['A4B842','E0BC53','8AAB44'][j%3])
        for i in range(47):
            x=R.uniform(-22,22);y=R.uniform(13,17);k=R.uniform(.65,2.16)
            q.ball(x,y,.38*k,k,.79*k,k,R.choice(['518E67','77A553','45896C']),8,4)
    else:
        for j in range(3):q.box(0,10+j,.1+.44*j,31,.6,.52,['B7C94B','DCB646','8CB14B'][j])
        for i in range(55):
            x=R.uniform(-13,13);k=R.uniform(.27,.71)
            q.ball(x,13,1.4,k,.34,k,R.choice(['548D56','7FAE50','4B8B64']),7,4)
        # Hanging roots under the cutaway, never floating above the path.
        for i in range(90):
            x=R.uniform(-11,11)
            q.poly(R.choice(['819D37','A4C74B','7DA13E']),-1.69,[(x-.24,-.19),(x+.24,-.19),(x+.096,-.23-R.random()*.24)])
    # Grouped crates and fruit
    for x,y,w,z in [(-7.43,2.12,1.21,0),(-6.34,2.02,.87,0),(-7.44,2.14,.93,.84),(-1.64,2.25,.91,0)]:
        shadow(q,x,y,.84,.52,'759041')
        q.box(x,y,z,w,.81,.81,'794131')
        for j in range(3):q.box(x,y-.42,z+.05+j*.26,w+.03,.073,.21,'CC7741')
        for u in [-1,1]:q.box(x+w*.42*u,y-.5,z,.108,.074,.84,'F1A85A')
        for j in range(5):q.ball(x+(j%3-1)*w*.287,y-.24+.33*(j//3),z+.831+.066*(j%2),.153,.158,.16,'EB4627' if j!=1 else 'F6B02C')
    for x,y,k in [(-2.27,3.2,.78),(6.5,2.91,.88),(7.32,2.5,1.012),(-8.22,3.5,.94)]:
        q.rail((x,y,.57*k),(x,y+.89,.57*k),.586*k,'DB953A',14)
        for j in range(4):q.disk(x,y-.02-j*.01,.57*k,(.547-.125*j)*k,(.547-.125*j)*k,['F8C951','EAA43F'][j%2],14,True)
    for i in range(52):
        x=R.choice([R.uniform(-10,-7),R.uniform(-3.3,-1.8),R.uniform(5,10)])
        flowers(q,x,R.uniform(1.2,1.9),0,R.uniform(.32,.9),R.choice(['FFF4B2','FFFCD5','FA7039']))
    for i in range(60):
        x=R.uniform(.75,5.7);y=R.uniform(.83,1.58)
        q.ball(x,y,.026,.034,.021,.028,'FFDD60',5,2)
    if three:
        for i in range(140):
            x=R.uniform(-12,12);y=R.uniform(-5,-2.62);h=R.uniform(.24,.6)
            for j in range(3):q.rail((x,y,0),(x+(j-1)*.14,y,h*.8),.056,'568C45',4,.003)
            if i%3==0:flowers(q,x,y,0,h*1.37,'FFEE9F')
    q.obj('Orchard baskets, hay, forage and wild flowers')
    # Linked clusters pivot at the roots. A spatial phase shift keeps the gust moving.
    proto=[]
    for j in range(3):
        u=Form()
        for i in range(9):
            x=R.uniform(-.36,.36);y=R.uniform(-.29,.29);h=R.uniform(.6,1.24)
            u.rail((x,y,0),(x,y,h),.021,'BD812A',4)
            u.rail((x,y,h-.15),(x+.055,y,h+.21),.062,['FFC939','FFE78A','E6AD36'][j],6,.032)
            u.rail((x,y,h+.19),(x+.068,y,h+.33),.022,'FFE285',4,.01)
            for sign0 in [-1,1]:u.poly('E1AC30',y,[(x,h*.47),(x+sign0*.17,h*.86),(x+sign0*.05,h*.5)])
        proto.append(u)
    lib={}
    for row in range(4 if three else 2):
        for i in range(19):
            x=-2.8+i*.63;y=3.08+row*.79
            if x<-.05 and y<5.55:continue
            pos=(x,y,(.2*row+.12) if not three else 0)
            j=i%3
            if j not in lib:o=lib[j]=proto[j].obj('FX_Wheat',pos)
            else:o=duplicate(lib[j],'FX_Wheat',pos)
            o.scale.z=R.uniform(.81,1.15)
            sway(o,.151,2.85,-.99*x+R.uniform(-.34,.34))
    layer('Farm animals')
    for x,y,k,v in [(-5.95,1.14,.93,.1),(1.55,1.13,.91,.6),(2.65,1.52,.61,.3),(3.49,1.34,.53,1.0)]:bird(x,y,k,v,True)
    for n in range(5):
        carrier=pivot('FX_Meadow butterfly')
        x=[-7.1,-2.5,1.1,5.62,7.1][n]
        anim(carrier,lambda ob,t:setattr(ob,'location',(x+.78*sin(1.6*t+n),1.34+.3*sin(2*t),1.77+.41*sin(t*2.35+n)+.225*cos(t*3.17))),3)
        for side in [-1,1]:
            a=Form();a.ball(side*.085,0,.034,.099,.032,.104,'FFE67E' if n%2 else 'F2782B',6,3)
            o=a.obj('FX_Wing',p=carrier)
            anim(o,lambda ob,t:setattr(ob.rotation_euler,'z',side*(.66+.65*sin(t*18+n))),2)
    for k in range(4):
        a=Form();a.rail((0,0,0),(-.146,0,.082),.022,'486E73',5);a.rail((0,0,0),(.146,0,.082),.022,'486E73',5)
        o=a.obj('FX_Swallow')
        def fly(ob,t):
            ob.location=(-5.8+1.6*t-.49*k,10.7,5.45+.36*sin(t*1.3)-k*.21)
            ob.scale.z=sin(t*9+k)
        anim(o,fly,2)

def square():
    layer('Square facades')
    q=Form()
    # Shopfronts have a wide gap to the skyline between the two blocks.
    for i,(x,y,w,h,c) in enumerate([(-10.4,8.8,3.76,5.4,'8795AC'),(-6.65,7.4,4.25,4.84,'C46B5A'),(-3.11,8.3,2.87,3.91,'EAAB65'),(3.34,8.83,2.7,4.53,'7395A2'),(6.68,7.77,4.17,5.16,'418889'),(10.64,8.8,3.77,4.15,'D06857')]):
        trim='FFE3B4';dark='303852'
        q.box(x,y+1.61,.0,w,3.22,h,c)
        q.box(x,y-.04,.06,w,.17,.28,tint(c,.69))
        for z in [h-.18,2.65]:q.box(x,y-.09,z,w+.12,.19,.129,trim)
        q.box(x,y+1.61,h,w+.32,3.58,.18,dark)
        q.box(x,y+1.61,h+.18,w+.11,3.42,.16,'5D5366')
        q.box(x+w*.27,y+2.17,h+.28,.52,.54,.72,tint(c,.8))
        q.box(x+w*.27,y+2.17,h+.91,.63,.62,.15,'474059')
        if live:
            for u in [-1,1]:
                q.box(x+u*w*.474,y-.115,.23,.116,.164,h-.36,tint(c,1.13))
        for j in range(3 if w>3 else 2):
            wx=x+((j-1)*w*.298 if w>3 else (j-.5)*w*.437);z=2.98
            a=min(h-z-.46,1.37)
            q.box(wx,y-.14,z,.84,.12,a+.13,trim)
            q.box(wx,y-.215,z+.079,.686,.09,a,dark if not live or (j+i*3)%4==0 else 'FFC46D')
            if live:
                q.box(wx,y-.287,z+.08,.052,.07,a,'755369')
                q.box(wx,y-.288,z+.08+a*.64,.77,.065,.068,'755369')
                q.box(wx,y-.25,z-.06,1.02,.34,.13,'FFF3D7')
                for sg in [-1,1]:q.box(wx+sg*.49,y-.216,z+.016,.13,.07,a+.12,tint(c,.64))
                if i%2==1:
                    q.box(wx,y-.42,z,.76,.26,.2,'854D43')
                    for k in range(6):
                        q.ball(wx+(k-2.5)*.103,y-.433,z+.22+.043*sin(k),.138,.109,.109,'448365',6,3)
                        q.ball(wx+(k-2.5)*.103,y-.47,z+.3+.043*sin(k),.074,.06,.086,'FF7572' if k%2 else 'FFE77C',6,3)
        q.box(x,y-.155,.0,w*.84,.19,2.34,dark)
        for j in [-1,0,1]:
            q.box(x+j*w*.259,y-.26,.34,w*.221,.064,1.69,'4F5874' if not live else ('EE905A' if i%2 else 'FFBE6A'))
            if live:
                for k in range(3):q.box(x+j*w*.259,y-.31,.7+k*.528,w*.238,.072,.061,dark)
        if live:
            if i in [1,4]:
                face='8A3246' if i==1 else '194863'
                q.box(x,y-.36,2.31,w*.754,.27,.64,face)
                sign(q,'CAFE' if i==1 else 'BOOKS',x,y-.51,2.62,w*.428,'FFEBAF')
            for k in range(11):
                x0=x+(k-5)*w/11
                c0=('E35046' if i%2 else '2B827F') if k%2==0 else 'FFE5AC'
                q.box(x0,y-.89,1.9,w/11+.005,1.218,.078,c0,pitch=.327)
                q.box(x0,y-1.471,1.525,w/11,.078,.23,c0)
                q.disk(x0,y-1.519,1.545,w/22,.138,c0,10,True)
            if three:
                for j in range(3):
                    for k in range(3):q.box(x+w*.5+.01,y+.54+.85*k,.45+j*1.412,.051,.48,.75,'AD786A' if (j+k)%2 else 'FFC677')
    # Beacon and clock on the skyline
    x=-.4;y=10.15 if three else 12.5
    q.box(x,y,0,2.31,2.6,5.88,'997489')
    for h in [3.91,5.79]:q.box(x,y,h,2.57,2.73,.19,'FACB99')
    q.rail((x,y,5.98),(x,y,6.82 if three else 7.18),1.72,'394464',4,.16)
    q.tube(x,y,6.8 if three else 7.16,.058,.36,'FFDF86',7)
    q.ball(x,y,7.22 if three else 7.58,.11,.11,.11,'FFCE68')
    q.disk(x,y-1.34,4.945,.748,.748,'343450',36,True)
    q.disk(x,y-1.365,4.945,.662,.662,'FFE19A' if live else 'DEBF9C',36,True)
    for j in range(12):
        a=TAU*j/12;q.disk(x+.54*cos(a),y-1.39,4.945+.54*sin(a),.043,.043,'5A3940',6,True)
    for a,b in [(.09,.477),(-.269,-.126)]:q.rail((x,y-1.423,4.945),(x+a,y-1.423,4.945+b),.036,'593849',6)
    if live:
        for dx in [-.9,.9]:q.box(x+dx,y-1.34,.04,.083,.06,3.875,'C49A97')
        q.disk(x,y-1.39,2.55,.55,.55,'56425A',24,True)
        q.box(x,y-1.366,.02,1.1,.053,2.531,'56425A')
        for dx in [-.31,0,.31]:q.box(x+dx,y-1.445,2.12,.089,.052,.503,'FFC775')
    q.obj('Shops, awnings and bell tower')
    tree(-10.12,4.25,4.43,422);tree(10.18,4.35,4.33,269)
    if three:tree(-12.39,5.93,6.04,922);tree(12.3,6.73,5.44,701)
    q=Form()
    for x in [-3.81,3.81]:
        for k in range(4):
            q.box(x,3.5+k*.168,.445,2.32,.148,.11,'CB7344')
            if k<3:q.box(x,4.124,.607+k*.169,2.32,.064,.127,'DB8755')
        for k in [-1,1]:
            q.box(x+k*.844,3.78,.005,.109,.56,.452,'272F48')
            q.box(x+k*.844,4.14,.245,.104,.092,.859,'272F48')
        shadow(q,x,3.95,1.41,.51,'4B516D',.014)
    for x in [(-3.84 if three else -4.92),4.92]:
        post=4.55 if three else 3.6
        q.tube(x,post,0,.17,.36,'262E45',10,.129)
        q.tube(x,post,.34,.086,3.104,'263250',8,.061)
        q.tube(x,post,3.434,.213,.15,'33364D',8,.306)
        q.tube(x,post,3.584,.242,.599,'FFF39B' if live else 'CBC5AC',8,.294)
        q.tube(x,post,4.18,.393,.275,'2B3352',8,.068)
        q.ball(x,post,4.47,.077,.077,.104,'EFB185',7,3)
        for dx in [-.253,.253]:q.box(x+dx,post-.02,3.56,.045,.064,.641,'34364B')
        if live:
            q.disk(x,post-.01,3.878,.17,.242,'FFFAD8',12,True)
            if three:
                for i in range(4):q.disk(x,post-.23,.023+.001*i,1.44-i*.249,1.28-i*.22,mix('8A7E89','CEA17D',i*.21))
    q.obj('Lampposts and public benches')
    layer('Fountain')
    q=Form()
    def tier(z,r,h,c,top=None):q.tube(0,4.28,z,r,h,c,28,top)
    shadow(q,0,4.28,2.52,2.39,'515477')
    tier(.0,2.17,.196,'555F7B');tier(.195,1.98,.452,'AFBAC0')
    tier(.32,1.996,.11,'74839A');tier(.635,2.096,.129,'F6D2A1')
    tier(.765,1.89,.029,'46BFD0' if live else '6794A8')
    tier(.789,.49,.86,'9DA7BB',.262)
    tier(1.61,.351,.28,'95A0AB',1.065);tier(1.89,1.076,.115,'EED5B1')
    tier(2.005,.94,.022,'60D7DA')
    tier(2.024,.25,.325,'8194A7',.153);tier(2.34,.214,.112,'FFCB7F')
    q.obj('Two-tier fountain')

def town_life():
    layer('Lantern walk')
    R=random.Random(75)
    q=Form()
    for i in range(2):
        # Two gently sagging cables frame the bell tower.
        def wire(t):return (-12+24*t,5.65+.35*i,5.46+.77*i+.66*cos(2*TAU*(t-.03+i*.021)))
        for k in range(54):q.rail(wire(k/54),wire((k+1)/54),.014,'2B3046',5)
        for j in range(28):
            x,y,z=wire((j+.5*i)/28)
            if i:
                u=Form();clr=['FA6B56','F4BE66','52C9B9','FFDDAD'][j%4]
                u.poly(clr,0,[(-.202,.01),(.202,.01),(.07,-.39)])
                u.poly(tint(clr,.81),-.007,[(.093,-.027),(.202,.01),(.07,-.39)])
                o=u.obj('FX_Festival flag',(x,y,z));sway(o,.19,3.23,-.67*x)
            else:
                q.tube(x,y,z-.113,.041,.118,'352E43',6)
                q.ball(x,y,z-.17,.086,.086,.116,'FFF7B0' if j%3 else 'FFB377',9,5)
    for x in [-7.39,-2.37,2.386,7.455]:
        y=2.88
        q.tube(x,y,.009,.327,.615,'A75248',9,.479)
        q.tube(x,y,.581,.503,.125,'EC8962',9)
        q.ball(x,y,.752,.508,.454,.214,'32756B')
        for i in range(10):flowers(q,x+R.uniform(-.39,.39),y+R.uniform(-.32,.22),.66,R.uniform(.37,.8),R.choice(['F96768','FFEB90','FEC4B6']))
    for x in [-6.7,6.62]:
        q.box(x,5.28,.0,.9,.78,.887,'383752')
        q.box(x,4.71,.08,1.56,.13,.836,'A3593F')
        for dz in [.16,.43,.7]:q.box(x,4.63,dz,1.59,.08,.205,'C27B4F')
        q.box(x,4.56,.92,1.83,.88,.169,'D88852')
        for dx in [-.674,.67]:
            q.box(x+dx,4.65,0,.107,.629,.953,'904643')
        if x>0:
            for j in range(8):q.box(x-.6+.16*j,4.43,1.082,.142,.368,.216+R.uniform(-.053,.108),['E9444B','EDC066','247082','FEF4D0'][j%4])
        else:
            for j in range(6):q.ball(x-.531+(j%3)*.486,4.42+(j//3)*.386,1.177,.215,.146,.152,'F4A64D')
    q.obj('Garlands, lights, flowers and vendor counters')
    if not three:
        m=Form()
        for x in [-7.28,6.94]:
            m.disk(x,-1.778,-1.74,1.002,.978,'787890',34,True)
            m.disk(x,-1.789,-1.74,.86,.856,'242E47',34,True)
            for j in range(-3,4):
                z=math.sqrt(.78**2-(j*.205)**2)
                m.box(x+j*.205,-1.811,-1.749-z,.089,.069,2*z,'555F75')
            m.box(x,-1.77,-2.61,2.04,.258,.85,'232F46')
        for j in range(78):
            x=R.uniform(-10.14,10.14);z=R.uniform(-.59,-.37)
            m.poly('397467',-1.764,[(x-.08,-.31),(x+.078,-.31),(x+.049,z)])
        m.obj('Stone arches below the square')
    # Water jets follow ballistic arcs. Separate rings pulse at the basin contacts.
    layer('Water jets')
    q=Form()
    for i in range(8):
        a=TAU*i/8-.19
        def pt(t):
            u=.09+t*1.632
            return (cos(a)*u,4.28+sin(a)*u,2.45+2.38*t-4.027*t*t)
        for j in range(18):
            q.rail(pt(j/18),pt((j+1)/18),.031 if j<13 else .022,'9CF9F5' if i%2 else '64DDE5',5)
        for j in range(2):
            b=Form()
            b.ball(0,0,0,.058,.058,.099,'D5FFFF',6,3)
            o=b.obj('FX_Spray')
            for k in range(0,193,2):
                u=(k/28+.32*i+j*.5)%1
                o.location=pt(u);o.scale=(sin(pi*u),)*3;key(o,'location',k+1);key(o,'scale',k+1)
        a1=Form()
        for k in range(11):
            a1.rail((.223*cos(k*TAU/12),.223*sin(k*TAU/12),0),(.223*cos((k+1)*TAU/12),.223*sin((k+1)*TAU/12),0),.017,'D5FFFF',4)
        o=a1.obj('FX_Ripple',pt(.998))
        anim(o,lambda ob,t:setattr(ob,'scale',(.55+.338*sin(t*7+i),)*3),3)
    for k in range(13):
        x=R.uniform(-1.17,1.17)
        a=Form();a.ball(0,0,0,.035,.035,.068,'D5FFFF',5,3);o=a.obj('FX_High spray')
        def spr(ob,t):
            d=(t*1.43+.18*k)%1
            ob.location=(x*.39*d,4.28+.31*d*sin(k),2.44+3.5*d-3.96*d*d);ob.scale=(.5+.65*sin(pi*d),)*3
        anim(o,spr,2)
    q.obj('Water arcs')
    layer('Residents')
    for x,c in [(-6.71,'9C3942'),(6.67,'306775')]:
        # Secondary cube residents share the alpine silhouettes and have their own trade dress.
        a=Form();a.box(0,0,0,.94,.78,1.195,c);a.box(0,-.404,.545,.805,.105,.53,'233651')
        for u in [-.164,.164]:a.box(u,-.466,.764,.132,.035,.183,'FFF1AC')
        if x<0:
            for u in [-.32,0,.32]:a.ball(u,0,1.389,.284,.34,.302,'FFF0D9')
            a.box(0,0,1.119,1.03,.93,.249,'FFE8D1')
        else:
            a.tube(0,0,1.19,.706,.08,'363650',12)
            a.tube(0,0,1.27,.506,.241,'363650',12);a.tube(0,0,1.277,.514,.084,'CA7956',12)
        o=a.obj('FX_Baker' if x<0 else 'FX_Bookseller',(x,5.28,.689))
        def greet(ob,t):
            nearby=exp(-((t-(.72 if x<0 else 7.3))/.62)**2)
            ob.rotation_euler.z=(.088+.41*nearby)*(-1 if x>0 else 1)
            ob.rotation_euler.y=.032*sin(t*4)+.08*nearby
            ob.location.z=.69+.044*sin(t*3)+.18*nearby
        anim(o,greet,3)
    for i,x in enumerate([-4.36,-3.63,1.82,2.65,4.68]):bird(x,1.432+.2*cos(i),.783 if i%2 else .65,.67*i,False)
    if three:
        q=Form()
        for i in range(44):
            x=R.uniform(-10,10);y=R.uniform(-4.7,-2.76)
            q.box(x,y,.005,.126,.071,.007,R.choice(['FFBF5C','DD6663','35B1A0']),turn=R.uniform(-2,2))
        q.obj('Paper confetti')

allcases=['01-Farm-2D','02-Farm-3D','03-Plaza-2D','04-Plaza-3D']
cases=[c for c in allcases if not cli or c[:2] in cli]
blank=bpy.context.scene
for name in cases:
    for take in 'AB':
        stage(name+'-'+take)
        sky();ground()
        if farm:
            farmstead()
            if live:farm_life()
        else:
            square()
            if live:town_life()
        actor();s.frame_set(85)
        print('BUILT',s.name,len(s.objects),flush=True)
        if live and cli and 'batch' not in cli:
            s.render.resolution_percentage=75
            s.render.filepath=str(Path(cli[0])/(name+'.png'))
            bpy.ops.render.render(write_still=True,scene=s.name)
bpy.context.window.scene=bpy.data.scenes[cases[0]+'-B']
bpy.data.scenes.remove(blank)
for a in bpy.context.screen.areas:
    if a.type=='VIEW_3D':
        a.spaces.active.region_3d.view_perspective='CAMERA'
        a.spaces.active.overlay.show_overlays=False
        sh=a.spaces.active.shading;sh.light='FLAT';sh.color_type='MATERIAL';sh.show_specular_highlight=False
if 'batch' in cli:
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(cli[0])/(cases[0][:2]+'.blend')),compress=True)
if not cli:
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(P/'Level-Atmosphere.blend'),compress=True)

"""The alpine pilot. Keep cosmetic animation below the measured movement and scale."""
from math import atan, pi
from mathutils import Matrix


def smooth(v):
    v = min(1., max(0., v))
    return v*v*(3-2*v)


def window(f, rise, start, end, fall):
    return smooth((f-rise)/(start-rise)) * smooth((fall-f)/(fall-end))


def pose(f, chase, constant):
    # The same performance runs on the control and treatment sides.
    anticipation = window(f, 5, 19, 24, 38)
    launch = window(f, 23, 42, 54, 83)
    cruise = window(f, 40, 70, 161, 182)
    brake = window(f, 165, 183, 198, 214)
    blink = max(window(f, 77, 82, 85, 91), window(f, 197, 201, 204, 209))
    wink = window(f, 212, 219, 227, 238)
    glance = window(f, 104, 115, 124, 137)
    if constant:
        launch = brake = anticipation = 0
        cruise = 1
    focus = .64*anticipation + .78*launch + .43*cruise
    lift = .43+.53*brake + (.76 if constant else .32)*wink - .33*focus + .10*glance
    gaze = (.13*glance-.057*brake if chase else
            .105*anticipation+.105*launch+.057*cruise-.145*glance-.072*brake)
    smile = .19 + .76*cruise + .81*wink - .18*brake
    return gaze, lift, focus, blink, wink, smile


def create(n, body, block, Shapes, rounded, pivot, key, accent, chase=False, constant=False):
    def tag(name):
        return n+' • '+name

    # Keep the shell square to the track. Only the orthographic artwork
    # needs a raised rear roof edge to show the three stripes from the side.
    pilot = pivot(tag('Pilot'), (0,0,0), body)
    height, depth, bevel = 2.24, 1.92, .092
    rise = 0. if chase else .345
    roof_depth = depth-2*bevel
    shell=block(tag('Shell'),pilot,2.24,height,depth,.205,bevel,0,0,height/2,
                ['172B37','496876','2E4858','0B1720'])
    if rise:
        for v in shell.data.vertices:
            along = min(1.,max(0.,.5+v.co.y/roof_depth))
            up = (v.co.z+height/2)/height
            v.co.z -= rise*(1-along)*up
            v.co.x *= 1-.118*along*up
        shell.data.update()

    art = pivot(tag('Face'), (0,0,0), pilot)
    art.scale.z = (height-rise)/height
    block(tag('Glass'),art,1.79,1.01,.134,.165,.058,0,-.997,1.23,
          ['081923','0A1C27','10242E','46606A'])
    visor=Shapes()
    visor.poly('122832',-1.073,[(-.77,1.61),(-.67,1.665),(.15,1.665),(-.165,.802),(-.68,.802),(-.77,.875)])
    for i in range(3):
        visor.stripe('6B878D',-1,-.233+.142*i,.346,.084,.183,.085)
        slash=block(tag('Roof slash '+str(i+1)),pilot,.195,.96,.023,.025,.009,
                    -.375+i*.375,0,height-rise*.5+.008,[accent,accent,'AECF21',accent])
        slash.rotation_euler=(Matrix.Rotation(atan(rise/roof_depth),3,'X') @
                              Matrix.Rotation(-.32,3,'Z') @ Matrix.Rotation(pi/2,3,'X')).to_euler()
    visor.rect('39535E',-1,-.845,1.94,1.69,.037)
    visor.flat(tag('Optics'),art)

    def arc(name,span,rise,thickness):
        graphic=Shapes()
        def vertex(k,side):
            u=k/8-1
            return span*u*.5,rise*(1-u*u)+side*thickness*(.59-.19*u*u)
        for j in range(16):
            graphic.poly(accent,-1.112,[vertex(j,-1),vertex(j+1,-1),vertex(j+1,1),vertex(j,1)])
        return graphic.flat(tag(name),art)

    eyes=[]
    for side in ('L','R'):
        led=Shapes()
        led.poly('A0C522',-1.085,[(x,z-.021) for x,z in rounded(.33,.35,.063)])
        led.poly(accent,-1.094,rounded(.33,.34,.063))
        led.rect('F0FFA3',-1.101,-.1,.102,.20,.032)
        eye=led.flat(tag('Eye '+side),art)
        eyes.append((eye,arc('Brow '+side,.475,.068,.102),arc('Lid '+side,.40,.116,.124)))
    mouth=arc('Smile',.367,-.098,.095)

    def animate(obj,field,value,f):
        setattr(obj,field,value)
        key(obj,field,(f+1)/2)

    # Short opening and closing holds make the eyelids legible at 30 fps.
    frames=sorted(set(range(1,242,4)) | {19,24,42,54,70,82,85,91,115,124,161,182,198,204,209,212,219,227,238,240})
    for f in frames:
        dx,lift,focus,blink,wink,smile=pose(f,chase,constant)
        for i,(eye,brow,lid) in enumerate(eyes):
            sign=2*i-1
            closed=max(blink,wink if i==0 else 0)
            x=sign*.384+dx
            z=1.165+.043*smile+.062*lift-.039*focus
            animate(eye,'location',(x,0,z),f)
            animate(eye,'scale',(1-.09*closed,1,(1-closed)*(1-.28*focus+.08*lift)),f)
            animate(lid,'location',(x,0,z-.056),f)
            animate(lid,'scale',(closed,1,closed),f)
            animate(brow,'location',(x-.013*sign,0,1.399+.182*lift+sign*.044*wink),f)
            animate(brow,'rotation_euler',(0,-sign*(.48*focus-.14*smile),0),f)
            animate(brow,'scale',(1,1,.88+.44*lift),f)
        animate(mouth,'location',(dx,0,.948+.029*lift),f)
        animate(mouth,'scale',(smile,1,smile),f)
    return pilot

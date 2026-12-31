"""Encode the eight lossless frame sequences. Requires FFmpeg and the original PCM tracks."""
from pathlib import Path
import sys,subprocess
P=Path(__file__).resolve().parents[1]
frames=Path(sys.argv[1]).resolve()
for name in ['Clips','media']:(P/name).mkdir(exist_ok=True)
def ff(*a):
    subprocess.run(['ffmpeg','-loglevel','error','-nostdin','-y',*map(str,a)],check=True)
def video():
    return ['-c:v','libx264','-threads','4','-preset','veryfast','-crf','16','-g','24','-pix_fmt','yuv420p','-movflags','+faststart','-c:a','aac','-b:a','192k']
reel=[]
for case in ['01-Farm-2D','02-Farm-3D','03-Plaza-2D','04-Plaza-3D']:
    for take in ['A','B']:
        seq=frames/(case+'-'+take)
        assert len(list(seq.glob('f*.png')))==192,seq
        audio=P/'Audio'/(case.split('-')[1]+'-'+take+'.wav')
        out=P/'Clips'/(seq.name+'.mp4')
        ff('-framerate','24','-start_number',1,'-i',seq/'f%04d.png','-i',audio,*video(),out)
        print(out.name,flush=True)
        if take=='B':
            ff('-i',seq/'f0062.png','-frames:v',1,'-q:v',2,P/'media'/(case+'.jpg'))
            reel+=['-i',out]
ff(*reel,'-filter_complex',''.join('[%s:v][%s:a]'%(j,j) for j in range(4))+'concat=n=4:v=1:a=1[vid][snd]','-map','[vid]','-map','[snd]',*video(),P/'Level-Atmosphere.mp4')
ff(*sum([['-i',P/'media'/(name+'.jpg')] for name in ['01-Farm-2D','02-Farm-3D','03-Plaza-2D','04-Plaza-3D']],[]),'-filter_complex','[0:v][1:v]hstack[a];[2:v][3:v]hstack[b];[a][b]vstack,scale=1600:900','-frames:v',1,'-q:v',2,P/'media'/'Four-views.jpg')

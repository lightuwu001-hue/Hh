"""Check audible, unclipped stereo and identical performance length."""
from pathlib import Path
import sys, wave
from array import array
base=Path(sys.argv[1])
for n in ['Farm','Plaza']:
    for take in 'AB':
        f=base/(n+'-'+take+'.wav')
        assert f.exists(), f.name
        with wave.open(str(f),'rb') as w:
            assert (w.getnchannels(),w.getsampwidth(),w.getframerate(),w.getnframes())==(2,2,48000,384000)
            v=array('h',w.readframes(384000))
        assert 1200 < max(map(abs,v)) < 32200
        if take=='A':control=v
        else:
            assert len(set(v))>2000 and v!=control
            assert sum(abs(a-b) for a,b in zip(v[::2],v[1::2]))>len(v)*10
            assert sum(v0*v0 for v0 in v)>sum(v0*v0 for v0 in control)
print('Four stereo tracks pass.')

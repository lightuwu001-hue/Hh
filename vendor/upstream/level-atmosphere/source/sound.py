"""Original environmental effects. No music, recordings, downloads or external sound banks."""
import numpy as np
from pathlib import Path
import wave
P=Path(__file__).resolve().parents[1]/'Audio'
P.mkdir(exist_ok=True)
R=48000; N=8*R
T=np.arange(N)/R
rand=np.random.default_rng(907)
def band(n,lo,hi):
    fr=np.fft.rfftfreq(n,1/R)
    z=np.fft.rfft(rand.standard_normal(n))
    z*=np.exp(-.5*((fr-(lo+hi)/2)/((hi-lo)*.31))**2)
    a=np.fft.irfft(z,n)
    return a/(a.std()+1e-9)
def pan(x,p):
    return np.stack([x*np.sqrt(.5-.46*p),x*np.sqrt(.5+.46*p)],axis=1)
def add(buf,t,x,p):
    i=int(t*R);j=min(N,i+len(x));buf[i:j]+=pan(x[:j-i],p)
def unit(d):return np.arange(round(R*d))/R
def wet(name,b):
    assert np.isfinite(b).all(),name
    a=np.tanh(b)*.88
    edge=np.minimum(1,np.minimum(T,8-T)*18)
    with wave.open(str(P/(name+'.wav')),'wb') as out:
        out.setparams((2,2,R,0,'NONE','NONE'))
        out.writeframes((a*edge[:,None]*32767).astype('<i2').tobytes())
for farm in [True,False]:
    b=np.zeros((N,2))
    loc='Farm' if farm else 'Plaza'
    # Identical contact effects in the dry and dressed takes.
    for t,amp in [(2.053,.24),(5.706,.33)]:
        u=unit(.24)
        x=amp*(np.sin(2*np.pi*(134*u-124*u*u))*np.exp(-u*24)+.41*band(len(u),120,950)*np.exp(-u*39))
        x+=amp*.24*band(len(u),1400,4700)*np.exp(-u*57)
        add(b,t,x,-.24 if t<3 else .26)
    wet(loc+'-A',b)
    for j in range(2):
        if farm:
            gust=.79+.28*np.sin(2.85*T-j*.79)+.16*np.sin(4.2*T+1.3*j)
            b[:,j]+=(.029*band(N,120,595)+.007*band(N,1400,5300))*gust
            b[:,j]+=.011*band(N,80,240)
        else:
            b[:,j]+=.019*band(N,145,510)+.007*band(N,820,2030)
            b[:,j]+=.0033*band(N,2200,5500)
    if farm:
        for t in [.21,.413,1.78,1.91,3.27,3.43,3.68,6.34,6.47,7.53]:
            u=unit(rand.uniform(.092,.216))
            f=rand.uniform(2200,3420)+rand.uniform(360,1030)*np.sin(11*u+.47)+115*np.sin(112*u)
            x=.045*np.maximum(0,np.sin(np.pi*u/u[-1]))**1.82*np.sin(2*np.pi*np.cumsum(f)/R)
            add(b,t,x,-.42+.23*np.sin(t))
        for t in [2.6,2.76,4.68,4.835,5.065,7.043]:
            u=unit(.145)
            z=2*np.pi*(685*u-1334*u**2+.03*np.sin(261*u))
            add(b,t,.062*(np.sin(z)+.43*np.sin(2*z)+.21*band(len(u),580,1600))*np.maximum(0,np.sin(np.pi*u/u[-1]))**1.6,.38)
        for t in [.82,3.31,5.806]:
            u=unit(.67)
            add(b,t,.027*band(len(u),210,811)*np.sin(np.pi*u/u[-1])**3,.52)
    else:
        # Fountain bed and moving, spatially spread individual droplet impacts.
        b+=pan(.026*band(N,380,3040)+.009*band(N,2700,6900),.075-.15*T/8)
        for i in range(910):
            u=unit(rand.uniform(.024,.116))
            f=rand.uniform(560,3100)
            x=rand.uniform(.008,.037)*np.sin(2*np.pi*f*(u+2.8*u**2))*np.exp(-u*61)*np.minimum(1,u*900)
            add(b,rand.uniform(.01,7.96),x,rand.uniform(-.38,.38))
        for t in [.66,2.24,4.18,5.93,7.53]:
            u=unit(.343);z=2*np.pi*(rand.uniform(330,407)*u+9*np.sin(8*u))
            add(b,t,.048*(np.sin(z)+.21*np.sin(z*2))*np.sin(np.pi*u/u[-1])**2,rand.choice([.6,-.58]))
        for t in [1.7,1.82,6.74,6.84,6.95]:
            u=unit(.09)
            add(b,t,.037*band(len(u),550,3020)*np.sin(np.pi*u/u[-1])**2,.55 if t>3 else -.57)
    wet(loc+'-B',b)

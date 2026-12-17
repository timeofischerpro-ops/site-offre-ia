import numpy as np, wave, sys
SR=44100
rng=np.random.default_rng(7)
def lp(x,fc):
    a=np.exp(-2*np.pi*fc/SR); y=np.zeros_like(x); s=0.0
    for i in range(len(x)): s=(1-a)*x[i]+a*s; y[i]=s
    return y
def hp(x,fc): return x-lp(x,fc)
def save(n,x):
    x=x/ max(1e-9,np.max(np.abs(x)))*0.95
    w=wave.open(f'sfx5/{n}.wav','wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((x*32767).astype('<i2').tobytes()); w.close()
def T(d): return np.arange(int(d*SR))/SR
# explosion
t=T(1.8); n=rng.standard_normal(len(t))
x=lp(n,900)*np.exp(-2.8*t)*0.9+np.sin(2*np.pi*(95*t-20*t*t))*np.exp(-3.2*t)+0.25*hp(n,2500)*np.exp(-9*t)
save('explosion',x)
# splash
t=T(0.9); n=rng.standard_normal(len(t)); env=(1-np.exp(-60*t))*np.exp(-5*t)
x=hp(lp(n,6000),500)*env*(0.6+0.4*np.sin(2*np.pi*35*t)**2)
save('splash',x)
# vibration x2
t=T(0.34); buzz=np.sign(np.sin(2*np.pi*165*t))*0.5+np.sin(2*np.pi*165*t)
gate=((t<0.14)|((t>0.19)&(t<0.33))).astype(float)
save('vibre',lp(buzz,1200)*gate)
# allume (gaz)
t=T(0.7); n=rng.standard_normal(len(t))
x=np.where(t<0.012,1.0,0)*rng.standard_normal(len(t))+0.5*hp(lp(n,5000),800)*np.exp(-3*t)*np.clip((t-0.05)*40,0,1)+0.6*lp(n,300)*np.clip((t-0.06)*30,0,1)*np.exp(-5*(t-0.06)).clip(0,1)
save('allume',x)
# pas
t=T(0.16); n=rng.standard_normal(len(t))
x=lp(n,700)*np.exp(-35*t)+np.sin(2*np.pi*70*t)*np.exp(-30*t)
save('pas',x)
# porte
t=T(0.7); n=rng.standard_normal(len(t))
x=lp(n,500)*np.exp(-14*t)+np.sin(2*np.pi*55*t)*np.exp(-9*t)+0.5*hp(n,3000)*np.exp(-120*t)
save('porte',x)
# etouffe (sifflement qui retombe)
t=T(1.8); n=rng.standard_normal(len(t)); env=np.exp(-1.7*t)*(1-np.exp(-30*t))
x=hp(lp(n,3500),600)*env + 0.5*lp(n,200)*np.exp(-3*t)
save('etouffe',x)
# lit de feu : crépitement 34 s
d=34; t=T(d); n=rng.standard_normal(len(t))
rumble=lp(n,260)*0.9+hp(lp(n,2500),300)*0.25
fl=lp(n,6)*8; roar=lp(rng.standard_normal(len(t)),700)*(0.5+np.clip(fl,-0.4,0.4))
pops=np.zeros(len(t))
for _ in range(int(d*38)):
    i=rng.integers(0,len(t)-900); L=rng.integers(120,700)
    pops[i:i+L]+=rng.standard_normal(L)*np.exp(-np.arange(L)/(L/5))*rng.uniform(0.2,1.0)
x=0.55*roar+0.25*rumble+0.9*hp(pops,900)
save('feu_lit',x)
print('ok')

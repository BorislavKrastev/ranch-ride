import numpy as np,subprocess
from scipy.ndimage import gaussian_filter as gf,zoom,map_coordinates
from PIL import Image
N=1024;SPAN=5600.;CZ=220.;C=SPAN/N;rng=np.random.default_rng(11)
def noise(n,f,seed):
    r=np.random.default_rng(seed);k=int(np.ceil(f))+3;g=r.normal(size=(k,k,2));g/=np.linalg.norm(g,axis=2,keepdims=True);t=np.arange(n)/n*f;i=t.astype(int);u=t-i;s=u*u*u*(u*(u*6-15)+10)
    Y,X=np.meshgrid(i,i,indexing='ij');V,U=np.meshgrid(u,u,indexing='ij');SV,SU=np.meshgrid(s,s,indexing='ij');d=lambda a,b:g[Y+a,X+b,0]*(U-b)+g[Y+a,X+b,1]*(V-a)
    return ((d(0,0)*(1-SU)+d(0,1)*SU)*(1-SV)+(d(1,0)*(1-SU)+d(1,1)*SU)*SV)*1.5
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
ax=(np.arange(N)+.5)*C-SPAN/2;X,Z=np.meshgrid(ax,ax+CZ)
wx=X+noise(N,5,1)*220;wz=Z+noise(N,5,2)*220
d=np.hypot(np.maximum(abs(wx)-430,0),np.maximum(np.maximum(-330-wz,wz-860),0))
h=np.zeros((N,N));a=1.;w=np.ones((N,N));f=5.5
for o in range(8):
    n=(1-np.clip(abs(noise(N,f,20+o)),0,1))**2.2;h+=n*a*w;w=np.clip(n*1.5,0,1);a*=.47;f*=2.03
h=(h-h.min())/(np.percentile(h,99.8)-h.min())
north=ss(200,-900,Z);A=520+430*north+80*noise(N,3,40)
base=ss(40,1050,d)
H=base*A*(.18+.95*h**1.35)+ss(0,300,d)*45
H=H/C # work in cell units so slopes are real
H.astype('<f4').tofile('a.f32');subprocess.check_call(['./ero',str(N),'900000','a.f32','b.f32']);H=np.fromfile('b.f32','<f4').reshape(N,N)*C
H=np.maximum(H,gf(H,14)-110);H=np.maximum(H,-15);H=gf(H,.6);print('height',H.min(),H.max())
M=2048;c=SPAN/M;HH=zoom(H,2,order=3,mode='nearest',grid_mode=True)
dt=sum(noise(M,150*2.1**k,60+k)*.5**k for k in range(3));gy,gx=np.gradient(HH,c);sl=np.hypot(gx,gy);HH=HH+dt*5*ss(.35,1.,sl)
gy,gx=np.gradient(HH,c);sl=np.hypot(gx,gy);nrm=np.stack([-gx,np.ones_like(gx),-gy],2);nrm/=np.linalg.norm(nrm,axis=2,keepdims=True)
S=np.array([-.80,.52,.32]);S/=np.linalg.norm(S)
# sun visibility by marching, soft edge
vis=np.ones((M,M));Yi,Xi=np.mgrid[0:M,0:M].astype(np.float32);hor=np.hypot(S[0],S[2]);k=S[1]/hor
for st in np.r_[np.arange(2,40,2),np.arange(40,420,7)]:
    q=map_coordinates(HH,[Yi+S[2]/hor*st,Xi+S[0]/hor*st],order=1,mode='nearest');vis=np.minimum(vis,np.clip(.5+(HH+k*st*c-q)/(3+st*c*.03),0,1))
ao=np.clip(1-sum(np.clip((gf(HH,s)-HH)/(s*c)*1.1,-.12,.5) for s in(3,9,28))*.55,.35,1.12)
n1=noise(M,40,80)+.5*noise(M,95,81);n2=noise(M,260,82)+.6*noise(M,520,83);fine=rng.normal(size=(M,M));fine=gf(fine,.7);fine/=fine.std()
rgb=lambda *v:np.array(v,float)
strata=np.sin(HH/9+n1*3+gx*2)*.5+.5
rock=rgb(.30,.275,.255)[None,None]*(.72+.38*strata+.20*n2)[...,None]*(1+.10*fine)[...,None]
rock=rock*(1-.25*ss(.2,.9,n1)[...,None]*rgb(0,.25,.5))
scree=rgb(.40,.37,.33)*(1+.12*fine+.1*n2)[...,None]
mead=rgb(.27,.235,.11)*(1+.10*fine+.25*n1)[...,None]
fir=rgb(.045,.068,.040)*(1+.42*fine+.25*n2)[...,None];asp=rgb(.36,.25,.06)*(1+.3*fine)[...,None]
col=mead.copy();mix=lambda a,b,m:a*(1-m[...,None])+b*m[...,None]
tl=300+70*n1;forest=ss(-.25,.12,n1*.8+.35+n2*.35-ss(tl-90,tl+40,HH)*1.5-ss(.95,1.5,sl)*.9+ss(20,120,HH)*.35)
col=mix(col,scree,ss(tl-40,tl+90,HH));col=mix(col,rock,ss(.62,1.0,sl+.12*n2));col=mix(col,fir,forest);col=mix(col,asp,forest*ss(.35,.6,noise(M,55,90)+.25*n2)*ss(210,120,HH))
snow=ss(-.12,.18,(HH-470-90*n1)/260+.30*nrm[...,2]*-1+.18*(1-ao)*2-ss(.9,1.75,sl)*.75+n2*.12);col=mix(col,np.broadcast_to(rgb(.83,.87,.94),col.shape),snow)
nd=np.clip(nrm@S,0,1);sun=rgb(1.0,.80,.56)*3.0;sky=rgb(.42,.55,.80)*.85
lit=col*(sun*(nd*vis)[...,None]+sky*((.55+.45*nrm[...,1])*ao)[...,None]+rgb(.35,.28,.18)*.35*(1-nrm[...,1])[...,None])
print('lit p50,p99',np.percentile(lit,[50,90,99.5]).round(3));lit=np.clip(lit/2.4,0,1)
sr=np.where(lit<.0031308,lit*12.92,1.055*lit**(1/2.4)-.055);Image.fromarray((sr*255+.5).astype('uint8')).save('/root/ranch-game/game/public/tex/peaks.webp',quality=80,method=6)
G=257;gi=np.linspace(0,N-1,G);hm=map_coordinates(gf(H,1.2),np.meshgrid(gi,gi,indexing='ij'),order=1);hm=np.clip(hm/1200*65535,0,65535).astype('<u2');open('/root/ranch-game/game/public/tex/peaks.bin','wb').write(hm.tobytes());print('hm',hm.max()/65535*1200)

# Zori: chestnut hair, suede jacket with fleece collar, slimmer and shorter. Wolf rig. New props.
from human import *
import rig
webp=lambda *a:rig.webp(*a)
write=lambda *a:rig.write(*a)
import human as H
def zori():
    n='girl'; v,nn,t,uv=load(n,0); im=Image.open('/root/ranch-game/src_assets/x_girl_diffuse.png').convert('RGB'); S=im.size[0]; D=np.asarray(im).astype(np.float32)
    P,M=raster(uv,v[t],S); x,y,z=abs(P[...,0]),P[...,1],P[...,2]; L=D@np.array([.3,.59,.11]); sat=(D.max(2)-D.min(2))/np.maximum(D.max(2),1)
    bl=lambda a,r:np.asarray(Image.fromarray(np.clip(a,0,255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(float)
    Lb=bl(L,10); rng=np.random.default_rng(5); nz=bl(128+rng.normal(0,60,(S,S)),1.2)-128; nz/=nz.std(); big=bl(128+rng.normal(0,127,(S,S)),14)-128; big/=big.std()
    arm=(x>girl['armin'](y))&(y>.075)&(y<.60); openw=np.interp(y,[.05,.2,.35,.5,.56],[.075,.062,.055,.045,.04])
    skin=(D[...,0]>150)&(D[...,0]-D[...,2]>35)&(sat<.55)&(L>120)
    torso=(~arm)&(y>.10)&(y<.585)&~((z>0)&(x<openw))&(x<girl['armin'](y)+.02)
    j=M&(arm|torso)&~(skin&(y>.50))
    shade=np.clip(Lb/np.median(Lb[j]),.72,1.25)**.6*(1+.06*nz+.05*big)
    seam=np.exp(-((y-.10)/.006)**2)*.0+np.where(arm,np.exp(-((y-.105)/.004)**2),np.exp(-((x-openw)/.005)**2)*(z>0))
    sue=np.array([139,92,56])[None,None]*shade[...,None]*(1-.40*seam[...,None])
    col=j&(y>.525)&(x<.115)&~arm; fle=np.array([98,62,38])[None,None]*(1+.10*nz+.05*big)[...,None]; sue=np.where(col[...,None],fle,sue)
    D=np.where(j[...,None],sue,D)
    hair=M&(y>.40)&(y<.775)&(L<95)&~((z>.045)&(x<.062))&~j&(sat>.12); print('jacket',j.sum(),'collar',col.sum(),'hair',hair.sum(),'med',np.median(L[hair]))
    k=np.clip(L/np.median(L[hair]),.45,2.2)[...,None]; D=np.where(hair[...,None],np.array([112,56,29])*k**.8,D)
    Image.fromarray(np.clip(D,0,255).astype(np.uint8)).save('x_girl2_diffuse.png')
    import shutil
    shutil.copy('x_girl_normal.png','x_girl2_normal.png')
    for i in range(3): shutil.copy(f'x_girl_{i}.npz',f'x_girl2_{i}.npz')
    H.human('girl2',girl,np.array([.785,.845,.775]))
def wolf():
    n='wolf'; v,nn,t,uv=load(n,0); g=-v[:,1].min(); print('wolf',v.min(0).round(2),v.max(0).round(2)); B=[]
    def b(n,p,j,seg,R): B.append(dict(n=n,p=p,j=j,seg=seg,R=R))
    b('body',None,[0,.10,-.05],[([0,.10,-.15],[0,.10,.10])],.2); b('hip','body',[0,.12,-.16],[([0,.10,-.2],[0,.08,-.42])],.19); b('chest','body',[0,.10,.12],[([0,.10,.12],[0,.10,.32])],.21)
    b('neck1','chest',[0,.24,.40],[([0,.24,.40],[0,.40,.54])],.16); b('neck2','neck1',[0,.38,.52],[([0,.38,.52],[0,.46,.62])],.15); b('head','neck2',[0,.46,.62],[([0,.46,.64],[0,.30,.90])],.17)
    T=[[0,.18,-.49],[0,.02,-.63],[0,-.10,-.76],[0,-.21,-.93]]; b('tail1','hip',T[0],[(T[0],T[1])],.08); b('tail2','tail1',T[1],[(T[1],T[2])],.08); b('tail3','tail2',T[2],[(T[2],T[3])],.08)
    for s,sg in(('L',1),('R',-1)):
        X=.135*sg; q=lambda y,z:[X,y,z]
        for nm,p,a,c,R in(('FU','chest',q(.10,.30),q(-.12,.27),.10),('FL','FU',q(-.12,.27),q(-.42,.35),.07),('FC','FL',q(-.42,.35),q(-.54,.37),.055),('FH','FC',q(-.54,.37),q(-.63,.50),.06),
                          ('HU','hip',q(.12,-.33),q(-.11,-.23),.12),('HL','HU',q(-.11,-.23),q(-.36,-.49),.08),('HC','HL',q(-.36,-.49),q(-.54,-.44),.055),('HH','HC',q(-.54,-.44),q(-.63,-.31),.06)):
            b(nm+s,p if p in('chest','hip') else p+s,a,[(a,c)],R)
    def gate(v,D,I):
        for k,i in I.items():
            if k[-1] in 'LR' and k[0] in 'FH': D[v[:,0]*(1 if k[-1]=='L' else -1)<.015,i]=9
    W=weights(v,t,B,10,gate); tr=cKDTree(v); a,bn,c,d=load(n,1); dd,ii=tr.query(a,k=3); w=1/(dd+1e-4); w/=w.sum(1,keepdims=True)
    write('wolf',[(v,nn,t,uv,W),(a,bn,c,d,(W[ii]*w[...,None]).sum(1))],B,[webp(Image.open('x_wolf_diffuse.png'),512),webp(Image.open('x_wolf_normal.png'),512,80)],.80,g)

def bison():
    n='bison'; v,nn,t,uv=load(n,0); g=-v[:,1].min(); B=[]
    def b(n,p,j,seg,R): B.append(dict(n=n,p=p,j=j,seg=seg,R=R))
    b('body',None,[0,.10,-.20],[([0,.10,-.35],[0,.12,.0])],.28); b('hip','body',[0,.14,-.40],[([0,.10,-.42],[0,.10,-.72])],.24); b('chest','body',[0,.18,.05],[([0,.20,.05],[0,.25,.30])],.32)
    b('neck1','chest',[0,.24,.42],[([0,.24,.42],[0,.27,.55])],.26); b('neck2','neck1',[0,.27,.55],[([0,.27,.55],[0,.27,.66])],.23); b('head','neck2',[0,.27,.66],[([0,.27,.68],[0,.02,.88])],.2)
    T=[[0,.28,-.80],[0,.08,-.88],[0,-.10,-.92],[0,-.26,-.94]]; b('tail1','hip',T[0],[(T[0],T[1])],.05); b('tail2','tail1',T[1],[(T[1],T[2])],.05); b('tail3','tail2',T[2],[(T[2],T[3])],.05)
    for s,sg in(('L',1),('R',-1)):
        q=lambda y,z,X=.145:[X*sg,y,z]
        for nm,p,a,c,R in(('FU','chest',q(.05,.24),q(-.17,.11),.11),('FL','FU',q(-.17,.11),q(-.42,.13),.09),('FC','FL',q(-.42,.13),q(-.61,.16),.06),('FH','FC',q(-.61,.16),q(-.72,.24),.07),
                          ('HU','hip',q(.12,-.52),q(-.13,-.50),.13),('HL','HU',q(-.13,-.50),q(-.38,-.73),.09),('HC','HL',q(-.38,-.73),q(-.61,-.67),.06),('HH','HC',q(-.61,-.67),q(-.72,-.60),.07)):
            b(nm+s,p if p in('chest','hip') else p+s,a,[(a,c)],R)
    def gate(v,D,I):
        for k,i in I.items():
            if k[-1] in 'LR' and k[0] in 'FH': D[v[:,0]*(1 if k[-1]=='L' else -1)<.015,i]=9
    W=weights(v,t,B,14,gate); tr=cKDTree(v); L=[(v,nn,t,uv,W)]
    for k in(1,2):
        a,bn,c,d=load(n,k); dd,ii=tr.query(a,k=3); w=1/(dd+1e-4); w/=w.sum(1,keepdims=True); L.append((a,bn,c,d,(W[ii]*w[...,None]).sum(1)))
    write('bison',L,B,[webp(Image.open('x_bison_diffuse.png'),1024),webp(Image.open('x_bison_normal.png'),512,80)],1.16,g)

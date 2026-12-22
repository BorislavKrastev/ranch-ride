from rig import *
def hairmask(p):
    x,y,z=p[...,0],p[...,1],p[...,2]
    lim=np.where(z>.068,.874,np.where(z>.060,.806+(z-.060)/.008*.068,np.where(z>-.016,.808,.738)))
    return np.clip((y-lim)/.010+.5,0,1)*(y>.70)
def shave(v,n):
    c=np.array([0,.815,-.008]); R=np.array([.083,.101,.106]); m=hairmask(v); d=v-c; r=(np.sum(np.abs(d/R)**2.25,1))**(1/2.25); k=np.where(r>1,1/np.maximum(r,1e-6),1)
    out=v.copy(); new=c+d*k[:,None]; out=v*(1-m[:,None])+new*m[:,None]
    ng=np.sign(d)*np.abs(d/R)**1.25/R; ng/=np.maximum(np.linalg.norm(ng,axis=1,keepdims=True),1e-9); nn=n*(1-m[:,None])+ng*m[:,None]
    return out,nn,m
def raster(uv,attr,S):
    P=np.zeros((S,S,3),np.float32);M=np.zeros((S,S),bool)
    px=uv.copy(); px[...,0]*=S; px[...,1]=(1-px[...,1])*S
    for q,a in zip(px,attr):
        x0,y0=np.floor(q.min(0)).astype(int)-2; x1,y1=np.ceil(q.max(0)).astype(int)+2; x0=max(x0,0);y0=max(y0,0);x1=min(x1,S);y1=min(y1,S)
        if x1<=x0 or y1<=y0: continue
        X,Y=np.meshgrid(np.arange(x0,x1)+.5,np.arange(y0,y1)+.5); (ax,ay),(bx,by),(cx,cy)=q; D=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
        if abs(D)<1e-9: continue
        l0=((by-cy)*(X-cx)+(cx-bx)*(Y-cy))/D; l1=((cy-ay)*(X-cx)+(ax-cx)*(Y-cy))/D; l2=1-l0-l1; e=-.25
        ins=(l0>e)&(l1>e)&(l2>e); strict=(l0>=-.001)&(l1>=-.001)&(l2>=-.001); sub=M[y0:y1,x0:x1]; use=ins&(~sub|strict)
        P[y0:y1,x0:x1][use]=(l0[...,None]*a[0]+l1[...,None]*a[1]+l2[...,None]*a[2])[use]; sub|=ins
    return P,M
def human(n,J,scale,bald=False,ts=1024):
    v,nn,t,uv=load(n,0); g=-v[:,1].min(); B=[]
    dif=Image.open(f'x_{n}_diffuse.png').convert('RGB'); nor=Image.open(f'x_{n}_normal.png').convert('RGB'); 
    sv=lambda a,b:(a,b)
    if bald:
        S=dif.size[0]; mv=hairmask(v); tm=(mv[t].max(1)>0)|(v[t][:,:,1].mean(1)>.70); P,M=raster(uv[tm],v[t[tm]],S)
        D=np.asarray(dif).astype(np.float32); sk=M&(P[...,1]>.848)&(P[...,1]<.868)&(P[...,2]>.085)&(abs(P[...,0])<.035); skin=np.median(D[sk],0); print('skin',skin,sk.sum())
        m=hairmask(P)*M; rng=np.random.default_rng(3); nz=rng.normal(0,1,(S,S)); 
        soft=np.asarray(Image.fromarray(((nz-nz.min())/(nz.max()-nz.min())*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(5))).astype(float); soft=(soft-soft.mean())/soft.std()
        side=np.clip((.885-P[...,1])/.06,0,1)          # faint stubble shadow on sides/back
        col=skin*(1+.022*soft+.012*nz)[...,None]; col=col*(1-.16*side[...,None])+np.array([92,84,80])*.16*side[...,None]
        D=D*(1-m[...,None])+col*m[...,None]; dif=Image.fromarray(np.clip(D,0,255).astype(np.uint8))
        N=np.asarray(nor).astype(np.float32); N=N*(1-m[...,None])+np.array([128,128,255])*m[...,None]; nor=Image.fromarray(N.astype(np.uint8))
        sv=lambda a,b:shave(a,b)[:2]
    def b(n,p,j,seg,R): B.append(dict(n=n,p=p,j=j,seg=seg,R=R))
    tr_=J['tR']
    b('hips',None,[0,.02,-.02],[([-.05,.0,-.02],[.05,.0,-.02])],tr_); b('spine','hips',[0,.14,-.02],[([0,.15,-.02],[0,.30,-.02])],tr_*1.05); b('chest','spine',[0,.32,-.03],[([-.06,.44,-.03],[.06,.44,-.03]),([0,.34,-.02],[0,.5,-.03])],tr_*1.1)
    b('neck','chest',J['neck'],[(J['neck'],J['head'])],.08); b('head','neck',J['head'],[(J['head'],[0,.86,0])],.12)
    for s,sg in(('L',1),('R',-1)):
        q=lambda k:[J[k][0]*sg,J[k][1],J[k][2]]
        b('sh'+s,'chest',[.06*sg,.55,-.03],[([.08*sg,.56,-.04],q('ua'))],.07)
        b('ua'+s,'sh'+s,q('ua'),[(q('ua'),q('fa'))],J['aR']); b('fa'+s,'ua'+s,q('fa'),[(q('fa'),q('ha'))],J['aR']); b('ha'+s,'fa'+s,q('ha'),[(q('ha'),q('ft'))],J['aR'])
        b('th'+s,'hips',q('th'),[(q('th'),q('sn'))],.085); b('sn'+s,'th'+s,q('sn'),[(q('sn'),q('fo'))],.07); b('fo'+s,'sn'+s,q('fo'),[(q('fo'),q('to'))],.08)
    def gate(v,D,I):
        for k,i in I.items():
            if k[-1] in 'LR': D[(v[:,0]*(1 if k[-1]=='L' else -1)<.012),i]=9
        inner=abs(v[:,0])<J['armin'](v[:,1])
        for k in('uaL','uaR','faL','faR','haL','haR'): D[inner,I[k]]=9
        out=(~inner)&(v[:,1]<.40)&(v[:,1]>-.2)
        for k,i in I.items():
            if k[:2] not in('ua','fa','ha'): D[out,i]=9
        top=v[:,1]>J['headY']
        for k,i in I.items():
            if k!='head': D[top,i]=9
    W=weights(v,t,B,14,gate); tr=cKDTree(v); a,c=sv(v,nn); lods=[(a,c,t,uv,W)]
    for k in(1,):
        a,bn,c,d=load(n,k); dd,ii=tr.query(a,k=3); w=1/(dd+1e-4); w/=w.sum(1,keepdims=True); a2,b2=sv(a,bn); lods.append((a2,b2,c,d,(W[ii]*w[...,None]).sum(1)))
    write(n,lods,B,[webp(dif,ts),webp(nor,ts//2,80)],scale,g)
man=dict(tR=.17,aR=.055,neck=[0,.62,-.03],head=[0,.72,-.02],headY=.775,ua=[.20,.55,-.06],fa=[.275,.27,-.08],ha=[.325,.05,-.02],ft=[.305,-.13,0],th=[.105,.0,-.03],sn=[.135,-.40,-.03],fo=[.165,-.80,-.07],to=[.19,-.90,.10],armin=lambda y:np.interp(y,[-.2,0,.15,.27,.40,.50,.6],[.245,.245,.225,.198,.20,.19,.16]))
girl=dict(tR=.15,aR=.05,neck=[0,.57,-.02],head=[0,.655,0],headY=.70,ua=[.155,.52,-.04],fa=[.24,.27,-.05],ha=[.30,.05,0],ft=[.32,-.12,.03],th=[.095,.0,-.01],sn=[.125,-.40,-.01],fo=[.148,-.80,-.05],to=[.17,-.90,.08],armin=lambda y:np.interp(y,[-.2,0,.05,.15,.27,.40,.50,.6],[.265,.25,.23,.188,.178,.165,.15,.13]))
if __name__=='__main__':
    human('man',man,.955,True); human('girl',girl,.90)
    v,n,t,uv=load('hat',0); print('hat',v.min(0),v.max(0)); write('hat',[(v,n,t,uv,None)],None,[webp(Image.open('x_hat_diffuse.png'),512),webp(Image.open('x_hat_normal.png'),256)],1,0)

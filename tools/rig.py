import numpy as np,json,struct,io,sys
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix,diags
from PIL import Image,ImageFilter
OUT='/root/ranch-game/game/public/models/'
def segd(p,a,b):
    a=np.array(a,float);b=np.array(b,float);d=b-a;t=np.clip(((p-a)@d)/max(d@d,1e-9),0,1); return np.linalg.norm(p-(a+t[:,None]*d),axis=1)
def weights(v,t,bones,it,gate=None):
    D=np.stack([np.min([segd(v,*s) for s in b['seg']],0)/b['R'] for b in bones],1)
    if gate: gate(v,D,{b['n']:i for i,b in enumerate(bones)})
    W=np.zeros_like(D); W[np.arange(len(v)),D.argmin(1)]=1
    i=np.concatenate([t[:,0],t[:,1],t[:,2]]);j=np.concatenate([t[:,1],t[:,2],t[:,0]])
    A=coo_matrix((np.ones(len(i)*2),(np.r_[i,j],np.r_[j,i])),shape=(len(v),)*2).tocsr(); A.data[:]=1
    P=diags(1/np.maximum(np.asarray(A.sum(1)).ravel(),1))@A
    for _ in range(it): W=.5*W+.5*(P@W)
    return W
def top4(W):
    J=np.argsort(-W,1)[:,:4]; w=np.take_along_axis(W,J,1); w/=w.sum(1,keepdims=True)
    q=np.round(w*255).astype(int); q[:,0]+=255-q.sum(1); return J.astype(np.uint8),q.astype(np.uint8)
def webp(im,size,q=84):
    b=io.BytesIO(); im.convert('RGB').resize((size,size),Image.LANCZOS).save(b,'WEBP',quality=q,method=6); return b.getvalue()
def write(name,lods,bones,imgs,scale=1,yoff=0):
    """lods: list of (v,n,tri,uv[tri,3,2],W or None). bones: n,p(parent),j(joint pos)"""
    blob=bytearray(); bv=[];ac=[];meshes=[]
    def add(arr,ct,ty,target=None,mm=False,norm=False):
        while len(blob)%4: blob.append(0)
        o=len(blob); blob.extend(arr.tobytes()); d=dict(buffer=0,byteOffset=o,byteLength=arr.nbytes)
        if target: d['target']=target
        bv.append(d); a=dict(bufferView=len(bv)-1,componentType=ct,count=len(arr) if ty!='IDX' else arr.size,type='SCALAR' if ty=='IDX' else ty)
        if norm:a['normalized']=True
        if mm:a['min']=arr.min(0).tolist();a['max']=arr.max(0).tolist()
        ac.append(a); return len(ac)-1
    T=lambda p:(np.asarray(p,float)+[0,yoff,0])*scale
    for v,n,t,uv,W in lods:
        key=np.concatenate([t.reshape(-1,1),np.round(uv.reshape(-1,2)*16384).astype(int)],1)
        u,ix,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); vi=u[:,0]; uvv=uv.reshape(-1,2)[ix].copy(); uvv[:,1]=1-uvv[:,1]
        nn=n[vi]/np.maximum(np.linalg.norm(n[vi],axis=1,keepdims=True),1e-9)
        at=dict(POSITION=add(T(v[vi]).astype('<f4'),5126,'VEC3',34962,True),NORMAL=add(nn.astype('<f4'),5126,'VEC3',34962),TEXCOORD_0=add(uvv.astype('<f4'),5126,'VEC2',34962))
        if W is not None:
            J,q=top4(W[vi]); at['JOINTS_0']=add(J,5121,'VEC4',34962); at['WEIGHTS_0']=add(q,5121,'VEC4',34962,norm=True)
        idx=inv.reshape(-1); idx=idx.astype('<u2') if len(u)<65535 else idx.astype('<u4')
        meshes.append(dict(primitives=[dict(attributes=at,indices=add(idx,5123 if idx.dtype=='<u2' else 5125,'IDX',34963),material=0)]))
    images=[];tex=[]
    for im in imgs:
        while len(blob)%4: blob.append(0)
        bv.append(dict(buffer=0,byteOffset=len(blob),byteLength=len(im))); blob.extend(im); images.append(dict(bufferView=len(bv)-1,mimeType='image/webp')); tex.append(dict(sampler=0,extensions=dict(EXT_texture_webp=dict(source=len(images)-1))))
    mat=dict(pbrMetallicRoughness=dict(baseColorTexture=dict(index=0),metallicFactor=0,roughnessFactor=.85),normalTexture=dict(index=1))
    nodes=[];g=dict(asset=dict(version='2.0'),scene=0,materials=[mat],textures=tex,images=images,samplers=[dict(magFilter=9729,minFilter=9987)],extensionsUsed=['EXT_texture_webp'],extensionsRequired=['EXT_texture_webp'],meshes=meshes)
    roots=[]
    if bones:
        id={b['n']:i for i,b in enumerate(bones)}
        for b in bones:
            p=T(b['j'])-(T(bones[id[b['p']]]['j']) if b['p'] else 0); nodes.append(dict(name=b['n'],translation=[round(float(x),5) for x in p]))
        for i,b in enumerate(bones):
            if b['p']: nodes[id[b['p']]].setdefault('children',[]).append(i)
            else: roots.append(i)
        ibm=np.stack([np.r_[1,0,0,0,0,1,0,0,0,0,1,0,-T(b['j']),1] for b in bones]).astype('<f4')
        g['skins']=[dict(joints=list(range(len(bones))),inverseBindMatrices=add(ibm,5126,'MAT4'),skeleton=roots[0])]
    for i in range(len(meshes)):
        d=dict(name=f'LOD{i}',mesh=i)
        if bones:d['skin']=0
        nodes.append(d); roots.append(len(nodes)-1)
    while len(blob)%4: blob.append(0)
    g.update(nodes=nodes,scenes=[dict(nodes=roots)],accessors=ac,bufferViews=bv,buffers=[dict(byteLength=len(blob))])
    js=json.dumps(g,separators=(',',':')).encode(); js+=b' '*(-len(js)%4)
    open(OUT+name+'.glb','wb').write(struct.pack('<III',0x46546C67,2,28+len(js)+len(blob))+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(blob),0x004E4942)+bytes(blob)); print(name,round((28+len(js)+len(blob))/1024),'KB')
def load(n,k): d=np.load(f'x_{n}_{k}.npz'); return d['v'],d['n'],d['t'],d['uv']
def cen(v,y,front,sg):
    m=(abs(v[:,1]-y)<.025)&(v[:,0]*sg>.05)&((v[:,2]>0)&(v[:,2]<.35) if front else (v[:,2]<-.55)); s=v[m]; return [float((s[:,0].min()+s[:,0].max())/2),y,float((s[:,2].min()+s[:,2].max())/2)]
def quad(n,P,size,scale,tsize=1024):
    v,nn,t,uv=load(n,0); g=-v[:,1].min(); B=[]
    def b(n,p,j,seg,R): B.append(dict(n=n,p=p,j=j,seg=seg,R=R))
    H,N2,N1=P['poll'],P['neck2'],P['neck1']; Rn=P['Rn']
    b('body',None,[0,.15,-.25],[([0,.12,-.38],[0,.12,.0])],P['Rb'])
    b('hip','body',[0,.18,-.42],[([0,.14,-.42],[0,.12,-.72])],P['Rb']*.95)
    b('chest','body',[0,.15,.02],[([0,.14,.02],[0,.1,.28])],P['Rb'])
    b('neck1','chest',N1,[(N1,N2)],Rn); b('neck2','neck1',N2,[(N2,H)],Rn*.85); b('head','neck2',H,[(H,P['nose'])],P['Rh'])
    T=P['tail']; b('tail1','hip',T[0],[(T[0],T[1])],.055); b('tail2','tail1',T[1],[(T[1],T[2])],.06); b('tail3','tail2',T[2],[(T[2],T[3])],.07)
    for s,sg in(('L',1),('R',-1)):
        k=cen(v,P['knee'],True,sg); f=cen(v,-.70,True,sg); to=cen(v,-.80,True,sg)
        sh=[k[0]*.95,.10,P['sh']]; el=[k[0],P['elbow'],k[2]+.01]
        b('FU'+s,'chest',sh,[(sh,el)],.11); b('FL'+s,'FU'+s,el,[(el,k)],.085); b('FC'+s,'FL'+s,k,[(k,f)],.06); b('FH'+s,'FC'+s,f,[(f,[to[0],-.84,to[2]+.02])],.07)
        k=cen(v,-.40,False,sg); f=cen(v,-.70,False,sg); to=cen(v,-.80,False,sg)
        k=[k[0],P['hock'],P.get('hockz',k[2])]
        hp=[k[0]*.9,.16,-.56]; st=[k[0]*1.0,P['stifle'],P['stz']]
        b('HU'+s,'hip',hp,[(hp,st)],.14); b('HL'+s,'HU'+s,st,[(st,k)],.095); b('HC'+s,'HL'+s,k,[(k,f)],.06); b('HH'+s,'HC'+s,f,[(f,[to[0],-.84,to[2]+.02])],.07)
    def gate(v,D,I):
        for b_ in B:
            nme=b_['n']
            if nme[-1] in 'LR' and nme[0] in 'FH':
                sg=1 if nme[-1]=='L' else -1; D[(v[:,0]*sg<.02),I[nme]]=9
        # stirrups/straps and belly stay with the body
        m=(v[:,1]>-.24)&(v[:,2]<.08)&(v[:,2]>-.36)
        for nme in I:
            if nme[-1] in 'LR' and nme[0] in 'FH': D[m,I[nme]]=9
    W=weights(v,t,B,P.get('it',22),gate); tr=cKDTree(v); lods=[(v,nn,t,uv,W)]
    for k in(1,2):
        a,bn,c,d=load(n,k); dd,ii=tr.query(a,k=3); w=1/(dd+1e-4); w/=w.sum(1,keepdims=True); lods.append((a,bn,c,d,(W[ii]*w[...,None]).sum(1)))
    if P.get('skip0'): lods=lods[1:]
    im=[webp(Image.open(f'x_{n}_diffuse.png'),tsize),webp(Image.open(f'x_{n}_normal.png'),tsize//2,80)]
    write(n,lods,B,im,scale,g)
HORSE=dict(poll=[0,.72,.64],neck2=[0,.50,.46],neck1=[0,.24,.28],nose=[0,.47,.90],Rn=.15,Rb=.25,Rh=.13,sh=.25,elbow=-.13,knee=-.40,hock=-.39,stifle=-.07,stz=-.53,tail=[[0,.30,-.74],[0,.05,-.85],[0,-.25,-.87],[0,-.68,-.88]])
COW=dict(poll=[0,.62,.62],neck2=[0,.50,.50],neck1=[0,.32,.34],nose=[0,.44,.90],Rn=.24,Rb=.33,Rh=.17,sh=.24,elbow=-.18,knee=-.44,hock=-.42,stifle=-.10,stz=-.55,skip0=True,tail=[[0,.36,-.83],[0,.15,-.91],[0,-.1,-.92],[0,-.38,-.92]])
if __name__=='__main__':
    quad('horse',HORSE,0,1.2); quad('buckskin',HORSE,0,1.2)
    for c in('cow_red','cow_black','cow_heref'): quad(c,COW,0,.98,1024)

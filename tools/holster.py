# paints the dark holster on the cowgirl's hip as denim, directly in girl.glb
import json,struct,io,numpy as np
from PIL import Image,ImageDraw,ImageFilter
src='/root/ranch-game/src_assets/girl_before_holster.glb'; dst='/root/ranch-game/game/public/models/girl.glb'
d=open(src,'rb').read(); n=struct.unpack('<I',d[12:16])[0]; g=json.loads(d[20:20+n]); b=d[28+n:]
T={5126:('<f4',4),5123:('<u2',2),5125:('<u4',4),5121:('u1',1)}; C={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}
def acc(i):
    a=g['accessors'][i]; v=g['bufferViews'][a['bufferView']]; t,s=T[a['componentType']]; c=C[a['type']]; o=v.get('byteOffset',0)+a.get('byteOffset',0); st=v.get('byteStride',s*c)
    r=np.stack([np.frombuffer(b,t,c,o+k*st) for k in range(a['count'])]) if st!=s*c else np.frombuffer(b,t,a['count']*c,o).reshape(-1,c)
    return r.astype(float)/(65535 if a.get('normalized') and s==2 else 255 if a.get('normalized') else 1)
pr=g['meshes'][0]['primitives'][0]; P=acc(pr['attributes']['POSITION']); U=acc(pr['attributes']['TEXCOORD_0']); I=acc(pr['indices']).astype(int).reshape(-1,3)
mat=g['materials'][pr['material']]; ii=g['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]; ii=ii.get('source',ii.get('extensions',{}).get('EXT_texture_webp',{}).get('source')); im=g['images'][ii]; bv=g['bufferViews'][im['bufferView']]
o=bv.get('byteOffset',0); A=Image.open(io.BytesIO(b[o:o+bv['byteLength']])).convert('RGB'); S=A.size[0]; print(A.size,im['mimeType'],P.min(0),P.max(0))
def mask(sel):
    m=Image.new('L',A.size,0); q=ImageDraw.Draw(m)
    for t in I[sel]: q.polygon([tuple(p) for p in (U[t]%1.0001)*S],fill=255,outline=255)
    return np.asarray(m)>0
c=P[I].mean(1); hip=mask((c[:,1]>.56)&(c[:,1]<.85)&(abs(c[:,0])<.24)); a=np.asarray(A).astype(float); L=a.mean(2)
blue=a[...,2]>a[...,0]*1.12; den=hip&blue&(L>40); ref=np.median(a[den],0); bad=hip&(L<48)&~(blue&(L>34)); print('denim',ref,'holster px',bad.sum(),'of',hip.sum())
w=np.asarray(Image.fromarray((bad*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(2))).astype(float)[...,None]/255*hip[...,None]
rng=np.random.default_rng(1); a=a*(1-w)+w*(ref*(.92+.10*rng.standard_normal(L.shape)[...,None])+(L-30)[...,None]*.25*(L<48)[...,None])
f=io.BytesIO(); Image.fromarray(np.clip(a,0,255).astype(np.uint8)).save(f,'WEBP' if 'webp' in im['mimeType'] else 'JPEG' if 'jpeg' in im['mimeType'] else 'PNG',quality=90); new=f.getvalue(); new+=b'\0'*(-len(new)%4)
e=o+bv['byteLength']; e+=-e%4; delta=len(new)-(e-o); nb=b[:o]+new+b[e:]
for v in g['bufferViews']:
    if v.get('byteOffset',0)>o: v['byteOffset']+=delta
bv['byteLength']=len(f.getvalue()); g['buffers'][0]['byteLength']=len(nb); j=json.dumps(g,separators=(',',':')).encode(); j+=b' '*(-len(j)%4)
open(dst,'wb').write(b'glTF'+struct.pack('<II',2,28+len(j)+len(nb))+struct.pack('<I',len(j))+b'JSON'+j+struct.pack('<I',len(nb))+b'BIN\0'+nb); print('ok',len(d),28+len(j)+len(nb))
# --- flatten the holster geometry onto the hip, in every level of detail
d=bytearray(open(dst,'rb').read()); n=struct.unpack('<I',d[12:16])[0]; g=json.loads(d[20:20+n]); base=28+n; b=bytes(d[base:])
names=[g['nodes'][j]['name'] for j in g['skins'][0]['joints']]
for mi,m in enumerate(g['meshes']):
    for pr in m['primitives']:
        at=pr['attributes']; P=acc(at['POSITION']); N=acc(at['NORMAL']); J=acc(at['JOINTS_0']); W=acc(at['WEIGHTS_0'])
        bone=np.array([names[int(J[i,k])] for i,k in enumerate(W.argmax(1))]); leg=np.array([x.startswith(('hips','th')) for x in bone])
        x,y,z=P.T; X=abs(x)
        if mi==0:
            for q in np.arange(.50,.94,.04):
                s=leg&(abs(y-q)<.02); print(round(q,2),s.sum(),'maxx',X[s].max().round(3) if s.any() else '','z-range',(z[s].min().round(3),z[s].max().round(3)) if s.any() else '')
        def edge(q0,q1):
            s=leg&(y>q0)&(y<q1); return X[s].max()
        lo,hi=edge(.52,.56),edge(.885,.92); lim=np.interp(y,[.54,.70,.82,.90],[lo,max(lo,hi)*1.02,max(lo,hi)*1.03,hi]); zc=np.median(z[leg&(y>.55)&(y<.9)]); r=np.sqrt(np.clip(1-((z-zc)/.16)**2,.15,1)); lim=lim*r
        s=leg&(y>.55)&(y<.89)&(X>lim); print('mesh',mi,'lo',lo.round(3),'hi',hi.round(3),'moved',s.sum(),'max cm',((X-lim)[s].max()*100).round(1) if s.any() else 0)
        Q=P.copy(); Q[s,0]=np.sign(x[s])*(lim[s]+.04*(X[s]-lim[s])); M=N.copy(); f=np.stack([np.sign(x),0*x,(z-zc)/.16*.9],1); f/=np.linalg.norm(f,axis=1)[:,None]; M[s]=f[s]
        for i,V in((at['POSITION'],Q),(at['NORMAL'],M)):
            a=g['accessors'][i]; v=g['bufferViews'][a['bufferView']]; assert a['componentType']==5126; o=v.get('byteOffset',0)+a.get('byteOffset',0); st=v.get('byteStride',12); V=V.astype('<f4')
            for k in np.nonzero(s)[0]: d[base+o+k*st:base+o+k*st+12]=V[k].tobytes()
open(dst,'wb').write(d)
# --- blend pelvis and thigh gradually so the jeans bend in a curve, then round the surface a little
d=bytearray(open(dst,'rb').read()); n=struct.unpack('<I',d[12:16])[0]; g=json.loads(d[20:20+n]); base=28+n; b=bytes(d[base:])
def put(i,V):
    a=g['accessors'][i]; v=g['bufferViews'][a['bufferView']]; t,s=T[a['componentType']]; c=C[a['type']]; o=v.get('byteOffset',0)+a.get('byteOffset',0); st=v.get('byteStride',s*c)
    if a.get('normalized'): V=np.rint(V*(65535 if s==2 else 255))
    V=V.astype(t)
    for k in range(a['count']): d[base+o+k*st:base+o+k*st+s*c]=V[k].tobytes()
for mi,m in enumerate(g['meshes']):
    pr=m['primitives'][0]; at=pr['attributes']; P=acc(at['POSITION']); J=acc(at['JOINTS_0']).astype(int); W=acc(at['WEIGHTS_0']); I=acc(pr['indices']).astype(int).reshape(-1,3); nv=len(P)
    D=np.zeros((nv,len(names))); np.add.at(D,(np.repeat(np.arange(nv),4),J.ravel()),W.ravel()); D/=D.sum(1)[:,None]
    _,w=np.unique(np.round(P,4),axis=0,return_inverse=True); w=w.ravel(); K=w.max()+1; cnt=np.bincount(w)[:,None]
    def weld(X): r=np.zeros((K,X.shape[1])); np.add.at(r,w,X); return r/cnt
    E=np.unique(np.sort(np.concatenate([w[I[:,[0,1]]],w[I[:,[1,2]]],w[I[:,[2,0]]]]),1),axis=0); E=E[E[:,0]!=E[:,1]]; deg=np.bincount(E.ravel(),minlength=K)[:,None].clip(1)
    def nb(X): r=np.zeros_like(X); np.add.at(r,E[:,0],X[E[:,1]]); np.add.at(r,E[:,1],X[E[:,0]]); return r/deg
    p=weld(P); q=weld(D); legw=sum(q[:,k] for k,x in enumerate(names) if x.startswith(('hips','th','sn')))
    ss=lambda a,b,t: (lambda u:u*u*(3-2*u))(np.clip((t-a)/(b-a),0,1)); y=p[:,1]
    M=(ss(.46,.56,y)*(1-ss(.88,.96,y))*(legw>.6))[:,None]
    for _ in range(60 if mi==0 else 24): q=q*(1-M*.6)+nb(q)*M*.6
    side=(ss(.52,.60,y)*(1-ss(.84,.90,y))*ss(.09,.13,abs(p[:,0]))*(legw>.6))[:,None]; p0=p.copy()
    for _ in range(14 if mi==0 else 3): p=p*(1-side*.5)+nb(p)*side*.5
    P2=P+(p-p0)[w]; q=q[w]; top=np.argsort(-q,1)[:,:4]; W2=np.take_along_axis(q,top,1); W2/=W2.sum(1)[:,None]
    N=acc(at['NORMAL']); fn=np.cross(P2[I[:,1]]-P2[I[:,0]],P2[I[:,2]]-P2[I[:,0]]); vn=np.zeros((K,3)); [np.add.at(vn,w[I[:,k]],fn) for k in range(3)]; vn/=np.linalg.norm(vn,axis=1)[:,None]+1e-12
    s=side[w]; N2=N*(1-s)+vn[w]*s; N2/=np.linalg.norm(N2,axis=1)[:,None]+1e-12
    put(at['POSITION'],P2); put(at['NORMAL'],N2); put(at['JOINTS_0'],top); put(at['WEIGHTS_0'],W2); print('smoothed',mi,int((M>.01).sum()),'shift cm',(np.linalg.norm(p-p0,axis=1).max()*100).round(1))
open(dst,'wb').write(d)

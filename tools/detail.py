# Sharper textures: larger maps and a real normal map (from the paint's own fine detail plus hair/cloth grain).
import rig,io,numpy as np
from PIL import Image,ImageFilter
from scipy.ndimage import gaussian_filter as gf
last={}
def enc(im,S,q): b=io.BytesIO(); im.convert('RGB').resize((S,S),Image.LANCZOS).save(b,'WEBP',quality=q,method=6); return b.getvalue()
CFG=dict(k=1.0,fur=0.,S=None)
def webp(im,size,q=84):
    if q==84 and not last.get('await'):
        last['dif']=im.convert('RGB'); last['await']=1; S=CFG['S'] or size
        im2=last['dif'].resize((S,S),Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.6,70,2)); return enc(im2,S,86)
    last['await']=0; S=min(1024,CFG['S'] or size*2); n=np.asarray(im.convert('RGB').resize((S,S),Image.LANCZOS)).astype(float)/127.5-1
    L=np.asarray(last['dif'].resize((S,S),Image.LANCZOS)).astype(float)@[.3,.59,.11]; h=L-gf(L,7); h=np.clip(h,-22,22)
    r=np.random.default_rng(1); f=gf(r.normal(0,1,(S,S)),(3.2,.55)); h=h+CFG['fur']*f/f.std()
    gy,gx=np.gradient(h); a=.045*CFG['k']; x=n[...,0]*1.3-np.clip(gx*a,-.55,.55); y=n[...,1]*1.3+np.clip(gy*a,-.55,.55); z=np.sqrt(np.clip(1-x*x-y*y,.15,1)); l=np.sqrt(x*x+y*y+z*z)
    return enc(Image.fromarray(np.uint8(np.clip((np.stack([x,y,z],-1)/l[...,None]+1)*127.5,0,255))),S,82)
rig.webp=webp
import human as H; H.webp=webp
import people2_lib as P2
def go(k,fur,S,fn): CFG.update(k=k,fur=fur,S=S); last.clear(); fn()
if __name__=='__main__':
    # palomino coat for Zori's horse; coat mask = where the black repaint changed the picture
    src=Image.open('x_horse_diffuse.png').convert('RGB'); D=np.asarray(src).astype(float); S=2048
    B=np.asarray(Image.open('../game/public/tex/horse_black.webp.orig' if __import__('os').path.exists('../game/public/tex/horse_black.webp.orig') else '../game/public/tex/horse_black.webp').convert('RGB').resize((S,S),Image.BICUBIC)).astype(float)
    v,nn,t,uv=rig.load('horse',0); PP,M=H.raster(uv,v[t],S); y,z=PP[...,1],PP[...,2]; L=D@[.3,.59,.11]; sat=(D.max(2)-D.min(2))/np.maximum(D.max(2),1)
    ratio=B.sum(2)/np.maximum(D.sum(2),1); coat=M&(L>34)&(sat>.28)&(np.abs(ratio-.42)<.16)
    tackz=(z>-.52)&(z<.10)&(y>-.02)
    dark=M&(L<=62)&~((z>-.50)&(z<.13)&(y>-.45)); tail=dark&(z<-.70)&(y>-.62); mane=dark&(y>.28)&(z>.08)&(z<.80); leg=dark&(y<-.30)&~tail
    print('coat',coat.mean().round(3),'mane',mane.sum(),'tail',tail.sum(),'leg',leg.sum(),'medL',np.median(L[coat]))
    sm=lambda m:gf(m.astype(float),2.5)[...,None]
    med=np.median(L[coat]); g=np.clip(L/med,.30,1.7)[...,None]**.85
    body=np.array([196,138,74])*g; leg_=np.array([176,120,66])*np.clip(.55+L/60*.5,.5,1.1)[...,None]; hair=np.array([226,206,166])*np.clip(.50+(L/40)*.42,.45,1.12)[...,None]
    pal=D.copy()
    for m,c in((coat,body),): k=sm(m); pal=pal*(1-k)+c*k
    pal=np.clip(pal,0,255).astype(np.uint8); Image.fromarray(pal).save('x_horsep_diffuse.png')
    # sharp black coat for Bobby's horse from the full size paint
    blk=D*(1-sm(coat))+np.stack([D[...,0]*.40,D[...,1]*.44,D[...,2]*.52],-1)*sm(coat); g0=blk@[.3,.59,.11]; blk=np.where(coat[...,None],blk*.6+g0[...,None]*.4*np.array([.98,1,1.06]),blk)
    import shutil,os
    if not os.path.exists('horse_black_v1.webp'): shutil.copy('../game/public/tex/horse_black.webp','horse_black_v1.webp')
    open('x_horseb.webp','wb').write(enc(Image.fromarray(np.uint8(np.clip(blk,0,255))),2048,84))
    for i in range(3): shutil.copy(f'x_horse_{i}.npz',f'x_horsep_{i}.npz')
    shutil.copy('x_horse_normal.png','x_horsep_normal.png')
    go(1,2.2,2048,lambda:rig.quad('horsep',rig.HORSE,0,1.2)); os.replace(rig.OUT+'horsep.glb',rig.OUT+'horse.glb'); shutil.copy('x_horseb.webp','../game/public/tex/horse_black.webp')
    for c in('cow_red','cow_black','cow_heref'): go(1,3.0,1024,lambda:rig.quad(c,rig.COW,0,.98,1024))
    go(1.25,1.0,2048,lambda:H.human('man',H.man,.955,True)); go(1.25,1.0,2048,lambda:P2.zori()); os.replace(rig.OUT+'girl2.glb',rig.OUT+'girl.glb')
    hv=rig.load('hat',0); go(1,.6,1024,lambda:rig.write('hat',[(*hv,None)],None,[webp(Image.open('x_hat_diffuse.png'),1024),webp(Image.open('x_hat_normal.png'),512,80)],1,0))
    go(1,2.5,1024,P2.wolf); go(1.1,3.0,1024,P2.bison)
    ev=[(*rig.load('eagle',i),None) for i in range(1)]; print('eagle',ev[0][0].min(0).round(2),ev[0][0].max(0).round(2)); go(1,.5,512,lambda:rig.write('eagle',ev,None,[webp(Image.open('x_eagle_diffuse.png'),512),webp(Image.open('x_eagle_normal.png'),256,80)],1,0))

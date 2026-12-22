from rig import *
import os
for n,k,s in(('pine',2,1024),('barn',1,1024),('mill',1,512),('cabin',1,1024)):
    L=[]
    for i in range(k):
        v,nn,t,uv=load(n,i); L.append((v,nn,t,uv,None))
    g=-L[0][0][:,1].min(); print(n,L[0][0].min(0).round(2),L[0][0].max(0).round(2))
    nm=f'x_{n}_normal.png'; im=[webp(Image.open(f'x_{n}_diffuse.png'),s),webp(Image.open(nm),s//2,80) if os.path.exists(nm) else webp(Image.new('RGB',(8,8),(128,128,255)),8)]
    write(n,L,None,im,1,g)

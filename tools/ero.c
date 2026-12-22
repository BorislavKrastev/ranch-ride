// droplet erosion on a square float32 heightmap
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
int N;float*h;static unsigned long long s=88172645463325252ull;static float R(){s^=s<<13;s^=s>>7;s^=s<<17;return (s>>40)/16777216.f;}
int main(int c,char**v){N=atoi(v[1]);long D=atol(v[2]);h=malloc(4L*N*N);FILE*f=fopen(v[3],"rb");if(fread(h,4,(long)N*N,f)==0)return 1;fclose(f);
 for(long d=0;d<D;d++){float x=R()*(N-3)+1,y=R()*(N-3)+1,dx=0,dy=0,sp=1,w=1,sed=0;
  for(int i=0;i<90;i++){int X=x,Y=y;float u=x-X,t=y-Y;float*p=h+Y*N+X;float a=p[0],b=p[1],e=p[N],g=p[N+1];
   float gx=(b-a)*(1-t)+(g-e)*t,gy=(e-a)*(1-u)+(g-b)*u,H=a*(1-u)*(1-t)+b*u*(1-t)+e*(1-u)*t+g*u*t;
   dx=dx*.08f-gx*.92f;dy=dy*.08f-gy*.92f;float l=sqrtf(dx*dx+dy*dy);if(l<1e-6)break;dx/=l;dy/=l;x+=dx;y+=dy;if(x<1||y<1||x>=N-2||y>=N-2)break;
   int A=x,B=y;float U=x-A,T=y-B;float*q=h+B*N+A;float H2=q[0]*(1-U)*(1-T)+q[1]*U*(1-T)+q[N]*(1-U)*T+q[N+1]*U*T,dh=H2-H;
   float cap=fmaxf(-dh,.01f)*sp*w*7;
   if(sed>cap||dh>0){float k=dh>0?fminf(dh,sed):(sed-cap)*.3f;sed-=k;p[0]+=k*(1-u)*(1-t);p[1]+=k*u*(1-t);p[N]+=k*(1-u)*t;p[N+1]+=k*u*t;}
   else{float k=fminf((cap-sed)*.3f,-dh);sed+=k;if(X>1&&Y>1&&X<N-3&&Y<N-3)for(int j=-1;j<3;j++)for(int m=-1;m<3;m++){float r=fmaxf(0,2-hypotf(m-u,j-t));p[j*N+m]-=k*r/8.4f;}}
   sp=sqrtf(fmaxf(0,sp*sp-dh*4));if(sp>6)sp=6;w*=.985f;}}
 f=fopen(v[4],"wb");fwrite(h,4,(long)N*N,f);fclose(f);}

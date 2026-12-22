import * as THREE from 'three';
import { SimplexNoise } from 'three/examples/jsm/math/SimplexNoise.js';
import { buildLodge } from './lodge.js';
import { buildPark, basin, cone, BASIN, POOL, VENT } from './park.js';
import { clamp, lerp, sstep } from './rigs.js';
let seed = 7; export const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const N = new SimplexNoise({ random: rnd });
const fbm = (x, z, o = 4) => { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * N.noise(x, z); x = x * 2.03 + 11; z = z * 2.03 - 7; a *= .5; } return s; };
const ridge = (x, z, o = 5) => { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * (1 - Math.abs(N.noise(x, z))); x = x * 2.1 + 3; z = z * 2.1 + 9; a *= .48; } return s; };
export const RIVER = x => 205 + 22 * Math.sin(x / 62) + 6 * Math.sin(x / 23);
export const WATER = -.35, PEN = { x: 0, z: 0, r: 24, gate: 8.5 };
export const BOUND = { x: 135, z0: -75, z1: 560 };
const X0 = -480, Z0 = -380, CELL = 4, NX = 241, NZ = 321;
function raw(x, z) {
  const dr = Math.abs(z - RIVER(x)), pen = sstep(35, 75, Math.hypot(x, z)), calm = sstep(14, 60, dr) * pen;
  let h = 1 + calm * (fbm(x / 95, z / 95, 3) * 5 + fbm(x / 22, z / 22, 2) * .5);
  const side = Math.max(Math.abs(x + 18 * Math.sin(z / 120)) - 118, 0), end = Math.max(-215 - z, z - 560, 0), s = Math.hypot(side, end);
  h += sstep(0, 260, s) * (40 + 120 * ridge(x / 260, z / 260)) * sstep(4, 60, dr + s * .4) + s * .10 * sstep(0, 40, s) * sstep(8, 40, dr);
  h -= (1 - sstep(5, 15, dr)) * 1.95; const lk = 1 - clamp((Math.hypot((x - 24) * .72, z + 132) - 25) / 72); h = lerp(h, 13, Math.min(1, lk * 1.02)); return lerp(h, BASIN.h + cone(x, z), basin(x, z));
}
const H = new Float32Array(NX * NZ);
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) H[j * NX + i] = raw(X0 + i * CELL, Z0 + j * CELL);
export function height(x, z) { // same triangles as the mesh, so hooves meet the ground
  const u = clamp((x - X0) / CELL, 0, NX - 1.001), w = clamp((z - Z0) / CELL, 0, NZ - 1.001), i = u | 0, j = w | 0, a = u - i, b = w - j, k = j * NX + i;
  return a + b <= 1 ? H[k] + a * (H[k + 1] - H[k]) + b * (H[k + NX] - H[k]) : H[k + NX + 1] + (1 - a) * (H[k + NX] - H[k + NX + 1]) + (1 - b) * (H[k + 1] - H[k + NX + 1]);
}
const trail = (x, z) => 1 - sstep(1.5, 7, Math.abs(x - 14 * Math.sin(z / 55) * sstep(20, 90, z)) + fbm(x / 9, z / 9, 2) * 3);
const dirt = (x, z) => clamp(Math.max(basin(x, z) * 1.2, z > 10 && z < 545 ? trail(x, z) * .8 : 0, 1 - sstep(20, 31, Math.hypot(x, z)), (1 - sstep(9, 17, Math.abs(z - RIVER(x)))) * .95));
export const SUN = new THREE.Vector3(-.80, .52, .32).normalize();
const FOG = new THREE.Color(.56, .60, .66);
export const obstacles = [], LODGE = { x: 24, z: -132, h: 13 }; // {x,z,r,low}

const SKY = `
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n2(p);p=p*2.07+vec2(3.1,1.7);a*=.5;}return s;}
vec3 sky(vec3 d,vec3 sun,float t,bool clouds){
  float y=max(d.y,0.),s=max(dot(d,sun),0.);
  vec3 c=mix(vec3(.92,.72,.52),vec3(.42,.60,.80),smoothstep(0.,.22,y)); c=mix(c,vec3(.13,.29,.58),smoothstep(.15,.85,y));
  c+=vec3(1.,.55,.22)*pow(s,6.)*.38*(1.-y)+vec3(1.,.75,.45)*pow(s,60.)*.6;
  if(clouds&&d.y>.015){vec2 p=d.xz/(d.y+.12)*1.15+t*.006;float f=fb(p),g=fb(p+sun.xz*.18);float m=smoothstep(.47,.74,f)*smoothstep(.015,.16,d.y);
    vec3 cc=mix(vec3(.60,.55,.60),vec3(1.25,1.02,.82),clamp(.55+(f-g)*3.2+s*.35,0.,1.));c=mix(c,cc,m*.92);}
  return c+vec3(1.,.86,.62)*smoothstep(.9994,.9998,s)*14.;}`;

export function buildWorld(scene, renderer, tex, props, Q, peaks) {
  const time = { value: 0 }, tick = [], flash = { value: 0 }, bolt = { value: .1 };
  // sky + image based light
  const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: SUN }, t: time, fl: flash, bx: bolt },
    vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
    fragmentShader: `varying vec3 d;uniform vec3 sun;uniform float t,fl,bx;${SKY}void main(){vec3 D=normalize(d),c=sky(D,sun,t,true);vec2 sd=normalize(vec2(.22,-.97));float w=smoothstep(.35,.88,dot(normalize(D.xz),sd));vec2 p=D.xz/(max(D.y,0.)+.22)*1.5+vec2(t*.006,0.);float f=fb(p*1.2+4.),f2=fb(p*2.9-t*.006+9.);float st=w*(1.-smoothstep(.42,.95,D.y+(f-.5)*.5));vec3 dk=mix(vec3(.022,.032,.052),vec3(.20,.21,.24),smoothstep(.32,.74,f*.65+f2*.35));float low=1.-smoothstep(.10,.26,D.y);dk=mix(dk,vec3(.30,.28,.27),low*.55);c=mix(c,dk,st*.97);
      c+=vec3(.55,.62,.90)*fl*w*(1.-smoothstep(.0,.6,D.y))*(.10+1.5*f*f);
      float az=atan(D.x,-D.z),y=D.y,x0=az-bx;float zz=(n2(vec2(y*16.,bx*50.))-.5)*.16+(n2(vec2(y*70.,bx*90.))-.5)*.035;float b1=abs(x0-zz),b2=abs(x0-zz-(.30-y)*.55*step(y,.30)-(n2(vec2(y*60.,7.))-.5)*.05);float on=fl*(1.-smoothstep(.36,.46,y))*smoothstep(.0,.03,y);c+=vec3(.80,.86,1.)*on*(5.*(1.-smoothstep(.0008,.0030,b1))+.0035/(b1+.006)+step(y,.30)*2.2*(1.-smoothstep(.0004,.0018,b2)));gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), skyMat); dome.frustumCulled = false; dome.renderOrder = -1;
  const es = new THREE.Scene(); es.add(dome); const ground = new THREE.Mesh(new THREE.CircleGeometry(9, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x5a5030 })); ground.position.y = -1; es.add(ground);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(es, .03, .1, 50).texture; scene.environmentIntensity = .62; scene.add(dome);
  scene.fog = new THREE.FogExp2(FOG, .00100);
  const sun = new THREE.DirectionalLight(0xffcf92, 4.8); sun.castShadow = true; sun.shadow.mapSize.setScalar(Q.shadow); const R = Q.mobile ? 32 : 48;
  Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 260 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .05; scene.add(sun, sun.target);

  // terrain
  for (const t of Object.values(tex)) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Q.mobile ? 2 : 8; }
  const pos = new Float32Array(NX * NZ * 3), mix = new Float32Array(NX * NZ * 3), idx = [];
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const k = j * NX + i, x = X0 + i * CELL, z = Z0 + j * CELL; pos.set([x, H[k], z], k * 3);
    const sl = Math.hypot(raw(x + 2, z) - raw(x - 2, z), raw(x, z + 2) - raw(x, z - 2)) / 4;
    mix.set([dirt(x, z), sstep(.55, 1.0, sl + fbm(x / 30, z / 30, 2) * .25), clamp(.5 + fbm(x / 48, z / 48, 3) * .9)], k * 3);
    if (i < NX - 1 && j < NZ - 1) idx.push(k, k + NX, k + 1, k + 1, k + NX, k + NX + 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('mixv', new THREE.BufferAttribute(mix, 3)); g.setIndex(idx); g.computeVertexNormals();
  const FX = 480, FZ = 640, fd = new Uint8Array(FX * FZ), floor = new THREE.DataTexture(fd, FX, FZ, THREE.RedFormat); floor.minFilter = floor.magFilter = THREE.LinearFilter; floor.unpackAlignment = 1;
  const shade = (x, z, s) => { const R = s * .62, cx = x - SUN.x * s * .45, cz = z - SUN.z * s * .45; for (const [px, pz, k] of [[x, z, 150], [cx, cz, 95]]) for (let j = Math.floor((pz - R - Z0) / 2); j <= (pz + R - Z0) / 2; j++) for (let i = Math.floor((px - R - X0) / 2); i <= (px + R - X0) / 2; i++) { if (i < 0 || j < 0 || i >= FX || j >= FZ) continue; const d = Math.hypot(X0 + i * 2 + 1 - px, Z0 + j * 2 + 1 - pz) / R; if (d < 1) fd[j * FX + i] = Math.min(255, fd[j * FX + i] + k * (1 - d * d)); } };
  const tm = new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: .8 });
  tm.onBeforeCompile = s => {
    Object.assign(s.uniforms, { tG: { value: tex.grass }, tD: { value: tex.dirt }, tR: { value: tex.rock }, t: time, tF: { value: floor } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 mixv;varying vec3 vM;varying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM=mixv;vP=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vM;varying vec3 vP;uniform sampler2D tG,tD,tR,tF;uniform float t;float hn(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hn(i),hn(i+vec2(1,0)),f.x),mix(hn(i+vec2(0,1)),hn(i+vec2(1,1)),f.x),f.y);}float cshade(vec2 p){vec2 q=p*.0075+vec2(t*.012,t*.005),i=floor(q),f=fract(q);f=f*f*(3.-2.*f);\n#define HH(a) fract(sin(dot(a,vec2(127.1,311.7)))*43758.5453)\nreturn mix(.60,1.,smoothstep(.28,.55,mix(mix(HH(i),HH(i+vec2(1,0)),f.x),mix(HH(i+vec2(0,1)),HH(i+vec2(1,1)),f.x),f.y)));}').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(1.,.28,wet);').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),R1=cross(sy,normal),R2=cross(normal,sx);float dt=dot(sx,R1);vec3 gd=sign(dt)*(dFdx(bh)*R1+dFdy(bh)*R2)*bk;normal=normalize(abs(dt)*normal-gd);}').replace('#include <map_fragment>', `float wet=0.,bh=0.,bk=0.;
      vec3 g1=texture2D(tG,vP.xz*.11).rgb,g2=texture2D(tG,vP.zx*.023+.3).rgb; float ds=distance(vP,cameraPosition);vec3 g3=texture2D(tG,vP.xz*.0061+.7).rgb;vec3 gr=mix(g1*(.55+g2*1.5),g2*(.45+g3*1.7),smoothstep(25.,110.,ds));
      gr=mix(gr,vec3(dot(gr,vec3(.33)))*vec3(1.,.98,.62),.55);gr*=mix(vec3(.92,1.16,.60),vec3(1.62,1.32,.72),vM.z);
      vec3 dr=texture2D(tD,vP.xz*.16).rgb*vec3(1.5,1.22,.95);
      vec3 bn=abs(normalize(cross(dFdx(vP),dFdy(vP))));bn/=bn.x+bn.y+bn.z;vec3 rk=(texture2D(tR,vP.zy*.05).rgb*bn.x+texture2D(tR,vP.xz*.05).rgb*bn.y+texture2D(tR,vP.xy*.05).rgb*bn.z)*vec3(1.05,.98,.92);
      float dm=smoothstep(.25,.75,vM.x+(g1.g-.3)*.5); vec3 c=mix(gr,dr,dm); c=mix(c,rk,vM.y);
      c=mix(c,vec3(.86,.89,.95),smoothstep(92.,120.,vP.y+g2.r*22.)*.9);
      float nr=1.-smoothstep(9.,34.,ds); float mic=texture2D(tD,vP.zx*.83).g/.30; c*=mix(1.,clamp(mic,.7,1.3),nr*.25);
      float peb=vn(vP.xz*5.5)*vn(vP.xz*2.3+7.); float pb=smoothstep(.50,.62,peb)*dm*nr; c=mix(c,vec3(.17,.13,.10)*(.7+.6*vn(vP.xz*9.)),pb*.45);
      float ff=texture2D(tF,(vP.xz-vec2(${X0.toFixed(1)},${Z0.toFixed(1)}))/vec2(960.,1280.)).r; c*=mix(vec3(1.),vec3(.42,.40,.36),ff);
      float bd=distance(vP.xz,vec2(${BASIN.x.toFixed(1)},${BASIN.z.toFixed(1)}))+ (vn(vP.xz*.22)-.5)*14.,bs=1.-smoothstep(34.,47.,bd); vec2 pq=vP.xz-vec2(${POOL.x.toFixed(1)},${POOL.z.toFixed(1)}); float pr=length(pq),pa=atan(pq.y,pq.x),mat_=smoothstep(.42,.75,vn(vec2(pa*7.,pr*.12))*.65+vn(vec2(pa*19.,pr*.25))*.35)*(1.-smoothstep(16.,36.,pr));
      vec3 sin_=mix(vec3(.60,.55,.47),vec3(.78,.75,.70),vn(vP.xz*.7)*.6+vn(vP.xz*3.)*.4)*(.72+.35*mic*.8); sin_=mix(sin_,mix(vec3(.55,.24,.06),vec3(.70,.45,.12),vn(vP.xz*.9)),mat_*.85); c=mix(c,sin_*.72,bs);
      wet=max((1.-smoothstep(-.30,.22,vP.y+(vn(vP.xz*.9)-.5)*.35))*(1.-bs)*(1.-smoothstep(13.,20.,abs(vP.z-(205.+22.*sin(vP.x/62.)+6.*sin(vP.x/23.))))),mat_*bs*.7); c*=mix(1.,.52,wet*(1.-bs));
      bh=dot(mix(mix(g1*1.2,texture2D(tD,vP.xz*.16).rgb*1.6,dm),rk*2.2,vM.y),vec3(.33)); bk=(1.-smoothstep(16.,75.,ds))*mix(.06,.45,vM.y);
      if(vP.y<-.2)c*=mix(1.,.55,smoothstep(-.2,-.6,vP.y));
      diffuseColor.rgb*=c*cshade(vP.xz);`);
  };
  const terrain = new THREE.Mesh(g, tm); terrain.receiveShadow = true; scene.add(terrain);

  // far mountains: eroded heightmap with baked light, only distance haze is added here
  { const G = 257, SP = 5600, st = SP / (G - 1), p = new Float32Array(G * G * 3), uv = new Float32Array(G * G * 2), ix = [], inside = (x, z) => Math.abs(x) < 440 && z > -340 && z < 860;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const k = j * G + i, x = i * st - SP / 2, z = j * st - SP / 2 + 220; p.set([x, peaks[k] / 65535 * 790 - (inside(x, z) ? 60 : 4), z], k * 3); uv.set([(i + .5) / G, 1 - (j + .5) / G], k * 2); if (i < G - 1 && j < G - 1 && !(inside(x, z) && inside(x + st, z + st))) ix.push(k, k + G, k + 1, k + 1, k + G, k + G + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix);
    const m = new THREE.MeshBasicMaterial({ map: tex.peaks, fog: false }); m.onBeforeCompile = s => { s.uniforms.tR = { value: tex.rock }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;uniform sampler2D tR;').replace('#include <map_fragment>', `#include <map_fragment>
      vec3 dt=texture2D(tR,vP.xz*.012+vP.y*.004).rgb*texture2D(tR,vP.zy*.021).rgb; float dl=dot(dt,vec3(5.2)); vec3 mc=diffuseColor.rgb*2.4*mix(1.,clamp(dl,.55,1.5),.55);
      float d=distance(vP,cameraPosition),hz=(1.-exp(-d*.00036))*mix(1.,.62,smoothstep(60.,430.,vP.y)); vec3 hc=mix(vec3(.50,.59,.72),vec3(.86,.72,.56),pow(max(dot(normalize(vP-cameraPosition),normalize(vec3(-.8,.1,.32))),0.),3.)*.7);
      diffuseColor.rgb=mix(mc,hc,hz);`); };
    tex.peaks.wrapS = tex.peaks.wrapT = THREE.ClampToEdgeWrapping; const o = new THREE.Mesh(g, m); o.frustumCulled = false; scene.add(o); }

  // height texture for the grass
  const hd = new Uint16Array(NX * NZ * 2); for (let k = 0; k < NX * NZ; k++) { const d = clamp(1 - mix[k * 3] * 1.7 - mix[k * 3 + 1] * 2); hd[k * 2] = THREE.DataUtils.toHalfFloat(H[k]); hd[k * 2 + 1] = THREE.DataUtils.toHalfFloat(d); }
  const ht = new THREE.DataTexture(hd, NX, NZ, THREE.RGFormat, THREE.HalfFloatType); ht.minFilter = ht.magFilter = THREE.LinearFilter; ht.needsUpdate = true;
  const PS = Q.mobile ? 56 : 96, bl = new THREE.InstancedBufferGeometry(), bp = [], bi = [];
  for (let b = 0; b < 9; b++) { const a = b * 1.7 + .4, rr = .06 + .045 * b, ox = Math.cos(b * 2.4) * rr, oz = Math.sin(b * 2.4) * rr, hh = .5 + .5 * ((b * 7) % 9) / 8, w = .0095 + .003 * (b % 3), k = b * 5; for (const [s, y] of [[-1, 0], [1, 0], [-.7, .55], [.7, .55], [0, 1]]) bp.push(ox + Math.cos(a) * w * s + Math.cos(a + 1.5) * y * y * (.10 + .05 * (b % 4)), y * hh, oz + Math.sin(a) * w * s + Math.sin(a + 1.5) * y * y * (.10 + .05 * (b % 4))); bi.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4); }
  bl.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bl.setIndex(bi); const off = new Float32Array(Q.grass * 4); for (let i = 0; i < Q.grass; i++) off.set([rnd() * PS, rnd() * PS, rnd() * 6.28, rnd()], i * 4);
  bl.setAttribute('off', new THREE.InstancedBufferAttribute(off, 4)); bl.instanceCount = Q.grass;
  const gu = { t: time, eye: { value: new THREE.Vector3() }, hero: { value: new THREE.Vector3() }, ht: { value: ht }, sun: { value: SUN }, fogC: { value: FOG } };
  const grass = new THREE.Mesh(bl, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: gu, vertexShader: `
    attribute vec4 off;uniform float t;uniform vec3 eye,hero,sun;uniform sampler2D ht;varying vec3 c;varying float fz;
float cshade(vec2 p){vec2 q=p*.0075+vec2(t*.012,t*.005),i=floor(q),f=fract(q);f=f*f*(3.-2.*f);
#define HH(a) fract(sin(dot(a,vec2(127.1,311.7)))*43758.5453)
return mix(.60,1.,smoothstep(.28,.55,mix(mix(HH(i),HH(i+vec2(1,0)),f.x),mix(HH(i+vec2(0,1)),HH(i+vec2(1,1)),f.x),f.y)));}
    void main(){ vec2 w=mod(off.xy-eye.xz,${PS.toFixed(1)})-${(PS / 2).toFixed(1)}+eye.xz; vec2 uv=(w-vec2(${X0.toFixed(1)},${Z0.toFixed(1)}))/${CELL.toFixed(1)}; vec4 s=texture2D(ht,(uv+.5)/vec2(${NX}.,${NZ}.));
      float d=distance(w,eye.xz),fade=1.-smoothstep(${(PS * .34).toFixed(1)},${(PS * .49).toFixed(1)},d); float sz=(.20+.34*off.w*(.6+.8*fract(sin(floor(w.x*.22)*7.3+floor(w.y*.22)*3.1)*43.7)))*fade*smoothstep(.15,.7,s.g+off.w*.2)*step(.2,s.g);
      float a=off.z,cs=cos(a),sn=sin(a); vec3 p=position; p.xz=mat2(cs,sn,-sn,cs)*p.xz*(.6+sz*1.5)*step(.02,sz); float y=p.y; p.y*=sz;
      float g=sin(w.x*.10+t*1.5)+sin(w.y*.13+t*1.1+w.x*.05); p.xz+=vec2(.10,.05)*(g+sin(t*4.+off.z*9.)*.35)*y*y*(.5+sz);
      vec2 hv=w-hero.xz; float hd=length(hv); p.xz+=hv/(hd+.01)*(1.-smoothstep(.3,1.7,hd))*y*.35; p.y*=1.-.55*(1.-smoothstep(.2,1.5,hd));
      vec3 W=vec3(w.x+p.x,s.r+p.y-.02,w.y+p.z); vec3 vd=normalize(W-cameraPosition); float back=pow(max(dot(vd,sun),0.),3.);
      float dry=clamp(.45+.4*sin(w.x*.045+1.)*sin(w.y*.038)+(off.w-.5)*.7,0.,1.); vec3 tip=mix(vec3(.20,.25,.065),vec3(.46,.34,.13),dry);
      c=mix(vec3(.095,.088,.034),tip,y*(.4+.6*y))*(1.05+back*1.5*y); c*=mix(vec3(1.),vec3(1.22,1.05,.72),step(.86,off.w)*y);
      c*=cshade(w); vec4 mv=viewMatrix*vec4(W,1.); fz=-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 c;varying float fz;uniform vec3 fogC;void main(){float f=1.-exp(-fz*fz*.00100*.00100);gl_FragColor=vec4(mix(c,fogC,f),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
  grass.frustumCulled = false; scene.add(grass);

  // river
  { const p = [], ix = []; let k = 0; for (let x = -300; x <= 300; x += 5, k += 2) { p.push(x, WATER, RIVER(x) - 17, x, WATER, RIVER(x) + 17); if (x < 300) ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); w.setIndex(ix);
    const m = new THREE.Mesh(w, new THREE.ShaderMaterial({ transparent: true, uniforms: { t: time, sun: { value: SUN }, fogC: { value: FOG }, ht: { value: ht } }, vertexShader: 'varying vec3 P;void main(){P=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 P;uniform float t;uniform vec3 sun,fogC;uniform sampler2D ht;${SKY}
      float w(vec2 p){return fb(p*vec2(.35,.9)+vec2(-t*.55,0.))+.5*fb(p*1.9+vec2(-t*1.1,t*.2));}
      void main(){float dep=${WATER.toFixed(2)}-texture2D(ht,((P.xz-vec2(${X0.toFixed(1)},${Z0.toFixed(1)}))/${CELL.toFixed(1)}+.5)/vec2(${NX}.,${NZ}.)).r; vec2 e=vec2(.12,0.);float a=w(P.xz);vec3 n=normalize(vec3((a-w(P.xz+e.xy))*1.5,1.,(a-w(P.xz+e.yx))*1.5));
      vec3 v=normalize(cameraPosition-P);float f=.04+.96*pow(1.-max(dot(n,v),0.),4.);vec3 r=reflect(-v,n);r.y=abs(r.y);vec3 c=mix(vec3(.07,.12,.10),sky(r,sun,t,false),f);
      c+=vec3(1.,.8,.5)*pow(max(dot(r,sun),0.),220.)*5.; float foam=(1.-smoothstep(.02,.30,dep))*smoothstep(.55,.95,a+.2);c=mix(c,vec3(.95,.92,.86),foam*.7);
      float d=distance(cameraPosition,P);gl_FragColor=vec4(mix(c,fogC,1.-exp(-d*d*.0000011)),smoothstep(0.,.18,dep)*mix(.72,.97,f));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` })); m.renderOrder = 2; scene.add(m); }

  // trees
  const meshOf = (gl, i = 0) => { const L = []; gl.scene.traverse(o => o.isMesh && L.push(o)); L.sort((a, b) => a.name < b.name ? -1 : 1); return L[Math.min(i, L.length - 1)]; };
  const bark = (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#7b6249'; g.fillRect(0, 0, 128, 256); for (let i = 0; i < 900; i++) { const v = rnd(); g.fillStyle = v > .5 ? `rgba(35,24,16,${.15 + v * .35})` : `rgba(190,160,125,${v * .5})`; g.fillRect(rnd() * 128, rnd() * 256, 1 + rnd() * 2, 14 + rnd() * 60); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const M4 = new THREE.Matrix4(), QQ = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), A = new THREE.Vector3(), B = new THREE.Vector3(); let tl = -9;
  const openView = (x, z) => Math.abs(x) < 34 && z > 0 && z < 560 || z < 10 && z > -190 && Math.abs(x - 6) < 92 + (z < -90 ? -14 : 0);
  const bakeSprite = (geo, mat, w, h) => { const sc = new THREE.Scene(), m = new THREE.Mesh(geo, mat), cam = new THREE.OrthographicCamera(-w, w, h, 0, .1, 10), rt = new THREE.WebGLRenderTarget(256, 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 }); cam.position.set(0, 0, 4); sc.environment = scene.environment; sc.environmentIntensity = .6; const l = new THREE.DirectionalLight(0xffcf92, 4.2); l.position.set(-.8, .6, .35); sc.add(m, l); const tm = renderer.toneMapping, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); renderer.toneMapping = THREE.NoToneMapping; renderer.setClearColor(0x10160a, 0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(sc, cam); renderer.setRenderTarget(null); renderer.setClearColor(cc, ca); renderer.toneMapping = tm; return rt.texture; };
  const species = (gl, count, sMin, sMax, tint, halfW, H1, accept) => {
    const g0 = meshOf(gl, 0).geometry, g1 = meshOf(gl, 1).geometry, mat = meshOf(gl, 0).material; mat.envMapIntensity = .9; mat.color.setRGB(...tint); const T = accept(count, sMin, sMax), n0 = Q.mobile ? 16 : 40;
    const near = new THREE.InstancedMesh(g0, mat, n0), mid = new THREE.InstancedMesh(g1, mat, T.near.length + 1); near.castShadow = mid.castShadow = true; near.frustumCulled = mid.frustumCulled = false; scene.add(near, mid);
    const q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); q.setIndex([0, 1, 2, 0, 2, 3]); const cap = T.near.length + T.far.length, at = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); at.setUsage(THREE.DynamicDrawUsage); q.setAttribute('o', at); T.far.forEach((t, i) => at.setXYZW(i, t.x, t.y - .3, t.z, t.s)); q.instanceCount = T.far.length;
    const im = new THREE.Mesh(q, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { m: { value: bakeSprite(g0, mat, halfW, H1) }, fogC: { value: FOG } }, vertexShader: `attribute vec4 o;varying vec2 u;varying float d,b;varying vec3 hu;void main(){vec3 v=cameraPosition-o.xyz;d=length(v);vec2 r=normalize(vec2(v.z,-v.x));float f=fract(sin(dot(o.xz,vec2(12.98,78.2)))*43758.5);u=vec2((f>.5?position.x:-position.x)*.5+.5,position.y);b=.62+.62*f;float f2=fract(f*57.3);hu=mix(vec3(.88,1.02,1.06),vec3(1.16,1.04,.78),f2);vec3 P=o.xyz+vec3(r.x,0.,r.y)*position.x*o.w*(.82+.36*f2)*${halfW.toFixed(3)}+vec3(0.,position.y*o.w*${H1.toFixed(3)},0.);gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}`,
      fragmentShader: `varying vec2 u;varying float d,b;varying vec3 hu;uniform sampler2D m;uniform vec3 fogC;void main(){vec4 c=texture2D(m,u,-.7);if(c.a<.35)discard;vec3 k=c.rgb/max(c.a,.35)*b*hu*mix(.38,1.15,u.y);gl_FragColor=vec4(mix(k,fogC,1.-exp(-d*d*.000001)),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` })); im.frustumCulled = false; scene.add(im);
    return eye => { let n = 0, f = 0, k = T.far.length; const R0 = Q.mobile ? 26 : 50, R1 = Q.mobile ? 85 : 150; for (const t of T.near) { const d = Math.hypot(t.x - eye.x, t.z - eye.z); if (d > R1) { at.setXYZW(k++, t.x, t.y - .3, t.z, t.s); continue; } M4.compose(A.set(t.x, t.y - .25, t.z), QQ.setFromAxisAngle(UP, t.a), B.set(t.s, t.s, t.s)); if (d < R0 && n < n0) near.setMatrixAt(n++, M4); else mid.setMatrixAt(f++, M4); } near.count = n; mid.count = f; q.instanceCount = k; at.needsUpdate = near.instanceMatrix.needsUpdate = mid.instanceMatrix.needsUpdate = true; };
  };
  const scatter = (nNear, nFar, dens) => (c, s0, s1) => { const near = [], far = []; let g = 0; while (near.length < nNear && g++ < 60000) { const x = lerp(-200, 200, rnd()), z = lerp(-150, 640, rnd()); if (basin(x, z) > 0 || openView(x, z) || Math.hypot(x, z) < 70 || Math.abs(z - RIVER(x)) < 18 || rnd() > dens(x, z)) continue; const y = height(x, z), s = lerp(s0, s1, rnd()); near.push({ x, y, z, s, a: rnd() * 6.28 }); shade(x, z, s); if (Math.abs(x) < 145) obstacles.push({ x, z, r: .5 + s * .045 }); }
    g = 0; while (far.length < nFar && g++ < 200000) { const x = lerp(-470, 470, rnd()), z = lerp(-372, 890, rnd()); if (Math.abs(x) < 200 && z > -150 && z < 640 || openView(x, z) || rnd() > dens(x, z)) continue; { const s = lerp(s0, s1, Math.pow(rnd(), .8)); far.push({ x, y: height(x, z), z, s }); shade(x, z, s); } } return { near, far }; };
  const patch = (x, z, f, o) => fbm(x / f + o, z / f - o, 2);
  const pines = species(props.pine, 0, 5.2, 9.6, [.92, 1.0, .85], .47, 1.96, scatter(Q.trees * .25 | 0, Q.forest * .12 | 0, (x, z) => (Math.abs(x) > 118 || z < -90 || z > 575 ? .9 : Math.abs(x) > 80 ? .15 : .02) * (patch(x, z, 70, 9) > -.10 ? 1 : .06)));
  const firs = species(props.fir, 0, 3.6, 9.4, [.52, .66, .50], .5, 1.96, scatter(Q.trees * .9 | 0, Q.forest * .9 | 0, (x, z) => (Math.abs(x) > 112 || z < -90 || z > 575 ? 1 : Math.abs(x) > 80 ? .12 : .008) * (patch(x, z, 60, 3) > -.16 ? 1 : .05)));
  const aspens = species(props.aspen, 0, 3.4, 5.6, [1.18, .86, .34], .46, 1.92, scatter(Q.aspen, Q.aspen * 7 | 0, (x, z) => (Math.abs(z - RIVER(x)) < 34 && Math.abs(x) > 26 ? .8 : Math.abs(x) > 96 ? .5 : .015) * (patch(x, z, 38, 31) > .16 ? 1 : .01)));
  tick.push((dt, eye) => { if (time.value - tl < .35) return; tl = time.value; pines(eye); firs(eye); aspens(eye); });

  // sagebrush
  { const p = [], n = [], c = []; for (let i = 0; i < 90; i++) { const a = rnd() * 6.28, u = .25 + rnd() * .75, x = Math.cos(a) * u, z = Math.sin(a) * u, y = (1 - u * u * .6) * (.6 + rnd() * .5), w = .05 + rnd() * .05, b = a + 1.57; p.push(x * .25 - Math.cos(b) * w, 0, z * .25 - Math.sin(b) * w, x * .25 + Math.cos(b) * w, 0, z * .25 + Math.sin(b) * w, x, y, z); for (let k = 0; k < 3; k++) { n.push(x * .8, .7, z * .8); const v = k < 2 ? .28 : .8 + rnd() * .5; c.push(.25 * v, .29 * v, .17 * v); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); const L = []; let t = 0; while (L.length < (Q.mobile ? 260 : 700) && t++ < 9000) { const x = lerp(-170, 170, rnd()), z = lerp(-80, 580, rnd()); if (Math.hypot(x, z) < 42 || Math.abs(z - RIVER(x)) < 15 || dirt(x, z) > .25 || basin(x, z) > 0 || fbm(x / 26, z / 26, 2) < .02) continue; L.push([x, z, .35 + rnd() * .55]); }
    const im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 }), L.length); L.forEach(([x, z, s], i) => im.setMatrixAt(i, M4.compose(A.set(x, height(x, z) - .04, z), QQ.setFromAxisAngle(UP, i), B.set(s, s * .9, s)))); im.castShadow = !Q.mobile; im.receiveShadow = true; im.frustumCulled = false; scene.add(im); }

  // rocks
  { const rg = new THREE.IcosahedronGeometry(1, 3), p = rg.attributes.position; for (let i = 0; i < p.count; i++) { A.fromBufferAttribute(p, i); const k = 1 + N.noise3d(A.x * 1.1, A.y * 1.1, A.z * 1.1) * .32 + N.noise3d(A.x * 3, A.y * 3, A.z * 3) * .09; p.setXYZ(i, A.x * k, A.y * k * .7, A.z * k); } rg.computeVertexNormals();
    const L = []; while (L.length < 70) { const x = lerp(-135, 135, rnd()), z = lerp(-60, 560, rnd()), river = L.length < 26; if (!river && basin(x, z) > 0) continue; const zz = river ? RIVER(x) + (rnd() - .5) * 26 : z; if (Math.abs(x) < 16 || Math.hypot(x, zz) < 45) continue; L.push([x, zz, .35 + Math.pow(rnd(), 3) * 2.1]); }
    const im = new THREE.InstancedMesh(rg, new THREE.MeshStandardMaterial({ map: tex.rock, roughness: .95 }), L.length); L.forEach(([x, z, s], i) => { M4.compose(A.set(x, height(x, z) - s * .15, z), QQ.setFromAxisAngle(UP, i * 2.1), B.setScalar(s)); im.setMatrixAt(i, M4); if (s > .6) obstacles.push({ x, z, r: s * 1.05 }); }); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; scene.add(im); }

  // ranch
  const put = (gl, x, z, s, rot, r) => { const o = meshOf(gl).clone(); o.scale.setScalar(s); o.rotation.y = rot; o.position.set(x, height(x, z) - .08, z); o.castShadow = o.receiveShadow = true; scene.add(o); if (r) obstacles.push({ x, z, r }); return o; };
  for (const [x, z, r] of [[-64, -34, .62], [-92, -66, .35], [-56, -84, .5]]) { const o = put(props.wbarn, x, z, 11.5, r, 11.5); let m = 1e9; for (const a of [-9, 0, 9]) for (const b of [-9, 0, 9]) m = Math.min(m, height(x + a, z + b)); o.position.y = m - .1; o.material.color.setRGB(1.02, 1, .95); }
  put(props.cabin, 62, -30, 4.2, -.7, 5.6); put(props.mill, 36, 24, 6.6, .5, 2.2);
  const lodge = buildLodge({ bark, stone: tex.stone, shingle: tex.shingle, plank: tex.plank }); lodge.position.set(LODGE.x, LODGE.h - .3, LODGE.z); lodge.rotation.y = -.10; scene.add(lodge);
  { // chimney smoke
    const n = 54, p = new Float32Array(n * 3), g = new THREE.BufferGeometry(); lodge.updateMatrixWorld(true); for (let i = 0; i < n; i++) { const c = lodge.chimneys[i % 2 ? 0 : 2]; A.set(c[0], c[2] - .3, c[1]).applyMatrix4(lodge.matrixWorld).toArray(p, i * 3); } g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('k', new THREE.Float32BufferAttribute([...Array(n)].map((_, i) => i / n), 1));
    const o = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: time }, vertexShader: 'attribute float k;uniform float t;varying float a;void main(){float l=fract(t*.045+k);vec3 q=position+vec3(l*l*16.+sin(l*9.+k*30.)*l*1.5,l*17.,l*5.);a=(1.-l)*smoothstep(0.,.08,l)*.30;vec4 m=viewMatrix*vec4(q,1.);gl_Position=projectionMatrix*m;gl_PointSize=(1.2+l*7.)*820./-m.z;}', fragmentShader: 'varying float a;void main(){vec2 p=gl_PointCoord-.5;float d=dot(p,p)*4.;if(d>1.)discard;gl_FragColor=vec4(.62,.62,.66,a*(1.-d));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); o.frustumCulled = false; o.renderOrder = 3; scene.add(o); }
  const wood = new THREE.MeshStandardMaterial({ map: bark, bumpMap: bark, bumpScale: 2, roughness: .95 }), posts = [], rails = [];
  const fence = (pts, low) => { for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 2.6)); for (let k = 0; k <= n; k++) { const x = lerp(a[0], b[0], k / n), z = lerp(a[1], b[1], k / n); posts.push([x, z]); if (k < n) rails.push([x, z, lerp(a[0], b[0], (k + 1) / n), lerp(a[1], b[1], (k + 1) / n)]); if (!low) obstacles.push({ x, z, r: .9, fence: 1 }, { x: lerp(a[0], b[0], (k + .5) / n), z: lerp(a[1], b[1], (k + .5) / n), r: .9, fence: 1 }); } } };
  const ring = [], ga = Math.asin(PEN.gate / PEN.r); for (let i = 0; i <= 28; i++) { const a = ga + (Math.PI * 2 - 2 * ga) * i / 28; ring.push([Math.sin(a) * PEN.r, Math.cos(a) * PEN.r]); } fence(ring, true);
  const gz = Math.cos(ga) * PEN.r; fence([[PEN.gate, gz], [17, 38], [34, 60], [52, 80]]); fence([[-PEN.gate, gz], [-17, 38], [-34, 60], [-52, 80]]);
  const pm2 = new THREE.InstancedMesh(new THREE.CylinderGeometry(.09, .11, 1.75, 7), wood, posts.length); posts.forEach(([x, z], i) => pm2.setMatrixAt(i, M4.makeTranslation(x, height(x, z) + .7, z)));
  const rm = new THREE.InstancedMesh(new THREE.BoxGeometry(.07, .15, 1), wood, rails.length * 3); rails.forEach(([x, z, X, Z], i) => { for (let k = 0; k < 3; k++) { const y0 = height(x, z), y1 = height(X, Z), h = .45 + k * .45; A.set(X - x, y1 - y0, Z - z); const L = A.length(); QQ.setFromUnitVectors(new THREE.Vector3(0, 0, 1), A.normalize()); M4.compose(new THREE.Vector3((x + X) / 2, (y0 + y1) / 2 + h, (z + Z) / 2), QQ, B.set(1, 1, L + .1)); rm.setMatrixAt(i * 3 + k, M4); } });
  for (const m of [pm2, rm]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); }
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.2, .25, 6.2, 8), wood); p.position.set(s * PEN.gate, height(s * PEN.gate, gz) + 2.9, gz); p.castShadow = true; scene.add(p); } const beam = new THREE.Mesh(new THREE.CylinderGeometry(.18, .18, PEN.gate * 2 + 2.4, 8).rotateZ(Math.PI / 2), wood); beam.position.set(0, height(0, gz) + 5.6, gz); beam.castShadow = true; scene.add(beam);
  // ford markers: poles with red cloth on both banks
  { const cloth = new THREE.MeshStandardMaterial({ color: 0xb02a1c, side: THREE.DoubleSide, roughness: .9 }), pg = new THREE.CylinderGeometry(.07, .09, 4.4, 7), fg = new THREE.PlaneGeometry(1.3, .8, 8, 3); fg.translate(.65, 0, 0); const base = fg.attributes.position.array.slice(), flags = [];
    for (const s of [-1, 1]) for (const e of [-1, 1]) { const x = s * 15, z = RIVER(x) + e * 17, y = height(x, z), p = new THREE.Mesh(pg, wood), f = new THREE.Mesh(fg, cloth); p.position.set(x, y + 1.9, z); f.position.set(x, y + 3.6, z); p.castShadow = f.castShadow = true; scene.add(p, f); obstacles.push({ x, z, r: .3 }); }
    tick.push(() => { const a = fg.attributes.position; for (let i = 0; i < a.count; i++) { const x = base[i * 3]; a.setZ(i, Math.sin(x * 4 - time.value * 6) * .16 * x); a.setY(i, base[i * 3 + 1] + Math.sin(x * 3 - time.value * 4) * .05 * x); } a.needsUpdate = true; }); }
  // fallen logs to jump
  const lm = new THREE.InstancedMesh((() => { const g = new THREE.CylinderGeometry(.27, .38, 7, 14, 10), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + N.noise3d(x * 3, y * .9, z * 3) * .16; p.setXYZ(i, x * k + Math.sin(y * .7) * .12, y, z * k); } g.computeVertexNormals(); return g.rotateZ(Math.PI / 2); })(), wood, 12); for (let i = 0; i < 12; i++) { const z = 80 + i * 38 + rnd() * 12, x = (i % 2 ? 1 : -1) * (20 + rnd() * 40); const a = (rnd() - .5) * .8; if (Math.abs(z - RIVER(x)) < 22) { lm.setMatrixAt(i, M4.makeScale(0, 0, 0)); continue; } lm.setMatrixAt(i, M4.compose(A.set(x, height(x, z) + .25, z), QQ.setFromAxisAngle(UP, a), B.setScalar(1))); for (let k = -3; k <= 3; k += 1.2) obstacles.push({ x: x + Math.cos(a) * k, z: z - Math.sin(a) * k, r: .75, low: 1 }); } lm.castShadow = lm.receiveShadow = true; lm.frustumCulled = false; scene.add(lm);

  floor.needsUpdate = true;
  const geyser = buildPark({ scene, time, Q, rnd, height, SKY, SUN, FOG, RIVER, dirt, fbm, eagle: props.eagle, obstacles, tick });
  return { sun, grass, geyser, flash, bolt, time, update(dt, eye, hero) { time.value += dt; gu.eye.value.copy(eye); gu.hero.value.copy(hero); const st = R * 2 / Q.shadow * 4; sun.target.position.set(Math.round(hero.x / st) * st, hero.y, Math.round(hero.z / st) * st); sun.position.copy(sun.target.position).addScaledVector(SUN, 130); for (const f of tick) f(dt, eye); } };
}

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Quadruped, Rider, clamp, lerp, damp, sstep } from './rigs.js';
import { buildWorld, height, obstacles, PEN, BOUND, RIVER, WATER, rnd } from './world.js';
import { Hair } from './hair.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { input, initInput, poll, take, press, onMode } from './input.js';
import { startAudio, toggleAudio, pauseAudio, hoof, moo, whistle, swish, fanfare, audioTick } from './audio.js';
const $ = s => document.querySelector(s), { sin, cos, hypot, atan2, max, min, abs, PI } = Math, V = (x, y, z) => new THREE.Vector3(x, y, z);
const wrap = a => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };
const canvas = $('#c'); initInput(canvas);
const qs = new URLSearchParams(location.search), mobile = qs.get('q') === 'low' || (qs.get('q') !== 'high' && input.mode === 'touch');
const Q = mobile ? { mobile, shadow: 1024, grass: 13000, trees: 260, forest: 4200, aspen: 26, pr: 1.5, cows: 32 } : { mobile, shadow: 2048, grass: 70000, trees: 620, forest: 13000, aspen: 70, pr: 1.75, cows: 60 };
const fail = m => { $('#loadtxt').textContent = m; $('#bar').style.display = 'none'; };
let renderer; try { renderer = new THREE.WebGLRenderer({ canvas, antialias: mobile, powerPreference: 'high-performance' }); } catch (e) { fail('Браузърът не поддържа 3D графика (WebGL 2). Опитай с Chrome, Edge, Firefox или Safari.'); throw e; }
let pr = min(devicePixelRatio || 1, Q.pr); renderer.setPixelRatio(pr); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .92;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, .2, 5200); let composer = null;
if (!mobile) { composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })); composer.addPass(new RenderPass(scene, camera)); composer.addPass(new UnrealBloomPass(new THREE.Vector2(4, 4), .22, .7, .95)); composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;uniform sampler2D tDiffuse;void main(){vec3 c=texture2D(tDiffuse,u).rgb;float l=dot(c,vec3(.25,.65,.1));c=mix(vec3(l),c,1.10);c*=mix(vec3(.93,.99,1.07),vec3(1.05,1.0,.94),smoothstep(.04,.55,l));vec2 q=u-.5;c*=1.-dot(q,q)*.55;gl_FragColor=vec4(c,1.);}' })); composer.addPass(new OutputPass()); }
function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(pr); renderer.setSize(w, h, false); if (composer) { composer.setPixelRatio(pr); composer.setSize(w, h); } camera.aspect = w / h; camera.updateProjectionMatrix(); } addEventListener('resize', resize);

// ------------------------------------------------------------------ load
const gl = new GLTFLoader(), tl = new THREE.TextureLoader(), A = {}; const M = ['horse', 'man', 'girl', 'cow_red', 'cow_black', 'cow_heref', 'hat', 'pine', 'fir', 'aspen', 'wbarn', 'mill', 'cabin', 'wolf'], T = ['grass', 'dirt', 'rock', 'horse_black', 'peaks', 'stone', 'shingle', 'plank']; let done = 0;
const step = p => p.then(r => { done++; $('#bar i').style.width = done / (M.length + T.length) * 100 + '%'; return r; });
let peaks; try { await Promise.all([fetch('tex/peaks.bin').then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(b => peaks = new Uint16Array(b)), ...M.map(n => step(gl.loadAsync(`models/${n}.glb`)).then(g => A[n] = g)), ...T.map(n => step(tl.loadAsync(`tex/${n}.webp`)).then(t => A[n] = t))]); } catch (e) { fail('Зареждането не успя. Провери интернет връзката и презареди страницата.'); throw e; }
const world = buildWorld(scene, renderer, { grass: A.grass, dirt: A.dirt, rock: A.rock, peaks: A.peaks, stone: A.stone, shingle: A.shingle, plank: A.plank }, A, Q, peaks);

// ------------------------------------------------------------------ actors
class Mount {
  constructor(gltf, kind, x, z, yaw) { this.a = new Quadruped(gltf, kind); this.o = new THREE.Group(); this.o.rotation.order = 'YXZ'; this.o.add(this.a.obj); scene.add(this.o); this.x = x; this.z = z; this.y = height(x, z); this.yaw = yaw; this.v = 0; this.jt = 0; this.air = 0; this.kind = kind; this.acc = 0; this.skip = 0; this.sk = 0; this.rate = 0; this.pitch = 0; this.kx = 0; this.kz = 0; this.mass = kind === 'horse' ? 560 : kind === 'wolf' ? 45 : 600; this.roll = 0; this.rv = 0; }
  wet() { return clamp((WATER - height(this.x, this.z)) / 1.2); }
  place(dt) {
    this.x += this.kx * dt; this.z += this.kz * dt; const kd = Math.exp(-3 * dt); this.kx *= kd; this.kz *= kd; const lat = this.kx * cos(this.yaw) - this.kz * sin(this.yaw); this.rv += (-lat * .10 - this.a.turn * clamp(this.v / 12) * .16 - this.roll) * 60 * dt - this.rv * 9 * dt; this.roll += this.rv * dt;
    const s = sin(this.yaw), c = cos(this.yaw), L = this.kind === 'horse' ? .85 : .7, hf = height(this.x + s * L, this.z + c * L), hb = height(this.x - s * L, this.z - c * L), g = (hf + hb) / 2; this.y = damp(this.y, g, 18, dt); this.pitch = damp(this.pitch, atan2(hb - hf, 2 * L), 8, dt);
    if (this.jt > 0) { this.jt -= dt; const k = clamp(1 - this.jt / .78); this.air = 4 * k * (1 - k) * 1.15; this.a.hop = sin(PI * k); this.a.pitchAdd = cos(PI * k) * .30; } else { this.air = damp(this.air, 0, 20, dt); this.a.hop = 0; this.a.pitchAdd = damp(this.a.pitchAdd, 0, 9, dt); }
    this.o.position.set(this.x, this.y + this.air, this.z); this.o.rotation.set(this.pitch, this.yaw, clamp(this.roll, -.35, .35));
  }
  collide(rad, jumpable) { for (const o of near(this.x, this.z)) { if (o.low && (jumpable && this.air > .35)) continue; const dx = this.x - o.x, dz = this.z - o.z, d = hypot(dx, dz), R = o.r + rad; if (d < R && d > .001) { this.x += dx / d * (R - d); this.z += dz / d * (R - d); const into = -(dx * sin(this.yaw) + dz * cos(this.yaw)) / d; if (into > .5) this.v *= 1 - into * .25; return o; } } return null; }
}
// two bodies collide: overlap is split by mass, closing speed becomes an impulse
function bump(a, b, R) { const dx = a.x - b.x, dz = a.z - b.z, d = hypot(dx, dz); if (d >= R || d < .01) return 0; const nx = dx / d, nz = dz / d, M = a.mass + b.mass, o = R - d; a.x += nx * o * b.mass / M; a.z += nz * o * b.mass / M; b.x -= nx * o * a.mass / M; b.z -= nz * o * a.mass / M; const c = -((sin(a.yaw) * a.v + a.kx - sin(b.yaw) * b.v - b.kx) * nx + (cos(a.yaw) * a.v + a.kz - cos(b.yaw) * b.v - b.kz) * nz); if (c > .6) { const J = c * 1.15 / M; a.kx += nx * J * b.mass; a.kz += nz * J * b.mass; b.kx -= nx * J * a.mass; b.kz -= nz * J * a.mass; } return c; }
const current = (m, dt) => { const w = m.wet(); if (w > .15) m.kx += (abs(m.x) > 17 ? 7 : 1.2) * w * dt; };
// obstacle grid
const GS = 14, cells = new Map(), ck = (i, j) => i * 4096 + j; for (const o of obstacles) { const i = Math.floor(o.x / GS), j = Math.floor(o.z / GS); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const k = ck(i + a + 512, j + b + 512); cells.has(k) ? cells.get(k).push(o) : cells.set(k, [o]); } } const NONE = []; const near = (x, z) => cells.get(ck(Math.floor(x / GS) + 512, Math.floor(z / GS) + 512)) || NONE;
const inGate = (x, z) => z > 0 && abs(x) < PEN.gate - .4;
function ringFence(m, rad, was) { const r = hypot(m.x, m.z); if (abs(r - PEN.r) > rad + .6 || inGate(m.x, m.z)) return; const t = was < PEN.r ? PEN.r - rad - .4 : PEN.r + rad + .4, k = t / (r || 1); if ((was < PEN.r) !== (r < t)) { m.x *= k; m.z *= k; m.v *= .9; } }
const seat = (m, gltf, dy) => { const r = new Rider(gltf); r.obj.position.set(0, .62 + dy, -.2).sub(V(0, m.a.J.body[1], m.a.J.body[2])); m.a.b.body.add(r.obj); return r; };

// soft contact shadow under every animal
const blob = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 2, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,.62)'); r.addColorStop(.55, 'rgba(0,0,0,.34)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 80); m.frustumCulled = false; m.renderOrder = 1; scene.add(m); return m; })(), bm = new THREE.Object3D(); bm.rotation.order = 'YXZ';
function blobs() { let i = 0; for (const m of [me, her, ...cows, ...wolves]) { if (!m.o.visible) continue; const h = m.kind === 'horse', k = 1 - clamp(m.air) * .5; bm.position.set(m.x, m.y + .05, m.z); bm.rotation.set(m.pitch, m.yaw, 0); bm.scale.set((h ? 1.15 : 1.35) * k, 1, (h ? 2.7 : 2.4) * k).multiplyScalar(m.kind === 'wolf' ? .5 : m.s || 1).multiplyScalar(m.wet() > .1 ? 0 : 1); bm.updateMatrix(); blob.setMatrixAt(i++, bm.matrix); } blob.count = i; blob.instanceMatrix.needsUpdate = true; }
const START = { x: 6, z: 520 };
const me = new Mount(A.horse, 'horse', START.x, START.z, PI), her = new Mount(A.horse, 'horse', START.x + 4.5, START.z + 1, PI);
her.a.lods.forEach(m => { m.material = m.material.clone(); const t = A.horse_black; t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; m.material.map = t; });
const he = seat(me, A.girl, .02), she = seat(her, A.man, 0); const mats = new Set(); scene.traverse(o => o.isSkinnedMesh && mats.add(o.material)); mats.forEach(m => { m.roughness = .82; m.envMapIntensity = 1.1; });
const hat = A.hat.scene; hat.traverse(o => { if (o.isMesh) o.castShadow = true; }); hat.scale.setScalar(.205); hat.position.set(0, .165, -.005); hat.rotation.x = -.06; she.b.head.add(hat); hat.visible = false;
const hair = new Hair(scene, he.b.head, [0, .055, -.075]);
const cows = []; const CK = ['cow_black', 'cow_red', 'cow_heref'];
for (let i = 0; i < Q.cows; i++) { const m = new Mount(A[CK[i % 3]], 'cow', 0, 0, 0); m.calf = i % 8 === 7; m.s = m.calf ? .60 : .92 + rnd() * .18; m.mass = 620 * m.s ** 3; m.a.obj.scale.setScalar(m.s); if (m.calf) m.a.b.head.scale.setScalar(1.12); m.i = i; cows.push(m); }
const TOTAL = cows.length, MAXLOST = mobile ? 3 : 6;
const wolves = [0, 1, 2].map(i => { const w = new Mount(A.wolf, 'wolf', 0, 0, 0); w.a.freqMul = 1.55; w.a.obj.scale.setScalar(.94); w.o.visible = false; w.i = i; return w; });
function reset() {
  Object.assign(me, START, { yaw: PI, v: 0, jt: 0, kx: 0, kz: 0 }); Object.assign(her, { x: START.x - 3.4, z: START.z + .6, yaw: PI, v: 0, kx: 0, kz: 0 });
  const GR = [[-4, 438, .60], [-78, 372, .22], [74, 318, .18]]; let k = 0, gi = 0, lim = Math.round(TOTAL * GR[0][2]);
  cows.forEach((c, i) => { if (i >= lim && gi < 2) { gi++; k = 0; lim += Math.round(TOTAL * GR[gi][2]); } const a = k * 2.4, r = 2.9 * Math.sqrt(k + .5); k++; c.x = GR[gi][0] + cos(a) * r * 1.25; c.z = GR[gi][1] + sin(a) * r; c.yaw = rnd() * 6.28; Object.assign(c, { v: 0, kx: 0, kz: 0, fear: 0, pen: false, lost: 0, rope: false, bolt: 0, bite: 0, want: 0, gr: rnd(), y: height(c.x, c.z) }); c.o.visible = true; });
  for (const w of wolves) { w.o.visible = false; w.on = false; w.hits = 0; }
  G.t = 0; G.stam = 1; G.rope = null; G.cool = 0; G.boltT = 45; G.n = 0; G.lost = 0; G.won = false; G.msgs = {}; G.stage = 1; G.wolfGone = 0; G.moved = false; cen.x = -4; cen.z = 438; cen.r = 12; camYaw = PI; camP.set(START.x, me.y + 4, START.z + 9);
}
// ------------------------------------------------------------------ dust and splashes
const PN = mobile ? 160 : 420, pp = new Float32Array(PN * 3), pa = new Float32Array(PN * 4), pv = [], pl = new Float32Array(PN); let pi = 0; for (let i = 0; i < PN; i++) pv.push([0, 0, 0]);
const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('a', new THREE.BufferAttribute(pa, 4)); const pU = { h: { value: 800 } };
const parts = new THREE.Points(pg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: pU, vertexShader: 'attribute vec4 a;varying vec4 v;uniform float h;void main(){v=a;vec4 m=viewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=a.x*h/-m.z;}', fragmentShader: 'varying vec4 v;void main(){vec2 p=gl_PointCoord-.5;float d=dot(p,p)*4.;if(d>1.)discard;gl_FragColor=vec4(mix(vec3(.20,.135,.08),vec3(.62,.68,.72),v.z),v.y*(1.-d)*(1.-d));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); parts.frustumCulled = false; parts.renderOrder = 3; scene.add(parts);
function puff(x, y, z, vx, vz, wet, k) { const i = pi = (pi + 1) % PN; pp.set([x, y, z], i * 3); pv[i] = [vx + (Math.random() - .5) * 1.2, wet ? 1.8 + Math.random() * 2 : .5 + Math.random() * .7, vz + (Math.random() - .5) * 1.2]; pl[i] = 1; pa.set([wet ? .05 + Math.random() * .06 : .7 * k, 0, wet ? 1 : 0, wet ? .5 : .20 * k], i * 4); }
function partTick(dt) { for (let i = 0; i < PN; i++) { if (pl[i] <= 0) { pa[i * 4 + 1] = 0; continue; } const w = pa[i * 4 + 2]; pl[i] -= dt * (w ? 1.7 : .8); const v = pv[i]; v[1] -= dt * (w ? 9 : .25); for (let k = 0; k < 3; k++) pp[i * 3 + k] += v[k] * dt; if (!w) { v[0] *= 1 - dt * 1.5; v[2] *= 1 - dt * 1.5; pa[i * 4] += dt * 1.5; } pa[i * 4 + 1] = max(0, pl[i]) * pa[i * 4 + 3] * min(1, (1 - pl[i]) * 9 + (w ? 1 : 0)); } pg.attributes.position.needsUpdate = pg.attributes.a.needsUpdate = true; }
function steps(m, vol) { const wet = m.wet(); for (const i of m.a.steps) { if (vol > 0) hoof(vol * (.12 + m.v * .035), wet > .1); const L = m.a.leg[i], s = sin(m.yaw), c = cos(m.yaw), z = L.p[3][2], x = L.p[3][0]; if (wet > .1) { for (let k = 0; k < (mobile ? 2 : 4); k++) puff(m.x + s * z + c * x, WATER + .05, m.z + c * z - s * x, s * m.v * .4, c * m.v * .4, 1, 1); } else if (m.v > 3.2) puff(m.x + s * z + c * x, m.y + .12, m.z + c * z - s * x, s * m.v * .12, c * m.v * .12, 0, clamp(m.v / 10, .4, 1)); } }

// ------------------------------------------------------------------ rope
const rmat = new THREE.MeshStandardMaterial({ color: 0xc9a877, roughness: .9 }), rope = new THREE.Mesh(new THREE.BufferGeometry(), rmat); rope.frustumCulled = false; rope.castShadow = true; scene.add(rope); const rein = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(24), 3)), new THREE.LineBasicMaterial({ color: 0x2a170c })); rein.frustumCulled = false; scene.add(rein);
const setRope = pts => { rope.geometry.dispose(); rope.visible = !!pts; if (pts) rope.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 3, .016, 5); };
const hand = V(), bit = V(), w1 = V(), n2 = V();
function ropeTick(dt) {
  const R = G.rope; he.armT = R ? 1 : 0; he.b.haR.getWorldPosition(hand);
  if (!R) setRope(null);
  else if (R.st === 'swing') { R.t += dt; const p = [hand.clone()], c = w1.set(0, .55, 0).add(hand), s = he.spin * 1.0; for (let i = 0; i <= 14; i++) { const a = s + i / 14 * 2 * PI; p.push(V(c.x + cos(a) * .85, c.y + sin(a * 1) * .10, c.z + sin(a) * .85)); } setRope(p); if (R.t > .55) { R.st = 'fly'; R.t = 0; he.throwT = .5; swish(.4); } }
  else { const c = R.c; if (R.st !== 'on') R.line = null; c.a.b.neck1.getWorldPosition(w1); c.a.b.neck2.getWorldPosition(n2); const ax = n2.clone().sub(w1).normalize(), sd = V(cos(c.yaw), 0, -sin(c.yaw)), up = ax.clone().cross(sd).normalize(); if (up.y < 0) up.negate(); const nc = w1.clone().lerp(n2, .75).addScaledVector(up, -.06); w1.copy(nc).addScaledVector(up, .36); if (R.st === 'fly') { R.t += dt / .42; const k = min(1, R.t); w1.lerpVectors(hand, w1, k); w1.y += sin(PI * k) * 1.4; if (k >= 1) { const d = hypot(c.x - me.x, c.z - me.z); if (d < 17) { R.st = 'on'; R.t = 0; c.rope = true; c.bolt = 0; toast('Хвана я! Води я към стадото'); moo(.8); } else { G.rope = null; toast('Пропусна. Приближи се още'); return; } } } else he.armT = 0;
    const p = []; if (R.st === 'on') { const n = 14, sg = 8.6 / (n - 1); if (!R.line) R.line = [...Array(n)].map((_, i) => { const q = hand.clone().lerp(w1, i / (n - 1)); q.o = q.clone(); return q; }); const Ln = R.line; for (const q of Ln) { const x = q.x, y = q.y, z = q.z; q.x += (q.x - q.o.x) * .97; q.y += (q.y - q.o.y) * .97 - 9.8 * dt * dt; q.z += (q.z - q.o.z) * .97; q.o.set(x, y, z); } const D = V(); for (let it = 0; it < 10; it++) { Ln[0].copy(hand); Ln[n - 1].copy(w1); for (let i = 1; i < n; i++) { D.subVectors(Ln[i], Ln[i - 1]); const l = D.length() || 1, e = (l - sg) / l * .5; if (e > 0) { Ln[i].addScaledVector(D, -e); Ln[i - 1].addScaledVector(D, e); } } } for (let i = 1; i < n - 1; i++) { const g = height(Ln[i].x, Ln[i].z) + .04; if (Ln[i].y < g) { Ln[i].y = g; Ln[i].o.lerp(Ln[i], .5); } p.push(Ln[i].clone()); } p.unshift(hand.clone()); p.push(w1.clone()); }
    else for (let i = 0; i <= 8; i++) { const k = i / 8, q = hand.clone().lerp(w1, k); q.y -= sin(PI * k) * .1; p.push(q); } if (R.st === 'on') for (let i = 1; i <= 14; i++) { const a = i / 14 * 2 * PI; p.push(nc.clone().addScaledVector(sd, sin(a) * .31).addScaledVector(up, cos(a) * .36)); } setRope(p); }
  const P = rein.geometry.attributes.position; let k = 0; for (const [m, r] of [[me, he], [her, she]]) for (const s of [1, -1]) { m.a.b.head.localToWorld(bit.set(s * .075, -.23, .20)); r.b.haL.getWorldPosition(w1); P.setXYZ(k++, bit.x, bit.y, bit.z); P.setXYZ(k++, w1.x, w1.y, w1.z); } P.needsUpdate = true;
}
function lasso() {
  if (G.rope) { if (G.rope.c) G.rope.c.rope = false; G.rope = null; return; } let b = null, bs = 1e9; for (const c of cows) { if (c.pen || c.lost) continue; const dx = c.x - me.x, dz = c.z - me.z, d = hypot(dx, dz), a = abs(wrap(atan2(dx, dz) - me.yaw)); const s = d + a * 6 - (c.bolt > 0 ? 6 : 0); if (d < 15 && a < 1.5 && s < bs) { bs = s; b = c; } }
  if (!b) return toast('Няма крава наблизо. Приближи се отзад'); G.rope = { st: 'swing', t: 0, c: b }; swish(.25);
}

// ------------------------------------------------------------------ simulation
const cen = { x: 0, z: 0, r: 0 };
const G = window.G = { state: 'menu', t: 0, me, her, cows, input, press }; let camYaw = PI; const camP = V(0, 5, 0), camL = V();
function drive(m, turn, tv, dt, acc = 5) {
  const was = hypot(m.x, m.z), wet = m.wet(), slope = (height(m.x + sin(m.yaw) * 2, m.z + cos(m.yaw) * 2) - height(m.x, m.z)) / 2; tv *= 1 - wet * .42; if (tv > 0) tv *= clamp(1 - slope * 1.1, .35, 1.1);
  const o = m.v; m.v += clamp(tv - m.v, -acc * 1.7 * dt, acc * dt); m.acc = damp(m.acc, (m.v - o) / dt, 6, dt); m.a.water = wet;
  const tr = m.jt > 0 ? .25 : lerp(1.7, .85, clamp(abs(m.v) / 13)); m.yaw += turn * tr * dt * (abs(m.v) < .3 ? .8 : 1); m.a.turn = damp(m.a.turn, turn * clamp(.35 + m.v / 9), 5, dt); m.x += sin(m.yaw) * m.v * dt; m.z += cos(m.yaw) * m.v * dt;
  current(m, dt); m.x = clamp(m.x, -BOUND.x, BOUND.x); m.z = clamp(m.z, BOUND.z0, BOUND.z1); const hit = m.collide(.55, true); ringFence(m, .6, was); m.place(dt); m.a.update(dt, max(0, m.v < 0 ? -m.v : m.v)); return hit;
}
function player(dt) {
  const run = input.sprint && input.gas > 0 && G.stam > .02; let tv = input.gas > 0 ? (run ? 13.2 : lerp(1.4, 8.2, input.gas)) : input.gas < -.2 ? (me.v > .5 ? 0 : -1.1) : 0; if (input.gas === 0 && me.v > 1) tv = me.v * .9; if (G.rope && G.rope.st === 'on') tv = min(tv, 6.5);
  G.stam = clamp(G.stam + dt * (run && me.v > 8 ? -.075 : me.v < 5 ? .14 : .06)); const hit = drive(me, input.turn, tv, dt, input.gas < 0 ? 8 : 5.5);
  if (take('jump') && me.jt <= 0 && me.v > 2.5) { me.jt = .78; swish(.15); } if (hit && hit.low && me.jt <= 0) { if (me.v > 5) { me.v *= .35; me.rv += 2.5; toast('Конят се препъна. Скачай преди дънера'); } else toast('Прескочи дънера'); }; he.update(dt, me.a, me.acc); steps(me, 1);
  if (take('shout') && G.cool <= 0) { G.cool = 3.2; whistle(); G.shout = .9; he.armT = 1; for (const c of cows) { const d = hypot(c.x - me.x, c.z - me.z); if (d < 34 && !c.pen) c.fear = min(1, c.fear + .75 * (1 - d / 40)); } for (const w of wolves) if (w.on && hypot(w.x - me.x, w.z - me.z) < 26) scare(w, me); } G.cool -= dt; G.shout = max(0, (G.shout || 0) - dt);
  if (take('lasso')) lasso(); if (take('hat')) { hat.visible = !hat.visible; }
}
function herdInfo() { // the main herd is whatever stands together around the moving centre
  for (let k = 0; k < 2; k++) { let x = 0, z = 0, n = 0; for (const c of cows) if (!c.pen && !c.lost && hypot(c.x - cen.x, c.z - cen.z) < 46) { x += c.x; z += c.z; n++; } if (n) { cen.x = x / n; cen.z = z / n; } else { const c = cows.find(c => !c.pen && !c.lost); if (c) { cen.x = c.x; cen.z = c.z; } } }
  let r = 0, n = 0, all = 0; for (const c of cows) if (!c.pen && !c.lost) { all++; const d = hypot(c.x - cen.x, c.z - cen.z); if (d < 46) { r += d; n++; } } cen.r = n ? r / n : 0; cen.n = all; cen.g = n;
  G.cross = cows.reduce((a, c) => a + (c.pen || !c.lost && c.z < RIVER(c.x) - 13 ? 1 : 0), 0);
}
const alive = () => TOTAL - G.lost;
function stages() {
  const go = (n, s) => { G.stage = n; toast(s, 4600); fanfare(); };
  if (G.stage === 1 && (cen.g + G.n >= alive() * .92 || G.cross > alive() * .4)) go(2, 'Стадото е събрано. Сега към брода между червените знамена');
  else if (G.stage === 2 && G.cross >= alive() * .92) { go(3, 'Боби: „Вълци! Пази телетата!“'); wolves.forEach((w, i) => { const s = i % 2 ? 1 : -1; Object.assign(w, { x: s * 112, z: Math.min(cen.z - 25 + i * 22, RIVER(s * 112) - 24), yaw: -s * PI / 2, v: 0, on: true, flee: 0, hits: 0, kx: 0, kz: 0, prey: null }); w.y = height(w.x, w.z); w.o.visible = true; }); }
  else if (G.stage === 3 && !wolves.some(w => w.on)) go(4, 'Вълците избягаха. Вкарайте стадото в корала');
}
function scare(w, by) { if (w.flee > 0) return; w.hits++; w.flee = w.hits >= 2 ? 99 : 5; w.fx = w.x - by.x; w.fz = w.z - by.z; if (w.hits >= 2) { G.wolfGone++; toast(`${G.wolfGone} от 3 вълка прогонени`, 1800); } }
function pack(dt) {
  for (const w of wolves) { if (!w.o.visible) continue; let tx, tz, sp = 0;
    for (const m of [me, her]) if (w.on && hypot(w.x - m.x, w.z - m.z) < (m === me ? 11 : 6.5) && m.v > 3.5) scare(w, m);
    if (w.flee > 0) { w.flee -= dt; if (w.hits >= 2) { w.on = false; tx = w.x + (w.x < 0 ? -40 : 40); tz = w.z + w.fz; if (abs(w.x) > 133) w.o.visible = false; } else { tx = w.x + w.fx * 4; tz = w.z + w.fz * 4; } sp = 11.5; w.prey = null; }
    else { if (!w.prey || w.prey.lost || w.prey.pen || Math.random() < dt * .12) { let b = null, bs = 1e9; for (const c of cows) if (!c.lost && !c.pen) { const q = hypot(c.x - w.x, c.z - w.z) - (c.calf ? 26 : 0) - hypot(c.x - cen.x, c.z - cen.z) * .5; if (q < bs) { bs = q; b = c; } } w.prey = b; } const c = w.prey; if (!c) { w.on = false; w.hits = 2; w.flee = 99; w.fx = w.x; w.fz = 0; continue; } const d = hypot(c.x - w.x, c.z - w.z), a = G.t * .5 + w.i * 2.1; tx = c.x + (d > 16 ? cos(a) * 9 : 0); tz = c.z + (d > 16 ? sin(a) * 9 : 0); sp = d > 30 ? 7.6 : d > 14 ? 5.2 : 6.4;
      if (d < 2.6) { sp = c.v; c.bite += dt; if (c.bite > 4.5) { c.lost = .01; c.by = w.x < 0 ? -PI / 2 : PI / 2; if (c.rope) { c.rope = false; G.rope = null; } G.lost++; w.prey = null; moo(1); toast(`Вълците отцепиха ${c.calf ? 'теле' : 'крава'}! Загубени: ${G.lost}, позволени: ${MAXLOST}`, 3600); if (G.lost > MAXLOST) end(false); } } }
    let dx = tx - w.x, dz = tz - w.z; for (const o of near(w.x + sin(w.yaw) * 3, w.z + cos(w.yaw) * 3)) { const ex = w.x + sin(w.yaw) * 2 - o.x, ez = w.z + cos(w.yaw) * 2 - o.z, q = hypot(ex, ez); if (q < o.r + 1.5 && !o.low) { dx += ex / q * 10; dz += ez / q * 10; } }
    const e = wrap(atan2(dx, dz) - w.yaw), tr = clamp(e * 4, -3.4, 3.4); w.yaw += tr * dt; w.v += clamp(sp * (abs(e) > 1.5 ? .5 : 1) * (1 - w.wet() * .5) - w.v, -9 * dt, 7 * dt); w.x += sin(w.yaw) * w.v * dt; w.z += cos(w.yaw) * w.v * dt; w.a.turn = damp(w.a.turn, tr * .3, 5, dt); w.collide(.3, true); w.place(dt); { const wl = WATER - .30; if (height(w.x, w.z) < wl) { w.y = Math.max(w.y, wl); w.o.position.y = Math.max(w.o.position.y, wl); } } w.a.setLod(hypot(w.x - camera.position.x, w.z - camera.position.z) < 40 ? 0 : 1); w.a.update(dt, w.v * 1.25);
  }
}
function partner(dt) { // she covers the flank you leave open and fetches strays
  let tx, tz, sp = 0; if (!cen.n) { tx = me.x + 4; tz = me.z + 3; }
  else { const gx = 0, gz = cen.z > 60 ? 45 : 0, L = hypot(cen.x - gx, cen.z - gz) || 1, bx = (cen.x - gx) / L, bz = (cen.z - gz) / L, side = ((me.x - cen.x) * bz - (me.z - cen.z) * bx) > 0 ? -1 : 1; let s = null, sd = cen.r + 13; for (const c of cows) if (!c.pen && !c.lost && !c.rope) { const d = hypot(c.x - cen.x, c.z - cen.z), pd = hypot(c.x - me.x, c.z - me.z); if (d > sd && pd > 16) { sd = d; s = c; } }
    if (s) { const ax = s.x - cen.x, az = s.z - cen.z, l = hypot(ax, az) || 1; tx = s.x + ax / l * 9; tz = s.z + az / l * 9; } else { const R = cen.r + 9 + (G.moved ? 0 : 8); tx = cen.x + bx * R + bz * side * R * .55; tz = cen.z + bz * R - bx * side * R * .55; } }
  if (G.stage === 1 && cen.g < cen.n * .9) { let b = null, bd = 1e9; for (const c of cows) if (!c.pen && !c.lost && !c.rope && hypot(c.x - cen.x, c.z - cen.z) > 46) { const q = hypot(c.x - her.x, c.z - her.z) + (hypot(c.x - me.x, c.z - me.z) < 45 ? 200 : 0); if (q < bd) { bd = q; b = c; } } if (b) { const ax = b.x - cen.x, az = b.z - cen.z, l = hypot(ax, az) || 1; tx = b.x + ax / l * 11; tz = b.z + az / l * 11; } }
  let wf = null; if (G.stage === 3) { let bd = 75; for (const w of wolves) if (w.on && w.flee <= 0) { const q = hypot(w.x - her.x, w.z - her.z) + (hypot(w.x - me.x, w.z - me.z) < 25 ? 30 : 0); if (q < bd) { bd = q; wf = w; } } if (wf) { tx = wf.x; tz = wf.z; } }
  let dx = tx - her.x, dz = tz - her.z; const d = hypot(dx, dz); if (d > 4) sp = clamp(d * .55, 1.5, 11.5); else sp = min(her.v, 1); if (!wf) for (const c of cows) { const ex = her.x - c.x, ez = her.z - c.z, q = hypot(ex, ez); if (q < 5) { dx += ex / q * (5 - q) * 3; dz += ez / q * (5 - q) * 3; } } { const ex = her.x - me.x, ez = her.z - me.z, q = hypot(ex, ez); if (q < 4) { dx += ex / q * 8; dz += ez / q * 8; } }
  for (const o of near(her.x + sin(her.yaw) * 5, her.z + cos(her.yaw) * 5)) { const ex = her.x + sin(her.yaw) * 4 - o.x, ez = her.z + cos(her.yaw) * 4 - o.z, q = hypot(ex, ez); if (q < o.r + 2.2) { if (o.low && her.v > 4 && her.jt <= 0) her.jt = .78; else if (!o.low) { dx += ex / q * 14; dz += ez / q * 14; } } }
  const e = wrap(atan2(dx, dz) - her.yaw); drive(her, d > 2 ? clamp(e * 2, -1.4, 1.4) : 0, sp * (abs(e) > 1.4 ? .45 : 1), dt, 5); she.look = damp(she.look, clamp(wrap(atan2(me.x - her.x, me.z - her.z) - her.yaw) * .3, -.5, .5) * (her.v < 3 ? 1 : 0), 3, dt); she.update(dt, her.a, her.acc); steps(her, clamp(1 - hypot(her.x - me.x, her.z - me.z) / 30) * .5);
}
function herd(dt) {
  G.boltT -= dt; if (G.boltT < 0 && G.stage !== 3 && cen.n > 3 && cen.z > 70) { G.boltT = 34 + Math.random() * 22; const L = cows.filter(c => !c.pen && !c.rope && !c.lost && !c.calf), c = L[Math.random() * L.length | 0]; if (c) { c.bolt = 5.5; c.by = atan2(c.x - cen.x || .1, .2 + Math.random()); moo(.9); toast('Една крава избяга! Настигни я или хвърли ласо'); } }
  for (const c of cows) {
    if (c.lost) { if (!c.o.visible) continue; c.lost += dt; if (c.lost > 14 || abs(c.x) > 133) { c.o.visible = false; continue; } c.yaw += wrap(c.by - c.yaw) * dt * 2; c.v = damp(c.v, 9, 1, dt); c.x += sin(c.yaw) * c.v * dt; c.z += cos(c.yaw) * c.v * dt; c.collide(.55, false); c.place(dt); c.a.update(dt, c.v / c.s); continue; }
    const dm = hypot(c.x - me.x, c.z - me.z), dh = hypot(c.x - her.x, c.z - her.z), was = hypot(c.x, c.z); let fx = 0, fz = 0, thr = 0;
    if (c.pen) { const r = was; c.fear = 0; if (r > 15) { fx = -c.x / r; fz = -c.z / r; } let sx = 0, sz = 0; for (const o of cows) if (o !== c) { const dx = c.x - o.x, dz = c.z - o.z, d = hypot(dx, dz); if (d < 3 && d > .01) { sx += dx / d * (3 - d); sz += dz / d * (3 - d); } } fx += sx; fz += sz; c.want = r > 15 ? 2.4 : hypot(sx, sz) > .8 ? 1 : 0; }
    else {
      for (const [m, d, R, k] of [[me, dm, 26, 1], [her, dh, 18, .75]]) if (d < R && !c.rope) { const w = (1 - d / R), p = (w * w * 3 + w * .8) * k; fx += (c.x - m.x) / d * p; fz += (c.z - m.z) / d * p; thr = max(thr, Math.sqrt(w) * (.62 + clamp(m.v / 10) * .5) * k); }
      if (G.stage === 3) { let hit = false; for (const w of wolves) if (w.on) { const d = hypot(c.x - w.x, c.z - w.z); if (d < 3) hit = true; if (d < 13) { const q = 1 - d / 13; fx += (c.x - w.x) / (d + .1) * q * 1.6; fz += (c.z - w.z) / (d + .1) * q * 1.6; thr = max(thr, .30 + q * .35); } } if (!hit) c.bite = max(0, c.bite - dt * .5); }
      let ax = 0, az = 0, n = 0, sx = 0, sz = 0; for (const o of cows) if (o !== c && !o.pen && !o.lost) { const dx = c.x - o.x, dz = c.z - o.z, d = hypot(dx, dz) || .01; if (d < 3.1) { sx += dx / d * (3.1 - d); sz += dz / d * (3.1 - d); } if (d < 24) { ax += sin(o.yaw) * o.v; az += cos(o.yaw) * o.v; n++; if (d < 10 && o.fear > c.fear + .15) c.fear += dt * .35; } }
      c.fear = thr > c.fear ? damp(c.fear, min(1, thr), 3.5, dt) : max(0, c.fear - dt * .085); fx += sx * 1.5; fz += sz * 1.5; if (n) { const l = max(4, hypot(ax, az)); fx += ax / l * .55; fz += az / l * .55; }
      const cx = cen.x - c.x, cz = cen.z - c.z, cd = hypot(cx, cz) || 1, co = clamp((cd - 5) / 26) * (.25 + c.fear * 1.0); fx += cx / cd * co; fz += cz / cd * co;
      const wing = c.z < 38 ? lerp(8, 17, clamp((c.z - 22) / 16)) : c.z < 60 ? lerp(17, 34, (c.z - 38) / 22) : lerp(34, 52, (c.z - 60) / 20);
      if (!c.rope && was > PEN.r && c.z < 82 && (c.z < 21 || abs(c.x) > wing + .5)) { // missed the gate: walk back around the fence to the mouth of the funnel
        const s = c.x < 0 ? -1 : 1, tx = c.z < 70 ? s * 62 : s * 40, tz = c.z < 70 ? (abs(c.x) > 50 ? 84 : c.z + 8) : 92, l = hypot(tx - c.x, tz - c.z) || 1; fx = fx * .35 + (tx - c.x) / l * 2.2; fz = fz * .35 + (tz - c.z) / l * 2.2; c.fear = max(c.fear, .36); }
      else if (c.z < 75 && c.z > -5 && abs(c.x) < 48) { const tx = -c.x, tz = (c.z > 26 ? 18 : 0) - c.z, l = hypot(tx, tz) || 1, k = .5 + c.fear * 1.1; fx += tx / l * k; fz += tz / l * k; c.fear = max(c.fear, .22); }
      c.want = (c.fear < .10 ? 0 : lerp(1.2, 8.8, clamp((c.fear - .10) / .8))) * (c.calf ? .88 : 1); if (c.bolt > 0) { c.bolt -= dt; fx = sin(c.by) * 3 + sx; fz = cos(c.by) * 3 + sz; c.want = 8; c.fear = .6; }
      if (c.rope) { const dx = me.x - c.x, dz = me.z - c.z; fx = dx / dm + sx; fz = dz / dm + sz; c.want = dm > 5 ? clamp((dm - 4) * 1.1, 0, 8) : 0; if (dm > 9.5) { const F = (dm - 9.5) * 2600; c.kx += dx / dm * F / c.mass * dt; c.kz += dz / dm * F / c.mass * dt; me.kx -= dx / dm * F / me.mass * dt; me.kz -= dz / dm * F / me.mass * dt; me.v *= 1 - dt * 1.2; } c.fear = .15; }
      if (c.x > 100) fx -= (c.x - 100) * .14; if (c.x < -100) fx += (-100 - c.x) * .14; if (c.z > 525) fz -= (c.z - 525) * .14; if (c.z < -50) fz += 2;
      if (was < 19.5) { c.pen = true; if (c.rope) { c.rope = false; G.rope = null; } G.n++; moo(.6); if (G.n % 5 === 0 && G.n < alive()) toast(`${G.n} от ${alive()} в корала`, 1100); }
    }
    for (const o of near(c.x + sin(c.yaw) * 2, c.z + cos(c.yaw) * 2)) { const dx = c.x + sin(c.yaw) * 1.6 - o.x, dz = c.z + cos(c.yaw) * 1.6 - o.z, d = hypot(dx, dz), R = o.r + 2; if (d < R && d > .01) { fx += dx / d * (R - d) * 1.6; fz += dz / d * (R - d) * 1.6; } }
    c.gr -= dt * .1; if (c.want < .2 && c.gr < -.6) { c.gr = .4 + Math.random(); c.wy = c.yaw + (Math.random() - .5) * 2; } if (c.want < .2 && c.gr < 0) { fx = sin(c.wy || c.yaw); fz = cos(c.wy || c.yaw); c.want = c.pen ? 0 : .7; }
    const e = c.want > .1 && hypot(fx, fz) > .05 ? wrap(atan2(fx, fz) - c.yaw) : 0, tr = clamp(e * 3, -2.3, 2.3) * clamp(.35 + c.v / 4, 0, 1); c.yaw += tr * dt; const tv = c.want * (abs(e) > 1.3 ? .5 : 1) * (1 - c.wet() * .4); c.v += clamp(tv - c.v, -6 * dt, 4.2 * dt); if (c.v < .05) c.v = 0;
    current(c, dt); c.x += sin(c.yaw) * c.v * dt; c.z += cos(c.yaw) * c.v * dt; c.collide(.55, false); ringFence(c, .5, was);
    for (const m of [me, her]) if (bump(m, c, 1.0 + .55 * c.s) > 3) { m.v *= .72; c.fear = 1; if (m === me) { moo(.6); toast('Внимавай, блъсна крава', 1300); } }
    for (const o of cows) if (o.i < c.i && !o.lost && abs(o.x - c.x) < 1.6) bump(c, o, .70 * (c.s + o.s));
    c.a.turn = damp(c.a.turn, tr * .5, 4, dt); c.a.graze = damp(c.a.graze, c.v < .1 && c.gr > 0 && dm > 9 ? 1 : 0, 1.8, dt); c.a.water = c.wet(); c.sk += dt; c.place(dt); const dc = hypot(c.x - camera.position.x, c.z - camera.position.z), ev = dc < 28 ? 1 : dc < 70 ? 2 : 4; c.a.setLod(dc < (mobile ? 14 : 34) ? 0 : 1); if ((G.f + c.i) % ev === 0) { c.a.update(min(c.sk, .1), c.v / c.s); c.sk = 0; if (dc < 45) steps(c, clamp(1 - dm / 26) * .3); }
  }
  if (Math.random() < dt * .16) moo(.35); if (!G.won && G.n >= alive()) end(true);
}
function cam(dt) {
  const v = clamp(me.v / 13), por = camera.aspect < .8 ? 1.35 : 1; camYaw += wrap(me.yaw - camYaw) * (1 - Math.exp(-(G.state === 'play' ? 3.2 : 1) * dt)); const y = G.state === 'menu' ? me.yaw + 2.75 + sin(G.clock * .12) * .22 : camYaw + input.orbit, D = (G.state === 'menu' ? (camera.aspect < 1 ? 7.5 : 6.6) : lerp(6.3, 7.6, v)) * por, hgt = G.state === 'menu' ? 1.7 : 2.55 + input.tilt * 5, off = G.state === 'menu' ? 0 : .75;
  const p = w1.set(me.x - sin(y) * D - cos(y) * off, me.y + hgt + me.air * .4, me.z - cos(y) * D + sin(y) * off); p.y = max(p.y, height(p.x, p.z) + .7); const k = 1 - Math.exp(-11 * dt); camP.x = lerp(camP.x, p.x, G.state === 'menu' ? k * .3 : k); camP.z = lerp(camP.z, p.z, G.state === 'menu' ? k * .3 : k); camP.y = damp(camP.y, p.y, 6, dt); const sh = v * v * .018; camera.position.copy(camP); camera.position.y += sin(me.a.phase * 2 * PI) * sh;
  camL.set(me.x + sin(me.yaw) * v * 2.2 - cos(y) * off, me.y + 2.0 + me.air * .5, me.z + cos(me.yaw) * v * 2.2 + sin(y) * off); camera.lookAt(camL); camera.fov = damp(camera.fov, 52 + v * v * 15, 3, dt); camera.updateProjectionMatrix();
}

// ------------------------------------------------------------------ interface
let tt = 0; function toast(s, ms = 2600) { const e = $('#toast'); e.textContent = s; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), ms); }
const fmt = t => `${t / 60 | 0}:${String(t % 60 | 0).padStart(2, '0')}`; const mm = $('#map'), mc = mm.getContext('2d'); let hudT = 0;
function hud(dt) {
  if ((hudT -= dt) > 0) return; hudT = .1; const O = G.stage === 1 ? ['Съберете стадото', cen.g + G.n, alive()] : G.stage === 2 ? ['Преведете стадото през брода', G.cross, alive()] : G.stage === 3 ? ['Прогонете вълците', G.wolfGone, 3] : ['Вкарайте стадото в корала', G.n, alive()]; $('#step').textContent = `Задача ${G.stage} от 4`; $('#goal').textContent = O[0]; $('#n').textContent = `${O[1]} / ${O[2]}`; $('#pb i').style.width = clamp(O[1] / O[2]) * 100 + '%'; $('#lost').textContent = G.lost ? `Загубени ${G.lost} (най-много ${MAXLOST})` : ''; marker(); $('#time').textContent = fmt(G.t); $('#st i').style.width = G.stam * 100 + '%'; document.body.classList.toggle('roped', !!G.rope);
  const W = mm.width, H = mm.height, X = x => (x + 140) / 280 * W, Z = z => H - (570 - z) / 650 * H; const zf = z => (z + 80) / 650 * H; mc.clearRect(0, 0, W, H); mc.strokeStyle = 'rgba(120,175,210,.9)'; mc.lineWidth = 5; mc.beginPath(); for (let x = -140; x <= 140; x += 10) mc.lineTo(X(x), zf(RIVER(x))); mc.stroke(); mc.strokeStyle = '#f0c987'; mc.lineWidth = 2.5; mc.beginPath(); mc.arc(X(0), zf(0), 10, PI * .5 + .5, PI * 2.5 - .5); mc.stroke();
  for (const w of wolves) if (w.on) { mc.fillStyle = '#ff3a2a'; mc.fillRect(X(w.x) - 4, zf(w.z) - 4, 8, 8); } for (const c of cows) { if (c.lost) continue; mc.fillStyle = c.bolt > 0 ? '#ff5b3a' : c.pen ? '#8fbf6a' : '#fff4df'; mc.beginPath(); mc.arc(X(c.x), zf(c.z), c.bolt > 0 ? 4 : 2.6, 0, 7); mc.fill(); } for (const [m, col] of [[her, '#e58fb0'], [me, '#ffb52e']]) { mc.save(); mc.translate(X(m.x), zf(m.z)); mc.rotate(-m.yaw); mc.fillStyle = col; mc.beginPath(); mc.moveTo(0, 9); mc.lineTo(5.5, -6); mc.lineTo(-5.5, -6); mc.fill(); mc.restore(); }
  const say = (k, c, s) => { if (c && !G.won && !G.msgs[k]) { G.msgs[k] = 1; toast(s, 4600); } }; say('a', G.t > 1.5, 'Боби: „Аз поемам едната група, ти другата.“'); say('w', G.stage === 2 && cen.z < 275, 'Извън знамената течението ги влачи. Минете между тях'); if (cen.z < 415) G.moved = true;
}

const mk = V(); function marker() { // arrow to what matters now
  let t = null, y = 2.4, l = ''; if (G.stage === 1) { let b = 1e9; for (const c of cows) if (!c.pen && !c.lost && hypot(c.x - cen.x, c.z - cen.z) > 46) { const d = hypot(c.x - me.x, c.z - me.z); if (d < b) { b = d; t = c; } } l = 'крави'; if (!t && cen.g) t = cen; } else if (G.stage === 2) { t = { x: 0, z: RIVER(0) }; y = 5; l = 'брод'; } else if (G.stage === 3) { let b = 1e9; for (const w of wolves) if (w.on) { const d = hypot(w.x - me.x, w.z - me.z); if (d < b) { b = d; t = w; } } y = 1.6; l = 'вълк'; } else { t = { x: 0, z: PEN.r }; y = 7; l = 'корал'; }
  const e = $('#mark'); if (!t || G.won) { e.style.opacity = 0; return; } const d = hypot(t.x - me.x, t.z - me.z); mk.set(t.x, height(t.x, t.z) + y, t.z).project(camera); let x = mk.x, v = mk.y; const back = mk.z > 1; if (back) { x = -x; v = -.8; } const off = back || abs(x) > .9 || abs(v) > .8; if (back) x = x > 0 ? .9 : -.9; { const mx = 1 - 130 / innerWidth; x = clamp(x, -mx, mx); } v = clamp(v, -.55, .62); e.style.opacity = d < 14 && G.stage !== 3 ? 0 : 1; e.style.transform = `translate(${(x * .5 + .5) * innerWidth}px,${(.5 - v * .5) * innerHeight}px)`; e.dataset.w = G.stage === 3 ? 1 : 0; e.firstChild.style.transform = `rotate(${off ? (x > 0 ? -90 : 90) : 0}deg)`; e.lastChild.textContent = `${l} ${d | 0} м`;
}
const KEYS = { keys: [['W A S D', 'яздене'], ['Shift', 'галоп'], ['Space', 'скок'], ['E', 'ласо'], ['F', 'подсвирване'], ['H', 'шапка'], ['Мишка', 'оглеждане'], ['M', 'звук']], touch: [['Ляв палец', 'яздене'], ['Десен палец', 'оглеждане'], ['Бутоните', 'галоп, скок, ласо, подсвирване']], pad: [['Ляв стик', 'яздене'], ['R1 / RT', 'галоп'], ['A', 'скок'], ['X', 'ласо'], ['B', 'подсвирване'], ['Y', 'шапка']] };
const help = m => { $('#keys').innerHTML = KEYS[m].map(([a, b]) => `<div><kbd>${a}</kbd><span>${b}</span></div>`).join(''); $('#dev').textContent = { keys: 'Управление с клавиатура и мишка', touch: 'Управление с докосване', pad: 'Управление с джойстик' }[m]; }; onMode(help); help(input.mode);
const show = s => { G.state = s; document.body.dataset.state = s; pauseAudio(s === 'pause'); };
function play() { startAudio(); if (G.state !== 'pause') reset(); show('play'); $('#go').blur(); for (const k in input.hit) input.hit[k] = false; if (input.mode === 'touch' && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => { })).catch(() => { }); }
function menu(t, s, b) { $('#title').textContent = t; $('#sub').textContent = s; $('#go').textContent = b; }
function end(ok) {
  if (G.won) return; G.won = true; if (ok) fanfare(); const key = 'herd-best-3', b = +(localStorage.getItem(key) || 0), rec = ok && (!b || G.t < b); if (rec) localStorage.setItem(key, G.t); const s = !ok ? 0 : G.lost === 0 && G.t < 420 ? 3 : G.lost <= MAXLOST / 2 ? 2 : 1; toast(ok ? 'Боби: „Браво, Зори! Всички са у дома.“' : 'Вълците разпръснаха стадото', 3500);
  setTimeout(() => { menu(ok ? 'Стадото е у дома' : 'Опитай пак', ok ? `${'★'.repeat(s)}${'☆'.repeat(3 - s)}  Прибрани ${G.n} от ${TOTAL}, време ${fmt(G.t)}. ${s === 3 ? 'По-добре не може.' : 'За три звезди: без загубени и под 7 минути.'}` : `Загубени са повече от ${MAXLOST}. Стой до телетата и препускай срещу вълците.`, 'Играй пак'); show('won'); }, 3600);
}
$('#go').onclick = play; $('#pause').onclick = () => press('pause'); $('#mute').onclick = () => press('mute'); addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'play') press('pause'); });

// ------------------------------------------------------------------ loop
let last = 0, ft = 0, fc = 0; G.f = 0; G.clock = 0; reset();
G.sim = dt => { G.f++; G.clock += dt; poll(dt); if (take('pause')) { if (G.state === 'play') { menu('Пауза', 'Стадото те чака.', 'Продължи'); show('pause'); } else if (G.state === 'pause') play(); } if (take('mute')) $('#mute').classList.toggle('off', !toggleAudio()); if (take('start') && G.state !== 'play') play(); if (G.state === 'pause') return;
  if (G.state === 'play') { if (!G.won) G.t += dt; herdInfo(); player(dt); partner(dt); herd(dt); pack(dt); if (!G.won) stages(); } else { herdInfo(); drive(me, 0, 0, dt); he.update(dt, me.a, 0); drive(her, 0, 0, dt); she.update(dt, her.a, 0); if (G.state === 'menu') herd(dt); }
  scene.updateMatrixWorld(); ropeTick(dt); hair.update(dt, me.yaw, me.v); if (G.shout > 0) he.armT = 1; partTick(dt); blobs(); cam(dt); audioTick(me.v, clamp(me.v / 12)); };
G.draw = () => { world.update(G.dt || .016, camera.position, me.o.position); pU.h.value = innerHeight * pr * .9; composer ? composer.render() : renderer.render(scene, camera); };
function frame(t) { requestAnimationFrame(frame); if (G.manual) return; const r = (t - last) / 1000; last = t; const dt = G.dt = clamp(r, .001, .05); G.sim(dt); if (G.state === 'pause') return; G.draw(); if (G.state === 'play') hud(dt);
  ft += r; if (++fc === 60) { const fps = 60 / ft; ft = fc = 0; if (fps < 42 && pr > .7) { pr = max(.7, pr * .85); world.grass.geometry.instanceCount = max(3000, world.grass.geometry.instanceCount * .8 | 0); resize(); } else if (fps > 58 && pr < min(devicePixelRatio, Q.pr) - .05 && G.clock > 20) { pr = min(devicePixelRatio, Q.pr, pr * 1.06); resize(); } G.fps = fps; } }
G.hud = hud; G.play = play; G.camera = camera; G.renderer = renderer; G.hat = hat; G.height = height; G.cen = cen; G.wolves = wolves; G.scene = scene; resize(); document.body.dataset.state = 'menu'; requestAnimationFrame(frame); G.ready = 1;

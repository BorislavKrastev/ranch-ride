import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Quadruped, Rider, clamp, lerp, damp, sstep } from './rigs.js';
import { buildWorld, height, obstacles, PEN, BOUND, RIVER, WATER, rnd } from './world.js';
import { input, initInput, poll, take, press, onMode } from './input.js';
import { startAudio, toggleAudio, pauseAudio, hoof, moo, whistle, swish, fanfare, audioTick } from './audio.js';
const $ = s => document.querySelector(s), { sin, cos, hypot, atan2, max, min, abs, PI } = Math, V = (x, y, z) => new THREE.Vector3(x, y, z);
const wrap = a => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };
const canvas = $('#c'); initInput(canvas);
const qs = new URLSearchParams(location.search), mobile = qs.get('q') === 'low' || (qs.get('q') !== 'high' && input.mode === 'touch');
const Q = mobile ? { mobile, shadow: 1024, grass: 13000, trees: 300, pr: 1.5, cows: 18 } : { mobile, shadow: 2048, grass: 64000, trees: 720, pr: 1.75, cows: 24 };
const fail = m => { $('#loadtxt').textContent = m; $('#bar').style.display = 'none'; };
let renderer; try { renderer = new THREE.WebGLRenderer({ canvas, antialias: mobile, powerPreference: 'high-performance' }); } catch (e) { fail('Браузърът не поддържа 3D графика (WebGL 2). Опитай с Chrome, Edge, Firefox или Safari.'); throw e; }
let pr = min(devicePixelRatio || 1, Q.pr); renderer.setPixelRatio(pr); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .92;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, .15, 2600); let composer = null;
if (!mobile) { composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })); composer.addPass(new RenderPass(scene, camera)); composer.addPass(new UnrealBloomPass(new THREE.Vector2(4, 4), .22, .7, .95)); composer.addPass(new OutputPass()); }
function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(pr); renderer.setSize(w, h, false); if (composer) { composer.setPixelRatio(pr); composer.setSize(w, h); } camera.aspect = w / h; camera.updateProjectionMatrix(); } addEventListener('resize', resize);

// ------------------------------------------------------------------ load
const gl = new GLTFLoader(), tl = new THREE.TextureLoader(), A = {}; const M = ['horse', 'man', 'girl', 'cow_red', 'cow_black', 'cow_heref', 'hat', 'pine', 'barn', 'mill', 'cabin'], T = ['grass', 'dirt', 'rock', 'horse_black']; let done = 0;
const step = p => p.then(r => { done++; $('#bar i').style.width = done / (M.length + T.length) * 100 + '%'; return r; });
try { await Promise.all([...M.map(n => step(gl.loadAsync(`models/${n}.glb`)).then(g => A[n] = g)), ...T.map(n => step(tl.loadAsync(`tex/${n}.webp`)).then(t => A[n] = t))]); } catch (e) { fail('Зареждането не успя. Провери интернет връзката и презареди страницата.'); throw e; }
const world = buildWorld(scene, renderer, { grass: A.grass, dirt: A.dirt, rock: A.rock }, A, Q);

// ------------------------------------------------------------------ actors
class Mount {
  constructor(gltf, kind, x, z, yaw) { this.a = new Quadruped(gltf, kind); this.o = new THREE.Group(); this.o.rotation.order = 'YXZ'; this.o.add(this.a.obj); scene.add(this.o); this.x = x; this.z = z; this.y = height(x, z); this.yaw = yaw; this.v = 0; this.jt = 0; this.air = 0; this.kind = kind; this.acc = 0; this.skip = 0; this.sk = 0; this.rate = 0; this.pitch = 0; }
  wet() { return clamp((WATER - height(this.x, this.z)) / 1.2); }
  place(dt) {
    const s = sin(this.yaw), c = cos(this.yaw), L = this.kind === 'horse' ? .85 : .7, hf = height(this.x + s * L, this.z + c * L), hb = height(this.x - s * L, this.z - c * L), g = (hf + hb) / 2; this.y = damp(this.y, g, 18, dt); this.pitch = damp(this.pitch, atan2(hb - hf, 2 * L), 8, dt);
    if (this.jt > 0) { this.jt -= dt; const k = clamp(1 - this.jt / .78); this.air = 4 * k * (1 - k) * 1.15; this.a.hop = sin(PI * k); this.a.pitchAdd = cos(PI * k) * .30; } else { this.air = damp(this.air, 0, 20, dt); this.a.hop = 0; this.a.pitchAdd = damp(this.a.pitchAdd, 0, 9, dt); }
    this.o.position.set(this.x, this.y + this.air, this.z); this.o.rotation.set(this.pitch, this.yaw, 0);
  }
  collide(rad, jumpable) { for (const o of near(this.x, this.z)) { if (o.low && (jumpable && this.air > .35)) continue; const dx = this.x - o.x, dz = this.z - o.z, d = hypot(dx, dz), R = o.r + rad; if (d < R && d > .001) { this.x += dx / d * (R - d); this.z += dz / d * (R - d); const into = -(dx * sin(this.yaw) + dz * cos(this.yaw)) / d; if (into > .5) this.v *= 1 - into * .25; return o; } } return null; }
}
// obstacle grid
const GS = 14, cells = new Map(), ck = (i, j) => i * 4096 + j; for (const o of obstacles) { const i = Math.floor(o.x / GS), j = Math.floor(o.z / GS); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const k = ck(i + a + 512, j + b + 512); cells.has(k) ? cells.get(k).push(o) : cells.set(k, [o]); } } const NONE = []; const near = (x, z) => cells.get(ck(Math.floor(x / GS) + 512, Math.floor(z / GS) + 512)) || NONE;
const inGate = (x, z) => z > 0 && abs(x) < PEN.gate - .4;
function ringFence(m, rad, was) { const r = hypot(m.x, m.z); if (abs(r - PEN.r) > rad + .6 || inGate(m.x, m.z)) return; const t = was < PEN.r ? PEN.r - rad - .4 : PEN.r + rad + .4, k = t / (r || 1); if ((was < PEN.r) !== (r < t)) { m.x *= k; m.z *= k; m.v *= .9; } }
const seat = (m, gltf, dy) => { const r = new Rider(gltf); r.obj.position.set(0, .62 + dy, -.2).sub(V(0, m.a.J.body[1], m.a.J.body[2])); m.a.b.body.add(r.obj); return r; };

// soft contact shadow under every animal
const blob = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 2, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,.62)'); r.addColorStop(.55, 'rgba(0,0,0,.34)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 32); m.frustumCulled = false; m.renderOrder = 1; scene.add(m); return m; })(), bm = new THREE.Object3D(); bm.rotation.order = 'YXZ';
function blobs() { let i = 0; for (const m of [me, her, ...cows]) { const h = m.kind === 'horse', k = 1 - clamp(m.air) * .5; bm.position.set(m.x, m.y + .05, m.z); bm.rotation.set(m.pitch, m.yaw, 0); bm.scale.set((h ? 1.15 : 1.35) * k, 1, (h ? 2.7 : 2.4) * k).multiplyScalar(m.wet() > .1 ? 0 : 1); bm.updateMatrix(); blob.setMatrixAt(i++, bm.matrix); } blob.count = i; blob.instanceMatrix.needsUpdate = true; }
const START = { x: 6, z: 520 };
const me = new Mount(A.horse, 'horse', START.x, START.z, PI), her = new Mount(A.horse, 'horse', START.x + 4.5, START.z + 1, PI);
her.a.lods.forEach(m => { m.material = m.material.clone(); const t = A.horse_black; t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; m.material.map = t; });
const he = seat(me, A.man, 0), she = seat(her, A.girl, .02); const mats = new Set(); scene.traverse(o => o.isSkinnedMesh && mats.add(o.material)); mats.forEach(m => { m.roughness = .82; m.envMapIntensity = 1.1; });
const hat = A.hat.scene; hat.traverse(o => { if (o.isMesh) o.castShadow = true; }); hat.scale.setScalar(.205); hat.position.set(0, .165, -.005); hat.rotation.x = -.06; he.b.head.add(hat); hat.visible = false;
const cows = []; const CK = ['cow_black', 'cow_red', 'cow_heref'];
for (let i = 0; i < Q.cows; i++) { const m = new Mount(A[CK[i % 3]], 'cow', 0, 0, 0); m.s = .9 + rnd() * .2; m.a.obj.scale.setScalar(m.s); m.i = i; cows.push(m); }
function reset() {
  Object.assign(me, START, { yaw: PI, v: 0, jt: 0 }); Object.assign(her, { x: START.x - 3.4, z: START.z + .6, yaw: PI, v: 0 });
  cows.forEach((c, i) => { const far = i % 6 === 5, a = i * 2.4, r = far ? 55 + rnd() * 20 : 6 + 3.6 * Math.sqrt(i) * 1.5; c.x = clamp(-8 + cos(a) * r, -95, 95); c.z = clamp(440 + sin(a) * r * .8, 330, 505); c.yaw = rnd() * 6.28; c.v = 0; c.fear = 0; c.pen = false; c.rope = false; c.bolt = 0; c.gr = rnd(); c.wx = 0; c.wz = 0; c.y = height(c.x, c.z); });
  G.t = 0; G.stam = 1; G.rope = null; G.cool = 0; G.boltT = 38; G.n = 0; G.won = false; G.msgs = {}; camYaw = PI; camP.set(START.x, me.y + 4, START.z + 9);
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
  else { const c = R.c; c.a.b.neck1.getWorldPosition(w1); c.a.b.neck2.getWorldPosition(n2); const ax = n2.clone().sub(w1).normalize(), sd = V(cos(c.yaw), 0, -sin(c.yaw)), up = ax.clone().cross(sd).normalize(); if (up.y < 0) up.negate(); const nc = w1.clone().lerp(n2, .75).addScaledVector(up, -.06); w1.copy(nc).addScaledVector(up, .36); if (R.st === 'fly') { R.t += dt / .42; const k = min(1, R.t); w1.lerpVectors(hand, w1, k); w1.y += sin(PI * k) * 1.4; if (k >= 1) { const d = hypot(c.x - me.x, c.z - me.z); if (d < 17) { R.st = 'on'; R.t = 0; c.rope = true; c.bolt = 0; toast('Хвана я! Води я към стадото'); moo(.8); } else { G.rope = null; toast('Пропусна. Приближи се още'); return; } } } else he.armT = 0;
    const p = [], sag = R.st === 'on' ? max(0, 8 - hand.distanceTo(w1)) * .12 : .1; for (let i = 0; i <= 8; i++) { const k = i / 8, q = hand.clone().lerp(w1, k); q.y -= sin(PI * k) * sag; p.push(q); } if (R.st === 'on') for (let i = 1; i <= 14; i++) { const a = i / 14 * 2 * PI; p.push(nc.clone().addScaledVector(sd, sin(a) * .31).addScaledVector(up, cos(a) * .36)); } setRope(p); }
  const P = rein.geometry.attributes.position; let k = 0; for (const [m, r] of [[me, he], [her, she]]) for (const s of [1, -1]) { m.a.b.head.localToWorld(bit.set(s * .075, -.23, .20)); r.b.haL.getWorldPosition(w1); P.setXYZ(k++, bit.x, bit.y, bit.z); P.setXYZ(k++, w1.x, w1.y, w1.z); } P.needsUpdate = true;
}
function lasso() {
  if (G.rope) { if (G.rope.c) G.rope.c.rope = false; G.rope = null; return; } let b = null, bs = 1e9; for (const c of cows) { if (c.pen) continue; const dx = c.x - me.x, dz = c.z - me.z, d = hypot(dx, dz), a = abs(wrap(atan2(dx, dz) - me.yaw)); const s = d + a * 6 - (c.bolt > 0 ? 6 : 0); if (d < 15 && a < 1.5 && s < bs) { bs = s; b = c; } }
  if (!b) return toast('Няма крава наблизо. Приближи се отзад'); G.rope = { st: 'swing', t: 0, c: b }; swish(.25);
}

// ------------------------------------------------------------------ simulation
const G = window.G = { state: 'menu', t: 0, me, her, cows, input, press }; let camYaw = PI; const camP = V(0, 5, 0), camL = V();
function drive(m, turn, tv, dt, acc = 5) {
  const was = hypot(m.x, m.z), wet = m.wet(), slope = (height(m.x + sin(m.yaw) * 2, m.z + cos(m.yaw) * 2) - height(m.x, m.z)) / 2; tv *= 1 - wet * .42; if (tv > 0) tv *= clamp(1 - slope * 1.1, .35, 1.1);
  const o = m.v; m.v += clamp(tv - m.v, -acc * 1.7 * dt, acc * dt); m.acc = damp(m.acc, (m.v - o) / dt, 6, dt); m.a.water = wet;
  const tr = m.jt > 0 ? .25 : lerp(1.7, .85, clamp(abs(m.v) / 13)); m.yaw += turn * tr * dt * (abs(m.v) < .3 ? .8 : 1); m.a.turn = damp(m.a.turn, turn * clamp(.35 + m.v / 9), 5, dt); m.x += sin(m.yaw) * m.v * dt; m.z += cos(m.yaw) * m.v * dt;
  m.x = clamp(m.x, -BOUND.x, BOUND.x); m.z = clamp(m.z, BOUND.z0, BOUND.z1); const hit = m.collide(.55, true); ringFence(m, .6, was); m.place(dt); m.a.update(dt, max(0, m.v < 0 ? -m.v : m.v)); return hit;
}
function player(dt) {
  const run = input.sprint && input.gas > 0 && G.stam > .02; let tv = input.gas > 0 ? (run ? 13.2 : lerp(1.4, 8.2, input.gas)) : input.gas < -.2 ? (me.v > .5 ? 0 : -1.1) : 0; if (input.gas === 0 && me.v > 1) tv = me.v * .9; if (G.rope && G.rope.st === 'on') tv = min(tv, 6.5);
  G.stam = clamp(G.stam + dt * (run && me.v > 8 ? -.075 : me.v < 5 ? .14 : .06)); const hit = drive(me, input.turn, tv, dt, input.gas < 0 ? 8 : 5.5);
  if (take('jump') && me.jt <= 0 && me.v > 2.5) { me.jt = .78; swish(.15); } if (hit && hit.low && me.jt <= 0) toast('Прескочи дънера'); he.update(dt, me.a, me.acc); steps(me, 1);
  if (take('shout') && G.cool <= 0) { G.cool = 3.2; whistle(); G.shout = .9; he.armT = 1; for (const c of cows) { const d = hypot(c.x - me.x, c.z - me.z); if (d < 34 && !c.pen) c.fear = min(1, c.fear + .75 * (1 - d / 40)); } } G.cool -= dt; G.shout = max(0, (G.shout || 0) - dt);
  if (take('lasso')) lasso(); if (take('hat')) { hat.visible = !hat.visible; }
}
const cen = { x: 0, z: 0, r: 0 };
function herdInfo() { let x = 0, z = 0, n = 0; for (const c of cows) if (!c.pen) { x += c.x; z += c.z; n++; } if (n) { cen.x = x / n; cen.z = z / n; } let r = 0; for (const c of cows) if (!c.pen) r += hypot(c.x - cen.x, c.z - cen.z); cen.r = n ? r / n : 0; cen.n = n; }
function partner(dt) { // she covers the flank you leave open and fetches strays
  let tx, tz, sp = 0; if (!cen.n) { tx = me.x + 4; tz = me.z + 3; }
  else { const gx = 0, gz = cen.z > 60 ? 45 : 0, L = hypot(cen.x - gx, cen.z - gz) || 1, bx = (cen.x - gx) / L, bz = (cen.z - gz) / L, side = ((me.x - cen.x) * bz - (me.z - cen.z) * bx) > 0 ? -1 : 1; let s = null, sd = cen.r + 13; for (const c of cows) if (!c.pen && !c.rope) { const d = hypot(c.x - cen.x, c.z - cen.z), pd = hypot(c.x - me.x, c.z - me.z); if (d > sd && pd > 16) { sd = d; s = c; } }
    if (s) { const ax = s.x - cen.x, az = s.z - cen.z, l = hypot(ax, az) || 1; tx = s.x + ax / l * 9; tz = s.z + az / l * 9; } else { const R = cen.r + 9 + (G.moved ? 0 : 8); tx = cen.x + bx * R + bz * side * R * .55; tz = cen.z + bz * R - bx * side * R * .55; } }
  let dx = tx - her.x, dz = tz - her.z; const d = hypot(dx, dz); if (d > 4) sp = clamp(d * .55, 1.5, 11.5); else sp = min(her.v, 1); for (const c of cows) { const ex = her.x - c.x, ez = her.z - c.z, q = hypot(ex, ez); if (q < 5) { dx += ex / q * (5 - q) * 3; dz += ez / q * (5 - q) * 3; } } { const ex = her.x - me.x, ez = her.z - me.z, q = hypot(ex, ez); if (q < 4) { dx += ex / q * 8; dz += ez / q * 8; } }
  for (const o of near(her.x + sin(her.yaw) * 5, her.z + cos(her.yaw) * 5)) { const ex = her.x + sin(her.yaw) * 4 - o.x, ez = her.z + cos(her.yaw) * 4 - o.z, q = hypot(ex, ez); if (q < o.r + 2.2) { if (o.low && her.v > 4 && her.jt <= 0) her.jt = .78; else if (!o.low) { dx += ex / q * 14; dz += ez / q * 14; } } }
  const e = wrap(atan2(dx, dz) - her.yaw); drive(her, d > 2 ? clamp(e * 2, -1.4, 1.4) : 0, sp * (abs(e) > 1.4 ? .45 : 1), dt, 5); she.look = damp(she.look, clamp(wrap(atan2(me.x - her.x, me.z - her.z) - her.yaw) * .3, -.5, .5) * (her.v < 3 ? 1 : 0), 3, dt); she.update(dt, her.a, her.acc); steps(her, clamp(1 - hypot(her.x - me.x, her.z - me.z) / 30) * .5);
}
function herd(dt) {
  G.boltT -= dt; if (G.boltT < 0 && cen.n > 3 && cen.z > 70) { G.boltT = 34 + Math.random() * 22; const L = cows.filter(c => !c.pen && !c.rope), c = L[Math.random() * L.length | 0]; if (c) { c.bolt = 5.5; c.by = atan2(c.x - cen.x || .1, .2 + Math.random()); moo(.9); toast('Една крава избяга! Настигни я или хвърли ласо'); } }
  for (const c of cows) {
    const dm = hypot(c.x - me.x, c.z - me.z), dh = hypot(c.x - her.x, c.z - her.z), was = hypot(c.x, c.z); let fx = 0, fz = 0, thr = 0;
    if (c.pen) { const r = was; c.fear = 0; if (r > 15) { fx = -c.x / r; fz = -c.z / r; } let sx = 0, sz = 0; for (const o of cows) if (o !== c) { const dx = c.x - o.x, dz = c.z - o.z, d = hypot(dx, dz); if (d < 3 && d > .01) { sx += dx / d * (3 - d); sz += dz / d * (3 - d); } } fx += sx; fz += sz; c.want = r > 15 ? 2.4 : hypot(sx, sz) > .8 ? 1 : 0; }
    else {
      for (const [m, d, R, k] of [[me, dm, 26, 1], [her, dh, 18, .75]]) if (d < R && !c.rope) { const w = (1 - d / R), p = (w * w * 3 + w * .8) * k; fx += (c.x - m.x) / d * p; fz += (c.z - m.z) / d * p; thr = max(thr, Math.sqrt(w) * (.62 + clamp(m.v / 10) * .5) * k); }
      let ax = 0, az = 0, n = 0, sx = 0, sz = 0; for (const o of cows) if (o !== c && !o.pen) { const dx = c.x - o.x, dz = c.z - o.z, d = hypot(dx, dz) || .01; if (d < 3.1) { sx += dx / d * (3.1 - d); sz += dz / d * (3.1 - d); } if (d < 24) { ax += sin(o.yaw) * o.v; az += cos(o.yaw) * o.v; n++; if (d < 10 && o.fear > c.fear + .15) c.fear += dt * .35; } }
      c.fear = thr > c.fear ? damp(c.fear, min(1, thr), 3.5, dt) : max(0, c.fear - dt * .085); fx += sx * 1.5; fz += sz * 1.5; if (n) { const l = max(4, hypot(ax, az)); fx += ax / l * .55; fz += az / l * .55; }
      const cx = cen.x - c.x, cz = cen.z - c.z, cd = hypot(cx, cz) || 1, co = clamp((cd - 5) / 26) * (.25 + c.fear * 1.0); fx += cx / cd * co; fz += cz / cd * co;
      const wing = c.z < 38 ? lerp(8, 17, clamp((c.z - 22) / 16)) : c.z < 60 ? lerp(17, 34, (c.z - 38) / 22) : lerp(34, 52, (c.z - 60) / 20);
      if (!c.rope && was > PEN.r && c.z < 82 && (c.z < 21 || abs(c.x) > wing + .5)) { // missed the gate: walk back around the fence to the mouth of the funnel
        const s = c.x < 0 ? -1 : 1, tx = c.z < 70 ? s * 62 : s * 40, tz = c.z < 70 ? (abs(c.x) > 50 ? 84 : c.z + 8) : 92, l = hypot(tx - c.x, tz - c.z) || 1; fx = fx * .35 + (tx - c.x) / l * 2.2; fz = fz * .35 + (tz - c.z) / l * 2.2; c.fear = max(c.fear, .36); }
      else if (c.z < 75 && c.z > -5 && abs(c.x) < 48) { const tx = -c.x, tz = (c.z > 26 ? 18 : 0) - c.z, l = hypot(tx, tz) || 1, k = .5 + c.fear * 1.1; fx += tx / l * k; fz += tz / l * k; c.fear = max(c.fear, .22); }
      c.want = c.fear < .10 ? 0 : lerp(1.2, 8.8, clamp((c.fear - .10) / .8)); if (c.bolt > 0) { c.bolt -= dt; fx = sin(c.by) * 3 + sx; fz = cos(c.by) * 3 + sz; c.want = 8; c.fear = .6; }
      if (c.rope) { const dx = me.x - c.x, dz = me.z - c.z; fx = dx / dm + sx; fz = dz / dm + sz; c.want = dm > 5 ? clamp((dm - 4) * 1.1, 0, 8) : 0; if (dm > 12) { c.x += dx / dm * (dm - 12); c.z += dz / dm * (dm - 12); me.v *= 1 - dt * 1.5; } c.fear = .15; }
      if (c.x > 100) fx -= (c.x - 100) * .14; if (c.x < -100) fx += (-100 - c.x) * .14; if (c.z > 525) fz -= (c.z - 525) * .14; if (c.z < -50) fz += 2;
      if (was < 19.5) { c.pen = true; if (c.rope) { c.rope = false; G.rope = null; } G.n++; moo(.6); if (G.n < cows.length) toast(`${G.n} от ${cows.length} в корала`, 1100); }
    }
    for (const o of near(c.x + sin(c.yaw) * 2, c.z + cos(c.yaw) * 2)) { const dx = c.x + sin(c.yaw) * 1.6 - o.x, dz = c.z + cos(c.yaw) * 1.6 - o.z, d = hypot(dx, dz), R = o.r + 2; if (d < R && d > .01) { fx += dx / d * (R - d) * 1.6; fz += dz / d * (R - d) * 1.6; } }
    c.gr -= dt * .1; if (c.want < .2 && c.gr < -.6) { c.gr = .4 + Math.random(); c.wy = c.yaw + (Math.random() - .5) * 2; } if (c.want < .2 && c.gr < 0) { fx = sin(c.wy || c.yaw); fz = cos(c.wy || c.yaw); c.want = c.pen ? 0 : .7; }
    const e = c.want > .1 && hypot(fx, fz) > .05 ? wrap(atan2(fx, fz) - c.yaw) : 0, tr = clamp(e * 3, -2.3, 2.3) * clamp(.35 + c.v / 4, 0, 1); c.yaw += tr * dt; const tv = c.want * (abs(e) > 1.3 ? .5 : 1) * (1 - c.wet() * .4); c.v += clamp(tv - c.v, -6 * dt, 4.2 * dt); if (c.v < .05) c.v = 0;
    c.x += sin(c.yaw) * c.v * dt; c.z += cos(c.yaw) * c.v * dt; c.collide(.55, false); ringFence(c, .5, was);
    for (const m of [me, her]) { const dx = c.x - m.x, dz = c.z - m.z, d = hypot(dx, dz); if (d < 1.5 && d > .01) { c.x += dx / d * (1.5 - d); c.z += dz / d * (1.5 - d); if (m.v > 3) m.v *= 1 - dt * 3; } }
    for (const o of cows) if (o.i < c.i) { const dx = c.x - o.x, dz = c.z - o.z, d = hypot(dx, dz); if (d < 1.35 && d > .01) { const k = (1.35 - d) / 2 / d; c.x += dx * k; c.z += dz * k; o.x -= dx * k; o.z -= dz * k; } }
    c.a.turn = damp(c.a.turn, tr * .5, 4, dt); c.a.graze = damp(c.a.graze, c.v < .1 && c.gr > 0 && dm > 9 ? 1 : 0, 1.8, dt); c.a.water = c.wet(); c.sk += dt; c.place(dt); const dc = hypot(c.x - camera.position.x, c.z - camera.position.z), ev = dc < 28 ? 1 : dc < 70 ? 2 : 4; c.a.setLod(dc < (mobile ? 14 : 34) ? 0 : 1); if ((G.f + c.i) % ev === 0) { c.a.update(min(c.sk, .1), c.v / c.s); c.sk = 0; if (dc < 45) steps(c, clamp(1 - dm / 26) * .3); }
  }
  if (Math.random() < dt * .16) moo(.35); if (!G.won && G.n === cows.length) win();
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
  if ((hudT -= dt) > 0) return; hudT = .1; $('#n').textContent = `${G.n} / ${cows.length}`; $('#time').textContent = fmt(G.t); $('#st i').style.width = G.stam * 100 + '%'; document.body.classList.toggle('roped', !!G.rope);
  const W = mm.width, H = mm.height, X = x => (x + 140) / 280 * W, Z = z => H - (570 - z) / 650 * H; const zf = z => (z + 80) / 650 * H; mc.clearRect(0, 0, W, H); mc.strokeStyle = 'rgba(120,175,210,.9)'; mc.lineWidth = 5; mc.beginPath(); for (let x = -140; x <= 140; x += 10) mc.lineTo(X(x), zf(RIVER(x))); mc.stroke(); mc.strokeStyle = '#f0c987'; mc.lineWidth = 2.5; mc.beginPath(); mc.arc(X(0), zf(0), 10, PI * .5 + .5, PI * 2.5 - .5); mc.stroke();
  for (const c of cows) { mc.fillStyle = c.bolt > 0 ? '#ff5b3a' : c.pen ? '#8fbf6a' : '#fff4df'; mc.beginPath(); mc.arc(X(c.x), zf(c.z), c.bolt > 0 ? 4 : 2.6, 0, 7); mc.fill(); } for (const [m, col] of [[her, '#e58fb0'], [me, '#ffb52e']]) { mc.save(); mc.translate(X(m.x), zf(m.z)); mc.rotate(-m.yaw); mc.fillStyle = col; mc.beginPath(); mc.moveTo(0, 9); mc.lineTo(5.5, -6); mc.lineTo(-5.5, -6); mc.fill(); mc.restore(); }
  const say = (k, c, s) => { if (c && !G.won && !G.msgs[k]) { G.msgs[k] = 1; toast(s, 4200); } }; say('a', G.t > 1.5, 'Заобиколи стадото и го подкарай към ранчото'); say('b', cen.z < 270 && G.t > 5, 'Реката е пред вас. Преведете ги през брода'); say('c', cen.z < 110 && G.t > 5, 'Коралът е наблизо. Насочи ги през портата'); if (cen.z < 415) G.moved = true;
}
const KEYS = { keys: [['W A S D', 'яздене'], ['Shift', 'галоп'], ['Space', 'скок'], ['E', 'ласо'], ['F', 'подсвирване'], ['H', 'шапка'], ['Мишка', 'оглеждане'], ['M', 'звук']], touch: [['Ляв палец', 'яздене'], ['Десен палец', 'оглеждане'], ['Бутоните', 'галоп, скок, ласо, подсвирване']], pad: [['Ляв стик', 'яздене'], ['R1 / RT', 'галоп'], ['A', 'скок'], ['X', 'ласо'], ['B', 'подсвирване'], ['Y', 'шапка']] };
const help = m => { $('#keys').innerHTML = KEYS[m].map(([a, b]) => `<div><kbd>${a}</kbd><span>${b}</span></div>`).join(''); $('#dev').textContent = { keys: 'Управление с клавиатура и мишка', touch: 'Управление с докосване', pad: 'Управление с джойстик' }[m]; }; onMode(help); help(input.mode);
const show = s => { G.state = s; document.body.dataset.state = s; pauseAudio(s === 'pause'); };
function play() { startAudio(); if (G.state !== 'pause') reset(); show('play'); $('#go').blur(); for (const k in input.hit) input.hit[k] = false; if (input.mode === 'touch' && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => { })).catch(() => { }); }
function menu(t, s, b) { $('#title').textContent = t; $('#sub').textContent = s; $('#go').textContent = b; }
function win() { G.won = true; fanfare(); const b = +(localStorage.getItem('herd-best') || 0), rec = !b || G.t < b; if (rec) localStorage.setItem('herd-best', G.t); const s = G.t < 210 ? 3 : G.t < 330 ? 2 : 1; toast('Цялото стадо е прибрано!', 3500); setTimeout(() => { menu('Стадото е у дома', `${'★'.repeat(s)}${'☆'.repeat(3 - s)}  Време ${fmt(G.t)}. ${rec ? 'Това е най-доброто ти време.' : 'Най-доброто ти време е ' + fmt(b) + '.'}`, 'Играй пак'); show('won'); }, 3600); }
$('#go').onclick = play; $('#pause').onclick = () => press('pause'); $('#mute').onclick = () => press('mute'); addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'play') press('pause'); });

// ------------------------------------------------------------------ loop
let last = 0, ft = 0, fc = 0; G.f = 0; G.clock = 0; reset();
G.sim = dt => { G.f++; G.clock += dt; poll(dt); if (take('pause')) { if (G.state === 'play') { menu('Пауза', 'Стадото те чака.', 'Продължи'); show('pause'); } else if (G.state === 'pause') play(); } if (take('mute')) $('#mute').classList.toggle('off', !toggleAudio()); if (take('start') && G.state !== 'play') play(); if (G.state === 'pause') return;
  if (G.state === 'play') { if (!G.won) G.t += dt; herdInfo(); player(dt); partner(dt); herd(dt); } else { herdInfo(); drive(me, 0, 0, dt); he.update(dt, me.a, 0); drive(her, 0, 0, dt); she.update(dt, her.a, 0); if (G.state === 'menu') herd(dt); }
  scene.updateMatrixWorld(); ropeTick(dt); if (G.shout > 0) he.armT = 1; partTick(dt); blobs(); cam(dt); audioTick(me.v, clamp(me.v / 12)); };
G.draw = () => { world.update(G.dt || .016, camera.position, me.o.position); pU.h.value = innerHeight * pr * .9; composer ? composer.render() : renderer.render(scene, camera); };
function frame(t) { requestAnimationFrame(frame); if (G.manual) return; const r = (t - last) / 1000; last = t; const dt = G.dt = clamp(r, .001, .05); G.sim(dt); if (G.state === 'pause') return; G.draw(); if (G.state === 'play') hud(dt);
  ft += r; if (++fc === 60) { const fps = 60 / ft; ft = fc = 0; if (fps < 42 && pr > .7) { pr = max(.7, pr * .85); world.grass.geometry.instanceCount = max(3000, world.grass.geometry.instanceCount * .8 | 0); resize(); } else if (fps > 58 && pr < min(devicePixelRatio, Q.pr) - .05 && G.clock > 20) { pr = min(devicePixelRatio, Q.pr, pr * 1.06); resize(); } G.fps = fps; } }
G.hud = hud; G.play = play; G.camera = camera; G.renderer = renderer; G.hat = hat; G.height = height; G.cen = cen; resize(); document.body.dataset.state = 'menu'; requestAnimationFrame(frame); G.ready = 1;

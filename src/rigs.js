import * as THREE from 'three';
import { clone as skClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
const { sin, cos, atan2, hypot, acos, min, max, PI, abs } = Math;
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const sstep = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const LEGS = [['H', 'L'], ['H', 'R'], ['F', 'L'], ['F', 'R']];
// gait rows: idle, walk, trot, gallop -> duty, freq, lift front, lift hind, bob, bobMul, pitch, nod, phases LH RH LF RF
const G = {
  duty: [1, .62, .44, .27], liftF: [0, .10, .17, .30], liftH: [0, .08, .13, .22], bob: [0, .012, .035, .065],
  pitch: [0, .012, .012, .062], nod: [0, .05, .02, .10], flex: [0, .02, .03, .13],
  ph: [[0, .5, .25, .75], [0, .5, .25, .75], [0, .5, .5, 1.0], [0, .13, .44, .57]],
};
const row = (r, g) => { const i = min(2, g | 0); return lerp(r[i], r[i + 1], g - i); };

export class Quadruped {
  constructor(gltf, kind) {
    this.kind = kind; this.obj = skClone(gltf.scene); this.b = {}; this.lods = [];
    this.obj.traverse(o => { if (o.isBone) this.b[o.name] = o; if (o.isSkinnedMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; this.lods.push(o); } });
    this.lods.sort((a, b) => a.name < b.name ? -1 : 1); this.setLod(0);
    const J = this.J = {}; const v = new THREE.Vector3(); this.obj.updateMatrixWorld(true);
    for (const k in this.b) { this.b[k].getWorldPosition(v); J[k] = [v.x, v.y, v.z]; }
    this.leg = LEGS.map(([t, s]) => {
      const n = [t + 'U' + s, t + 'L' + s, t + 'C' + s, t + 'H' + s], p = n.map(k => J[k]);
      const seg = [0, 1, 2].map(i => { const y = p[i + 1][1] - p[i][1], z = p[i + 1][2] - p[i][2]; return { l: hypot(y, z), a: atan2(z, y) }; });
      return { front: t === 'F', n: n.map(k => this.b[k]), p, seg, down: true };
    });
    this.phase = Math.random(); this.g = 0; this.graze = 0; this.time = Math.random() * 100; this.freqMul = kind === 'horse' ? 1 : 1.08;
    this.speed = 0; this.turn = 0; this.steps = []; this.look = 0; this.pitchAdd = 0; this.hop = 0; this.water = 0;
    this.body0 = this.b.body.position.clone(); this.bodyY = 0; this.bodyPitch = 0;
  }
  setLod(i) { i = min(i, this.lods.length - 1); if (i === this.lod) return; this.lod = i; this.lods.forEach((m, k) => m.visible = k === i); }
  // speed (m/s) -> gait 0..3
  static gaitFor(v, kind) { const a = kind === 'horse' ? [.15, 1.7, 4.2, 7] : [.12, 1.3, 3.0, 5.2]; if (v < a[0]) return 0; if (v < a[1]) return clamp((v - a[0]) / (a[1] - a[0]) * 1.6); if (v < a[2]) return 1 + sstep(a[1] + (a[2] - a[1]) * .25, a[2] * .8, v); return 2 + sstep(a[2], a[3], v); }
  update(dt, v) {
    const { b, J } = this; this.time += dt; const T = this.time; this.speed = v; this.steps.length = 0;
    const tg = Quadruped.gaitFor(v, this.kind); this.g = damp(this.g, tg, 4.5, dt); const g = this.g, mv = clamp(g);
    const sc = this.kind === 'horse' ? 1 : this.kind === 'wolf' ? .55 : .86;
    let f = (g < 1 ? .85 : g < 2 ? lerp(.98, 1.5, g - 1) : lerp(1.5, 1.95, g - 2)) * this.freqMul;
    if (v > 7) f += (v - 7) * .045; if (v < 1.6 && v > .1) f = clamp(v / 1.65, .35, 1) * .98 * this.freqMul;
    this.phase += dt * f * (mv > .02 ? 1 : 0); this.freq = f; const ph = this.phase, w = ph * 2 * PI;
    const duty = row(G.duty, max(g, 1)), a = min(v * duty / (2 * f), .50 * sc) * mv;
    const gal = clamp(g - 2), tro = 1 - abs(clamp(g, 1, 3) - 2), wal = 1 - abs(clamp(g, 0, 2) - 1);
    // --- trunk
    const bobA = row(G.bob, g) * sc;
    const bob = gal * bobA * cos(w - 4.1) + (tro * bobA + wal * .012) * cos(2 * w - 1.0) - .02 * mv - .045 * gal - .012 * (1 - mv);
    const breathe = sin(T * 1.7) * .004;
    const pitch = gal * row(G.pitch, g) * sin(w - 1.2) + (wal * .010) * sin(2 * w) + this.pitchAdd;
    const flex = row(G.flex, g) * sin(w + .5) * (gal + .15);
    this.bodyY = bob + breathe; this.bodyPitch = pitch;
    b.body.position.y = this.body0.y + bob + breathe; b.body.position.x = wal * mv * .012 * sin(w);
    b.body.rotation.set(-pitch, 0, wal * mv * .014 * sin(w) + tro * .008 * sin(w));
    b.hip.rotation.set(-flex, -this.turn * .10, 0); b.chest.rotation.set(flex * .45, this.turn * .10, 0);
    const pBody = -pitch, pHip = pBody - flex, pChest = pBody + flex * .45;
    // --- 2D FK of joints (y,z)
    const by = b.body.position.y, bz = J.body[2];
    const fk = (oy, oz, ang, j, par) => { const y = j[1] - par[1], z = j[2] - par[2]; return [oy + y * cos(ang) - z * sin(ang), oz + y * sin(ang) + z * cos(ang)]; };
    const hipP = fk(by, bz, pBody, J.hip, J.body), chP = fk(by, bz, pBody, J.chest, J.body);
    const P = G.ph, gi = min(2, max(g, 1) | 0), gt = max(g, 1) - gi;
    for (let i = 0; i < 4; i++) {
      const L = this.leg[i], par = L.front ? pChest : pHip, base = L.front ? fk(chP[0], chP[1], pChest, L.p[0], J.chest) : fk(hipP[0], hipP[1], pHip, L.p[0], J.hip);
      const off = lerp(P[gi][i], P[min(3, gi + 1)][i], gt); let u = (ph - off) % 1; if (u < 0) u += 1;
      const fy0 = L.p[3][1], fz0 = L.p[3][2] + (L.front ? .03 : .05) * gal; let fz, fy, sw = 0, roll = 0;
      if (u < duty || mv < .02) {
        const s = u / duty; fz = lerp(a, -a, s); fy = 0; roll = -sstep(.72, 1, s) * .75 * mv; fy += sstep(.75, 1, s) * .035 * mv;
        if (!L.down && mv > .3) { L.down = true; this.steps.push(i); }
      } else {
        L.down = false; const s = (u - duty) / (1 - duty); sw = sin(PI * s);
        const e = s * s * (3 - 2 * s); fz = lerp(-a, a, e) + sin(2 * PI * s) * -.05 * mv - (L.front ? 0 : 0);
        const h = (L.front ? row(G.liftF, g) : row(G.liftH, g)) * sc * (1 + this.water * .9);
        fy = h * Math.pow(sin(PI * Math.pow(s, .85)), 1.15) + .035 * (1 - s) * mv; roll = -(1 - s) * .75 * mv - sin(PI * min(1, s * 1.25)) * (.5 + .7 * gal) * mv + sstep(.8, 1, s) * .1;
      }
      if (this.hop > 0) { const k = this.hop; fy += k * (L.front ? .32 : .26); fz = lerp(fz, L.front ? .22 : -.30, k); roll -= k * .9; }
      const Ty = fy0 + fy * mv + (this.hop > 0 ? 0 : 0), Tz = fz0 + fz;
      const [s1, s2, s3] = L.seg; let a1, a2, a3;
      if (L.front) {
        a1 = s1.a + clamp((Tz - L.p[3][2]) * .55, -.38, .40) - sw * .10 * gal; // humerus follows the limb
        const ey = base[0] + s1.l * cos(a1), ez = base[1] + s1.l * sin(a1);
        const dy = Ty - ey, dz = Tz - ez, d = clamp(hypot(dy, dz), abs(s2.l - s3.l) + .02, (s2.l + s3.l) * .9992), al = atan2(dz, dy);
        const A = acos(clamp((s2.l * s2.l + d * d - s3.l * s3.l) / (2 * s2.l * d), -1, 1)), side = al > 0 ? 1 : -1;
        a2 = al - A; // knee forward: alpha near +-PI, forward (+z) = smaller |alpha| on + side
        const ky = ey + s2.l * cos(a2), kz = ez + s2.l * sin(a2);
        a2 = kz >= ez + (ky - ey) / (dy || -1) * dz ? a2 : al + A;
        const k2y = ey + s2.l * cos(a2), k2z = ez + s2.l * sin(a2); a3 = atan2(ez + d * sin(al) - k2z, ey + d * cos(al) - k2y);
      } else {
        const lean = (Tz - L.p[3][2]);
        a3 = s3.a + clamp(lean * .75, -.55, .35) + sw * (.30 + .45 * gal) * -1; // cannon folds behind in swing
        const hy = Ty - s3.l * cos(a3), hz = Tz - s3.l * sin(a3); const dy = hy - base[0], dz = hz - base[1];
        const d = clamp(hypot(dy, dz), abs(s1.l - s2.l) + .02, (s1.l + s2.l) * .998), al = atan2(dz, dy);
        const A = acos(clamp((s1.l * s1.l + d * d - s2.l * s2.l) / (2 * s1.l * d), -1, 1));
        const c1 = al - A, c2 = al + A; a1 = s1.l * sin(c1) > s1.l * sin(c2) ? c1 : c2;
        const sy = base[0] + s1.l * cos(a1), sz = base[1] + s1.l * sin(a1); const ty = base[0] + d * cos(al), tz = base[1] + d * sin(al);
        a2 = atan2(tz - sz, ty - sy); a3 = atan2(Tz - tz, Ty - ty);
      }
      const r1 = a1 - s1.a, r2 = a2 - s2.a, r3 = a3 - s3.a;
      L.n[0].rotation.x = r1 - par; L.n[1].rotation.x = r2 - r1; L.n[2].rotation.x = r3 - r2; L.n[3].rotation.x = -roll - r3;
    }
    // --- neck, head, tail
    const nod = row(G.nod, g), n1 = nod * (gal * sin(w - .4) + (1 - gal) * sin(2 * w + .6)), gz = this.graze, horse = this.kind === 'horse';
    const low = horse ? 0.10 * gal + .04 : .16 * gal + .10 * clamp(g - 1);
    const idle = (1 - mv) * (sin(T * .37) * .05 + sin(T * .83) * .02);
    b.neck1.rotation.set(low + n1 * .55 + idle + gz * .95 + pitch * .5, this.turn * .16 + this.look * .3, 0);
    b.neck2.rotation.set(low * .5 + n1 * .25 + gz * .45, this.turn * .14 + this.look * .35, 0);
    b.head.rotation.set(-low * (horse ? 1.0 : 1.2) - n1 * .5 + gz * -.05 + (gz > .5 ? sin(T * 5) * .03 : 0), this.turn * .10 + this.look * .3, sin(T * 1.3) * .015);
    const st = clamp(v / 11), sw1 = sin(T * 1.9) * (1 - st) * .22 * (sin(T * .31) > 0 ? 1 : .25), wv = sin(w * 2) * .06 * mv;
    b.tail1.rotation.set(st * (horse ? .75 : .55) + wv, 0, sw1 * .5 + this.turn * .12); b.tail2.rotation.set(st * .30 + wv * 1.4, 0, sw1); b.tail3.rotation.set(-st * .12 + sin(w * 2 - 1) * .12 * st, 0, sw1 * 1.3);
  }
}

const V = () => new THREE.Vector3(), Qn = () => new THREE.Quaternion();
const t1 = V(), t2 = V(), t3 = V(), t4 = V(), q1 = Qn(), q2 = Qn();
export class Rider {
  constructor(gltf, o = {}) {
    this.obj = skClone(gltf.scene); this.b = {}; this.lods = []; this.opt = o;
    this.obj.traverse(m => { if (m.isBone) this.b[m.name] = m; if (m.isSkinnedMesh) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.lods.push(m); } });
    this.lods.sort((a, b) => a.name < b.name ? -1 : 1); this.setLod(0);
    this.obj.updateMatrixWorld(true); this.J = {}; for (const k in this.b) this.J[k] = this.b[k].getWorldPosition(V());
    this.W = {}; for (const k in this.b) this.W[k] = Qn(); this.rest = {};
    const pairs = [['ua', 'fa'], ['fa', 'ha'], ['th', 'sn'], ['sn', 'fo']];
    for (const s of ['L', 'R']) for (const [a, c] of pairs) this.rest[a + s] = t1.subVectors(this.J[c + s], this.J[a + s]).clone();
    for (const s of ['L', 'R']) this.rest['ha' + s] = this.rest['fa' + s].clone();
    this.vy = 0; this.y = 0; this.lean = 0; this.leanV = 0; this.side = 0; this.t = Math.random() * 9; this.arm = 0; this.armT = 0; this.headYaw = 0; this.wave = 0; this.spin = 0; this.look = 0;
    this.handR = V(); this.handL = V(); this.seat = { fx: .36, fy: .40, fz: .24, kx: 1.6, kz: .7, sp: 0, hh: .15, hz: .34 }; this.thx = { L: this.b.thL.position.x, R: this.b.thR.position.x };
  }
  setLod(i) { i = min(i, this.lods.length - 1); this.lods.forEach((m, k) => m.visible = k === i); }
  world(name, q) { const p = this.b[name].parent; this.W[name].copy(q); const pw = this.W[p.name]; this.b[name].quaternion.copy(pw ? q1.copy(pw).invert().multiply(q) : q); }
  aim(name, dir, twist = 0) { q2.setFromUnitVectors(t4.copy(this.rest[name]).normalize(), dir); if (twist) q2.premultiply(q1.setFromAxisAngle(dir, twist)); const q = q2.clone(); this.world(name, q); }
  jointPos(name, out) { // position in rider space from W chain
    const chain = []; let n = this.b[name]; while (n && n.isBone) { chain.push(n); n = n.parent; } out.set(0, 0, 0);
    for (let i = chain.length - 1; i >= 0; i--) { const p = chain[i].parent; t3.copy(chain[i].position); if (p.isBone) t3.applyQuaternion(this.W[p.name]); out.add(t3); } return out;
  }
  reach(s, target, pole) {
    const S = this.jointPos('ua' + s, V()), l1 = this.rest['ua' + s].length(), l2 = this.rest['fa' + s].length();
    const d = V().subVectors(target, S), D = clamp(d.length(), .12, (l1 + l2) * .995); d.normalize();
    const A = acos(clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1)); const n = V().copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
    const u = V().copy(d).multiplyScalar(cos(A)).addScaledVector(n, sin(A)); const E = V().copy(S).addScaledVector(u, l1); const H = V().copy(S).addScaledVector(d, D);
    this.aim('ua' + s, u); this.aim('fa' + s, H.clone().sub(E).normalize()); this.aim('ha' + s, H.clone().sub(E).normalize());
  }
  // horse: Quadruped, seat height etc. arm: 0 reins, 1 = rope swinging overhead, 2 = throw
  update(dt, horse, acc = 0) {
    this.t += dt; const h = horse, w = h.phase * 2 * PI, g = h.g, gal = clamp(g - 2), tro = 1 - abs(clamp(g, 1, 3) - 2), wal = 1 - abs(clamp(g, 0, 2) - 1);
    // rider floats a little out of phase with the saddle (hips absorb the gallop)
    const ty = gal * .035 * cos(w - 5.0) + tro * .05 * max(0, cos(w - .6)) - h.bodyY * .35 + gal * .035;
    this.vy += (ty - this.y) * 260 * dt - this.vy * 22 * dt; this.y += this.vy * dt;
    const tl = .05 + gal * .36 + tro * .10 + clamp(-acc * .03, -.18, .25) + h.pitchAdd * -.9 + h.hop * .25; this.leanV += (tl - this.lean) * 90 * dt - this.leanV * 14 * dt; this.lean += this.leanV * dt;
    this.side = damp(this.side, -h.turn * .16, 5, dt);
    const b = this.b, e = new THREE.Euler(), Q = Qn(); b.hips.position.y = this.J.hips.y + this.y;
    const rock = gal * .09 * sin(w - 4.4) + wal * .02 * sin(2 * w);
    this.world('hips', Q.setFromEuler(e.set(this.lean * .45 + rock * .6, 0, this.side * .4)));
    this.world('spine', Q.setFromEuler(e.set(this.lean * .85 - rock * .3, h.turn * .05, this.side * .8)));
    this.world('chest', Q.setFromEuler(e.set(this.lean * .95 - rock * .7, h.turn * .1 + this.look * .25, this.side)));
    this.world('neck', Q.setFromEuler(e.set(this.lean * .45 - rock * .3, h.turn * .2 + this.look * .6, this.side * .3)));
    this.world('head', Q.setFromEuler(e.set(this.lean * .15 + .04 + sin(this.t * .7) * .02, h.turn * .3 + this.look, 0)));
    for (const s of ['L', 'R']) {
      const x = s === 'L' ? 1 : -1; b['th' + s].position.x = this.thx[s] + x * this.seat.sp; this.world('sh' + s, Q.copy(this.W.chest));
      // legs: foot rests in the stirrup, knee bends outwards around the saddle
      const S = this.seat, H = this.jointPos('th' + s, V()), l1 = this.rest['th' + s].length(), l2 = this.rest['sn' + s].length();
      const T = V().set(x * S.fx, S.fy + this.y * .15, S.fz - gal * .05), d = V().subVectors(T, H), D = clamp(d.length(), .2, (l1 + l2) * .992); d.normalize();
      const A = acos(clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1)), pole = V().set(x * S.kx, 0, S.kz), n = V().copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
      const u = V().copy(d).multiplyScalar(cos(A)).addScaledVector(n, sin(A)), K = V().copy(H).addScaledVector(u, l1), F = V().copy(H).addScaledVector(d, D);
      this.aim('th' + s, u); this.aim('sn' + s, F.sub(K).normalize());
      this.world('fo' + s, Q.setFromEuler(e.set(-.24, x * .16, 0)));
    }
    const S0 = this.seat, hy = this.J.hips.y, bobH = this.y * .4 + gal * .02 * sin(w); this.arm = damp(this.arm, this.armT, 9, dt);
    const L = V().set(.075, hy + S0.hh + bobH, S0.hz + gal * .10), R = V().set(-.085, hy + S0.hh - .015 + bobH, S0.hz - .02 + gal * .10);
    if (this.arm > .01) { // overhead rope swing / throw / hat wave
      this.spin += dt * 9.5; const o = V().set(-.24 + cos(this.spin) * .13, hy + .98, .05 + sin(this.spin) * .13); if (this.throwT > 0) { this.throwT -= dt; o.set(-.14, hy + .62, .62); } R.lerp(o, clamp(this.arm));
    }
    this.reach('L', L, t2.set(.75, -.8, -.45).clone()); this.reach('R', R, V().set(-.75, lerp(-.8, .1, this.arm), -.45));
    this.handL.copy(L); this.handR.copy(R);
  }
}

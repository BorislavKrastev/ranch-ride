// Zori's long chestnut hair: locks hanging on a small verlet chain, blown by wind and riding.
import * as THREE from 'three';
const N = 7, SEG = .078, K = 30, S = 4;
export class Hair {
  constructor(scene, head, at) {
    this.head = head; this.at = at; this.p = [...Array(N)].map(() => new THREE.Vector3()); this.o = this.p.map(v => v.clone()); this.init = false; this.t = 0;
    const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#6e3a1e'; x.fillRect(0, 0, 64, 128); for (let i = 0; i < 240; i++) { x.fillStyle = Math.random() > .5 ? `rgba(168,98,52,${Math.random() * .5})` : `rgba(38,17,8,${Math.random() * .6})`; x.fillRect(Math.random() * 64, 0, 1 + Math.random(), 128); } const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = THREE.RepeatWrapping;
    const nv = K * N * S, g = this.g = new THREE.BufferGeometry(), uv = [], ix = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3)); for (let k = 0; k < K; k++) for (let i = 0; i < N; i++) for (let j = 0; j < S; j++) { uv.push(j / S * 2 + k * .37, i / N); if (i < N - 1) { const a = (k * N + i) * S + j, b = (k * N + i) * S + (j + 1) % S; ix.push(a, a + S, b, b, a + S, b + S); } }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); this.m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: .55, side: THREE.DoubleSide })); this.m.castShadow = true; this.m.frustumCulled = false; scene.add(this.m);
  }
  update(dt, yaw, v) {
    this.t += dt; const P = this.p, O = this.o, r = this.head.localToWorld(new THREE.Vector3(...this.at)), bx = -Math.sin(yaw), bz = -Math.cos(yaw), d = new THREE.Vector3(); if (!this.init || P[0].distanceTo(r) > 2) { P.forEach((q, i) => { q.set(r.x + bx * .02 * i, r.y - i * SEG, r.z + bz * .02 * i); O[i].copy(q); }); this.init = true; }
    const w = .6 + v * .55, gu = Math.sin(this.t * 3.1) + Math.sin(this.t * 7.3) * .5; P[0].copy(r);
    for (let i = 1; i < N; i++) { const q = P[i], o = O[i], x = q.x, y = q.y, z = q.z, f = .90; q.x += (q.x - o.x) * f + (bx * w * .9 + bz * gu * .8) * dt * dt * 6; q.y += (q.y - o.y) * f - 9.8 * dt * dt * .8 + gu * v * .03 * dt * dt; q.z += (q.z - o.z) * f + (bz * w * .9 - bx * gu * .8) * dt * dt * 6; o.set(x, y, z); }
    for (let n = 0; n < 5; n++) for (let i = 1; i < N; i++) { d.subVectors(P[i], P[i - 1]); d.multiplyScalar(SEG / (d.length() || 1)); P[i].copy(P[i - 1]).add(d); const u = (P[i].x - r.x) * bx + (P[i].z - r.z) * bz, m = .015 + i * .008 + (i > 2 ? .03 : 0); if (u < m) { P[i].x += bx * (m - u); P[i].z += bz * (m - u); } }
    const A = this.g.attributes.position; let k = 0; const T = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3();
    for (let l = 0; l < K; l++) { const s = ((l * 7) % K) / (K - 1) * 2 - 1, lay = (l % 3) / 2, wob = Math.sin(l * 12.9); for (let i = 0; i < N; i++) { T.subVectors(P[Math.min(N - 1, i + 1)], P[Math.max(0, i - 1)]).normalize(); X.set(bz, 0, -bx); Y.crossVectors(T, X).normalize(); const u = i / (N - 1), sp = s * (.074 + .030 * Math.sin(u * 2.6)) * (1 - u * .42) + Math.sin(l * 1.7 + i * .8 + this.t * 2.2) * .006 * u, dp = (1 - s * s) * (.012 + lay * .030) * (1 - u * .3) + Math.sin(l * 2.3 + i * 1.1) * .007, rd = (.0135 + .003 * wob) * (i === N - 1 ? .05 : i === N - 2 ? .7 : 1), len = (l % 5) * .011 * i; for (let j = 0; j < S; j++) { const a = j / S * 6.283, cx = sp + Math.cos(a) * rd, cy = dp + Math.sin(a) * rd * .7; A.setXYZ(k++, P[i].x + X.x * cx + Y.x * cy, P[i].y - len + Y.y * cy, P[i].z + X.z * cx + Y.z * cy); } } }
    A.needsUpdate = true; this.g.computeVertexNormals();
  }
}

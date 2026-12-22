import * as THREE from 'three'; import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'; import { Quadruped, Rider } from './rigs.js';
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(innerWidth, innerHeight); document.body.append(r.domElement); r.toneMapping = THREE.ACESFilmicToneMapping;
const s = new THREE.Scene(); s.background = new THREE.Color(0xb8c4cc); s.add(new THREE.HemisphereLight(0xffffff, 0x998866, 2.2)); const d = new THREE.DirectionalLight(0xffffff, 3); d.position.set(4, 6, 5); s.add(d); s.add(new THREE.GridHelper(40, 40));
const L = new GLTFLoader(), q = new URLSearchParams(location.search); const load = n => L.loadAsync('models/' + n + '.glb');
const [h, m, g, c, bk] = await Promise.all(['horse', 'man', 'girl', q.get('cow') || 'cow_red', 'buckskin'].map(load));
window.shot = (list, view, dist) => { // list: [kind, speed, phase, x, z, opts]
  for (const o of [...s.children]) if (o.userData.t) s.remove(o);
  for (const [k, v, ph, x, z, o = {}] of list) { const G = new THREE.Group(); G.userData.t = 1; G.position.set(x, 0, z); s.add(G);
    const a = new Quadruped(k === 'cow' ? c : k === 'buck' ? bk : h, k === 'cow' ? 'cow' : 'horse'); G.add(a.obj); a.setLod(o.lod || 0); let rd; if (o.r) { rd = new Rider(o.r === 'girl' ? g : m); rd.obj.position.set(0, .62, -.2); a.b.body.add(rd.obj); rd.obj.position.sub(new THREE.Vector3(0, a.J.body[1], a.J.body[2])); if (o.arm) rd.armT = 1; }
    a.g = Quadruped.gaitFor(v, a.kind); a.graze = o.graze || 0; a.turn = o.turn || 0; for (let i = 0; i < 60; i++) { a.update(.016, v); rd && rd.update(.016, a); } a.phase = ph; a.update(1e-5, v); rd && rd.update(1e-5, a); }
  const cam = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, .1, 200); const [cx, cy, cz, tx, ty, tz] = view; cam.position.set(cx, cy, cz); cam.lookAt(tx, ty, tz); r.render(s, cam); };
window.ready = 1;

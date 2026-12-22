// Keyboard + mouse, touch, gamepad. The active device is detected and switches live.
import { clamp } from './rigs.js';
const $ = s => document.querySelector(s);
export const input = { turn: 0, gas: 0, sprint: false, orbit: 0, tilt: 0, orbitT: 0, mode: 'keys', hit: {} };
const K = {}, joy = { id: null, x: 0, y: 0, ox: 0, oy: 0 }; let look = null, sprintBtn = false, cb = () => { };
export const onMode = f => { cb = f; };
function mode(m) { if (input.mode === m) return; input.mode = m; document.body.dataset.mode = m; cb(m); }
export const press = k => { input.hit[k] = true; };
export const take = k => { const v = input.hit[k]; input.hit[k] = false; return v; };
const MAP = { Space: 'jump', KeyE: 'lasso', KeyF: 'shout', KeyH: 'hat', KeyM: 'mute', KeyC: 'cam', KeyQ: 'orders', Digit1: 'o1', Digit2: 'o2', Digit3: 'o3', Digit4: 'o4', Escape: 'pause', KeyP: 'pause', Enter: 'start' };
export function initInput(canvas) {
  const touch = matchMedia('(hover: none) and (pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 820); input.mode = touch ? 'touch' : 'keys'; document.body.dataset.mode = input.mode;
  addEventListener('keydown', e => { if (e.repeat) { if (e.code === 'Space') e.preventDefault(); return; } K[e.code] = 1; mode('keys'); if (MAP[e.code] && !(e.target.tagName === 'BUTTON' && e.code !== 'Escape')) press(MAP[e.code]); if (/Space|Arrow/.test(e.code)) e.preventDefault(); });
  addEventListener('keyup', e => { K[e.code] = 0; }); addEventListener('blur', () => { for (const k in K) K[k] = 0; joy.id = null; joy.x = joy.y = 0; sprintBtn = false; });
  const stick = $('#stick'), nub = $('#nub');
  canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') { mode('touch'); if (e.clientX < innerWidth * .5 && joy.id === null) { joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY; stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px'; stick.classList.add('on'); return; } } if (!look) look = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
  addEventListener('pointermove', e => { if (e.pointerId === joy.id) { const dx = e.clientX - joy.ox, dy = e.clientY - joy.oy, L = Math.hypot(dx, dy), k = Math.min(1, 58 / (L || 1)); joy.x = clamp(dx * k / 58, -1, 1); joy.y = clamp(-dy * k / 58, -1, 1); nub.style.transform = `translate(${dx * k}px,${dy * k}px)`; } else if (look && e.pointerId === look.id) { input.orbit -= (e.clientX - look.x) * .006; input.tilt = clamp(input.tilt + (e.clientY - look.y) * .004, -.25, .7); look.x = e.clientX; look.y = e.clientY; input.orbitT = 1.6; } });
  const up = e => { if (e.pointerId === joy.id) { joy.id = null; joy.x = joy.y = 0; nub.style.transform = ''; stick.classList.remove('on'); stick.style.left = stick.style.top = ''; } if (look && e.pointerId === look.id) look = null; }; addEventListener('pointerup', up); addEventListener('pointercancel', up);
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  document.querySelectorAll('[data-k]').forEach(b => { const k = b.dataset.k; b.addEventListener('pointerdown', e => { e.preventDefault(); b.classList.add('dn'); if (k === 'sprint') sprintBtn = true; else press(k); if (navigator.vibrate && e.pointerType === 'touch') navigator.vibrate(12); }); for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, () => { b.classList.remove('dn'); if (k === 'sprint') sprintBtn = false; }); });
}
const old = {};
export function poll(dt) {
  let t = (K.KeyA || K.ArrowLeft ? 1 : 0) - (K.KeyD || K.ArrowRight ? 1 : 0), g = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0), s = !!(K.ShiftLeft || K.ShiftRight);
  if (input.mode === 'touch') { const dz = v => Math.abs(v) < .12 ? 0 : v; t = -dz(joy.x); g = joy.id === null ? 0 : clamp(dz(joy.y) + (Math.abs(joy.x) > .5 && joy.y > -.3 ? .35 : 0), -1, 1); s = sprintBtn; if (s) g = 1; }
  const p = navigator.getGamepads ? [...navigator.getGamepads()].find(x => x && x.connected) : null;
  if (p) { const dz = v => Math.abs(v) < .16 ? 0 : v, b = i => p.buttons[i] && p.buttons[i].pressed; if (p.buttons.some(x => x.pressed) || p.axes.some(a => Math.abs(a) > .4)) mode('pad'); if (input.mode === 'pad') { t = -dz(p.axes[0]); g = Math.max(clamp(-dz(p.axes[1]), -1, 1), p.buttons[7] ? p.buttons[7].value : 0); s = b(5) || b(10) || (p.buttons[7] && p.buttons[7].value > .9); input.orbit -= dz(p.axes[2] || 0) * 2.4 * dt; if (dz(p.axes[2] || 0)) input.orbitT = 1; } for (const [i, k] of [[0, 'jump'], [2, 'lasso'], [1, 'shout'], [3, 'hat'], [9, 'pause'], [0, 'start']]) { const v = b(i); if (v && !old[i + k]) press(k); old[i + k] = v; } }
  input.turn += (t - input.turn) * Math.min(1, dt * 9); input.gas = g; input.sprint = s; input.orbitT = look ? 1.6 : Math.max(0, input.orbitT - dt); if (!input.orbitT) { input.orbit *= Math.exp(-2.6 * dt); input.tilt *= Math.exp(-2 * dt); }
}

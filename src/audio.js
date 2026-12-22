// All sound is synthesised, no audio files.
let C, out, wind, noise, music, on = true, next = 0, step = 0;
export function startAudio() {
  if (C) { C.resume(); return; } const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; C = new AC(); out = C.createGain(); out.gain.value = .8; const cp = C.createDynamicsCompressor(); out.connect(cp).connect(C.destination);
  noise = C.createBuffer(1, C.sampleRate * 2, C.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = C.createBufferSource(); n.buffer = noise; n.loop = true; const f = C.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 320; f.Q.value = .5; wind = C.createGain(); wind.gain.value = .02; n.connect(f).connect(wind).connect(out); n.start(); wind.f = f;
  music = C.createGain(); music.gain.value = .20; music.connect(out); next = C.currentTime + .6;
}
export const toggleAudio = () => { on = !on; if (out) out.gain.value = on ? .8 : 0; return on; };
export const pauseAudio = p => C && (p ? C.suspend() : C.resume());
const env = (g, t, a, p, d) => { g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(p, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); };
export function hoof(vol, water) {
  if (!C || !on || vol < .02) return; const t = C.currentTime, n = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain(); n.buffer = noise; f.type = water ? 'bandpass' : 'lowpass'; f.frequency.value = water ? 1500 : 420 + Math.random() * 200; env(g, t, .003, vol * (water ? .35 : .8), water ? .22 : .07); n.connect(f).connect(g).connect(out); n.start(t, Math.random()); n.stop(t + .3);
  if (!water) { const o = C.createOscillator(), h = C.createGain(); o.frequency.setValueAtTime(105 + Math.random() * 25, t); o.frequency.exponentialRampToValueAtTime(45, t + .08); env(h, t, .002, vol * .9, .09); o.connect(h).connect(out); o.start(t); o.stop(t + .15); }
}
export function moo(vol) {
  if (!C || !on) return; const t = C.currentTime, o = C.createOscillator(), g = C.createGain(), a = C.createBiquadFilter(), b = C.createBiquadFilter(), k = .85 + Math.random() * .35, L = .9 + Math.random() * .6; o.type = 'sawtooth'; o.frequency.setValueAtTime(105 * k, t); o.frequency.linearRampToValueAtTime(155 * k, t + L * .35); o.frequency.linearRampToValueAtTime(95 * k, t + L);
  a.type = 'lowpass'; a.frequency.setValueAtTime(240, t); a.frequency.linearRampToValueAtTime(800, t + L * .4); a.frequency.linearRampToValueAtTime(300, t + L); b.type = 'peaking'; b.frequency.value = 520; b.gain.value = 9; env(g, t, .15, vol * .28, L); o.connect(a).connect(b).connect(g).connect(out); o.start(t); o.stop(t + L + .3);
}
export function whistle() {
  if (!C || !on) return; const t = C.currentTime; for (const [s, f0, f1, d] of [[0, 1500, 2500, .16], [.2, 2500, 1700, .3]]) { const o = C.createOscillator(), g = C.createGain(); o.frequency.setValueAtTime(f0, t + s); o.frequency.exponentialRampToValueAtTime(f1, t + s + d); env(g, t + s, .02, .16, d); o.connect(g).connect(out); o.start(t + s); o.stop(t + s + d + .1); }
}
export function swish(v = .3) { if (!C || !on) return; const t = C.currentTime, n = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain(); n.buffer = noise; f.type = 'bandpass'; f.Q.value = 2; f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(2200, t + .15); env(g, t, .08, v, .15); n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + .4); }
export function rumble(v, d) { // thunder and geyser
  if (!C || !on || v < .02) return; const t = C.currentTime, n = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain(); n.buffer = noise; n.loop = true; f.type = 'lowpass'; f.frequency.setValueAtTime(190, t); f.frequency.exponentialRampToValueAtTime(55, t + d); g.gain.setValueAtTime(.0001, t); for (let i = 0; i < 7; i++) g.gain.linearRampToValueAtTime(v * (.35 + Math.random() * .9) * (1 - i / 8), t + .12 + i * d / 7.5); g.gain.linearRampToValueAtTime(.0001, t + d); n.connect(f).connect(g).connect(out); n.start(t, Math.random()); n.stop(t + d + .1);
}
const cache = {};
function pluck(freq, t, v) { // Karplus-Strong guitar
  const k = Math.round(freq); if (!cache[k]) { const sr = C.sampleRate, L = sr * 2.2 | 0, b = C.createBuffer(1, L, sr), d = b.getChannelData(0), P = Math.round(sr / freq); let lp = 0; for (let i = 0; i < P; i++) { lp += ((Math.random() * 2 - 1) - lp) * .5; d[i] = lp; } for (let i = P; i < L; i++) d[i] = (d[i - P] + d[Math.max(0, i - P - 1)]) * .4985; for (let i = 0; i < 400; i++) d[L - 1 - i] *= i / 400; cache[k] = b; }
  const s = C.createBufferSource(), g = C.createGain(); s.buffer = cache[k]; g.gain.value = v; s.connect(g).connect(music); s.start(t);
}
export function fanfare() { if (C && on) [0, 4, 7, 12, 16].forEach((n, i) => pluck(220 * 2 ** (n / 12), C.currentTime + i * .13, 1.6)); }
const CH = [[45, 52, 57, 60, 64], [41, 48, 53, 57, 60], [48, 52, 55, 60, 64], [43, 50, 55, 59, 62]], PAT = [0, 2, 3, 4, 3, 2, 1, 3], MEL = [76, 0, 74, 72, 0, 69, 0, 0, 72, 0, 69, 67, 0, 65, 0, 0, 67, 0, 72, 76, 0, 74, 0, 72, 74, 0, 71, 67, 0, 69, 0, 0];
export function audioTick(speed, drive) {
  if (!C || C.state !== 'running') return; wind.gain.setTargetAtTime(.02 + speed * .0075, C.currentTime, .3); wind.f.frequency.setTargetAtTime(280 + speed * 45, C.currentTime, .3);
  const hz = m => 440 * 2 ** ((m - 69) / 12); while (next < C.currentTime + .25) { const c = CH[(step >> 4) % 4], i = step % 8; if (next > C.currentTime - .1) { pluck(hz(c[PAT[i]]), next, i ? .5 : .8); const m = MEL[(step >> 1) % 32]; if (step % 2 === 0 && m && (step >> 6) % 3) pluck(hz(m), next, .55); } step++; next += lerp(.235, .17, drive); }
}
const lerp = (a, b, t) => a + (b - a) * t;

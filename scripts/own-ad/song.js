/* The song in OnPitch's own ad. Written as code, so it is free to share.
   128 beats a minute, A minor. Sections, in bars: hook 0-3, groove 3-10, lift 10-15, drop 15-19, close 19-24. */
import { noise } from "../../test/synth.js";
const RATE = 48000, TAU = Math.PI * 2, BEAT = 60 / 128, S = BEAT / 4;
const hz = (n) => 440 * 2 ** ((n - 69) / 12);

export function song(bars = 26, lead = 0.25) {
  const N = Math.round((bars * 4 * BEAT + lead + 1) * RATE), dry = new Float32Array(N * 2), wet = new Float32Array(N * 2), kicks = [], r = noise(17);
  /** Adds a sound; pan -1..1, send = share going to the echo. */
  const put = (at, len, fn, { pan = 0, send = 0, to = dry } = {}) => {
    const a = Math.round((at + lead) * RATE), L = Math.cos(((pan + 1) * Math.PI) / 4) * 1.41, R = Math.sin(((pan + 1) * Math.PI) / 4) * 1.41;
    for (let i = 0; i < len * RATE && a + i < N; i++) { const v = fn(i / RATE, i) * Math.min(1, (len * RATE - i) / 200); to[(a + i) * 2] += v * L; to[(a + i) * 2 + 1] += v * R; if (send) { wet[(a + i) * 2] += v * send * L; wet[(a + i) * 2 + 1] += v * send * R; } }
  };
  const chords = [[57, 60, 64, 67], [53, 57, 60, 64], [60, 64, 67, 71], [55, 59, 62, 69]], roots = [33, 29, 36, 31];
  const tune = [[0, 76], [3, 79], [6, 81], [10, 79], [12, 76], [16, 72], [19, 76], [22, 79], [26, 76], [28, 74], [32, 76], [35, 79], [38, 83], [42, 81], [44, 79], [48, 74], [51, 76], [54, 79], [58, 81], [60, 79]];
  const saw = (f) => { let p = 0.3; return () => { p += f / RATE; p -= Math.floor(p); const d = f / RATE; let v = 2 * p - 1; if (p < d) { const t = p / d; v -= t + t - t * t - 1; } else if (p > 1 - d) { const t = (p - 1) / d; v -= t * t + t + t + 1; } return v; }; };
  for (let b = 0; b < bars; b++) {
    const t = b * 4 * BEAT, c = chords[b % 4], root = roots[b % 4], hook = b < 3, lift = b >= 10 && b < 15, full = b >= 15, last = [2, 9, 14, 18].includes(b);
    for (let q = 0; q < 4; q++) {
      if (!(last && q === 3)) { kicks.push(t + q * BEAT); let ph = 0; put(t + q * BEAT, 0.34, (s) => { ph += (TAU * (46 + 150 * Math.exp(-s * 34))) / RATE; return 0.7 * Math.sin(ph) * Math.exp(-s * 9) * Math.min(1, s * 1500) + 0.25 * r() * Math.exp(-s * 260); }); }
      if (q % 2) { let hp = 0, prev = 0; for (const [d, g] of [[0, 0.75], [0.011, 0.5], [0.023, 1]]) put(t + q * BEAT + d, 0.2, (s) => { const n = r(); hp = 0.72 * (hp + n - prev); prev = n; return 0.62 * g * hp * Math.exp(-s * (g === 1 ? 20 : 90)); }, { send: 0.16 }); }
    }
    for (let k = 0; k < 16; k++) if (!hook || k % 4 === 2) { const open = k % 4 === 2, g = open ? 0.36 : 0.14 + 0.07 * ((k * 7) % 3); let p1 = 0, h = 0; put(t + k * S, open ? 0.13 : 0.05, (s) => { const n = r(); h = 0.5 * (h + n - p1); p1 = n; return g * h * Math.exp(-s * (open ? 22 : 75)); }, { pan: k % 2 ? 0.35 : -0.2 }); }
    // rubbery bass between the kicks
    for (const [k, o, len] of [[2, 0, 1.6], [5, 0, 0.9], [6, 12, 1.4], [10, 0, 1.6], [13, 7, 0.9], [14, 12, 1.6]]) { const f = hz(root + o), v = saw(f), sub = TAU * f; let lp = 0, bp = 0; put(t + k * S, len * S, (s) => { const cut = 2 * Math.sin((Math.PI * (180 + (full ? 1500 : 900) * Math.exp(-s * 13))) / RATE); lp += cut * bp; bp += cut * (v() - lp - bp * 0.55); return (0.27 * lp + 0.15 * Math.sin(sub * s)) * Math.min(1, s * 400); }); }
    // chord stabs
    const hits = hook ? [0, 3, 6] : full ? [0, 3, 6, 8, 11, 14] : [2, 5, 10, 13];
    for (const k of hits) c.forEach((n, i) => { for (const det of [-0.07, 0.07]) { const v = saw(hz(n + det)); let lp = 0, l2 = 0; const bright = full ? 8000 : hook ? 6500 : lift ? 4000 + (b - 10) * 800 : 3400; put(t + k * S, hook && k === 6 ? 1.1 : 0.3, (s) => { const a = 1 - Math.exp((-TAU * (350 + bright * Math.exp(-s * 8))) / RATE); lp += a * (v() - lp); l2 += a * (lp - l2); return 0.15 * l2 * Math.exp(-s * (hook && k === 6 ? 3 : 7)) * Math.min(1, s * 600); }, { pan: det * 9 * (i % 2 ? 1 : -1), send: 0.3 }); } });
    if (lift || full) for (const n of c) { const v = saw(hz(n + 0.05)); let lp = 0; put(t, 4 * BEAT, (s) => { lp += 0.06 * (v() - lp); return 0.022 * lp * Math.min(1, s * 6) * Math.min(1, (4 * BEAT - s) * 8); }, { send: 0.2, pan: (n % 3) * 0.4 - 0.4 }); }
    if (last) for (let k = 8; k < 16; k++) put(t + k * S, 0.1, (s) => 0.2 * ((k - 6) / 10) * r() * Math.exp(-s * 34), { send: 0.1 });
    if ([0, 3, 10, 15, 19].includes(b)) { let p1 = 0, h = 0; put(t, 1.6, (s) => { const n = r(); h = 0.6 * (h + n - p1); p1 = n; return 0.17 * h * Math.exp(-s * 3); }, { send: 0.2 }); }
  }
  // the tune: bells over the lift, doubled in the drop
  for (let b = 11; b < bars; b += 4) for (const [k, n] of tune) { const at = b * 4 * BEAT + k * S; if (at >= bars * 4 * BEAT) continue; const f = hz(n), g = b < 15 ? 0.17 : 0.2; put(at, 0.55, (s) => g * (Math.sin(TAU * f * s + 1.6 * Math.exp(-s * 16) * Math.sin(TAU * f * 3 * s)) + (b >= 15 ? 0.4 * Math.sin(TAU * f * 2 * s) : 0)) * Math.exp(-s * 6) * Math.min(1, s * 500), { pan: k % 6 ? 0.2 : -0.2, send: 0.5 }); }
  // dotted-eighth echo and a short room
  const d = Math.round(3 * S * RATE) * 2, comb = [1557, 1617, 1491, 1422].map((n) => ({ n: n * 2, b: new Float32Array(n * 2), i: 0, l: 0 }));
  for (let i = 0; i < N * 2; i++) { if (i >= d) wet[i] += 0.38 * wet[i - d + (i % 2 ? -1 : 1)]; let room = 0; for (const c of comb) { const v = c.b[c.i]; c.b[c.i] = wet[i] + v * 0.72; c.i = (c.i + 1) % c.n; room += v; } dry[i] += 0.5 * wet[i] + 0.13 * room; }
  // everything but the kick breathes with it: applied lightly to the whole mix
  let k = 0; for (let i = 0; i < N; i++) { const s = i / RATE - lead; while (k < kicks.length - 1 && kicks[k + 1] <= s) k++; const since = s - kicks[k], g = since > 0.045 && since < 0.3 ? 0.72 + 0.28 * Math.min(1, (since - 0.045) / 0.2) : 1; for (const ch of [0, 1]) dry[i * 2 + ch] = Math.tanh(dry[i * 2 + ch] * g * 1.05); }
  return { x: dry, rate: RATE, bpm: 128, first: lead };
}

/* Sound effects, made from scratch so they are free to share.
   Each returns { x, hit }: samples at 48 kHz and the sample that should land on time. */
export const RATE = 48000;
const TAU = 2 * Math.PI;
const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;
const make = (seconds, fn) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => fn(i / RATE, i));
const level = (x) => { const top = x.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9); return x.map((v) => v / top); };
/** Noise through a moving band filter. */
const sweep = (seconds, seed, freq, amp, q = 1.1) => {
  const r = rng(seed); let lo = 0, band = 0;
  return level(make(seconds, (t) => { const f = 2 * Math.sin((Math.PI * freq(t)) / RATE), hi = r() - lo - band / q; band += f * hi; lo += f * band; return band * amp(t); }));
};
const kinds = {
  impact: () => { const r = rng(3); let lp = 0, ph = 0; return { hit: 0, x: level(make(0.9, (t) => { ph += (TAU * (44 + 90 * Math.exp(-t * 26))) / RATE; lp += 0.25 * (r() - lp); return Math.sin(ph) * Math.exp(-t * 5.2) * Math.min(1, t * 900) + lp * 0.9 * Math.exp(-t * 60); })) }; },
  whoosh: () => ({ hit: Math.round(0.2 * RATE), x: sweep(0.46, 11, (t) => 500 + 3600 * Math.exp(-(((t - 0.2) / 0.1) ** 2)), (t) => Math.exp(-(((t - 0.2) / (t < 0.2 ? 0.075 : 0.1)) ** 2))) }),
  tick: () => { const r = rng(5); return { hit: 0, x: level(make(0.07, (t) => (0.6 * Math.sin(TAU * 1850 * t) + 0.5 * r()) * Math.exp(-t * 110) * Math.min(1, t * 3000))) }; },
  pop: () => { let ph = 0; return { hit: 0, x: level(make(0.12, (t) => { ph += (TAU * (420 + 620 * Math.min(1, t * 18))) / RATE; return Math.sin(ph) * Math.exp(-t * 38) * Math.min(1, t * 1200); })) }; },
};
const made = {};
export const effect = (name) => (made[name] ??= kinds[name]());
export const EFFECTS = Object.keys(kinds);
/** Rising noise that ends exactly at `seconds`. */
export const riser = (seconds) => sweep(seconds, 23, (t) => 300 + 5200 * (t / seconds) ** 2, (t) => (t / seconds) ** 2 * Math.min(1, (seconds - t) * 120), 2);

/* Made-up songs with a known tempo, so the beat finder can be marked. */
export function noise(seed = 1) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 1073741823.5) - 1; }
export function song({ bpm, first, seconds = 60, rate = 22050, swing = 0, seed = 7, bass = true }) {
  const x = new Float32Array(Math.round(seconds * rate)), r = noise(seed), beat = 60 / bpm, roots = [55, 41.2, 49, 36.7];
  const add = (at, len, fn) => { const a = Math.round(at * rate); for (let i = 0; i < len * rate; i++) if (a + i >= 0 && a + i < x.length) x[a + i] += fn(i / rate); };
  for (let k = -4; first + k * beat < seconds; k++) {
    const t = first + k * beat, b = ((k % 4) + 4) % 4, root = roots[((Math.floor(k / 4) % 4) + 4) % 4];
    if (b % 2 === 0) add(t, 0.25, (s) => 0.7 * Math.sin(2 * Math.PI * (48 * s + 5 * (1 - Math.exp(-s * 30)))) * Math.exp(-s * 14));
    else add(t, 0.16, (s) => 0.4 * r() * Math.exp(-s * 24));
    for (const o of [0, 0.5 + swing]) add(t + o * beat, 0.04, (s) => 0.13 * r() * Math.exp(-s * 90));
    if (bass && b === 0) add(t, beat * 4, (s) => (0.16 * Math.sin(2 * Math.PI * root * 2 * s) + 0.1 * Math.sin(2 * Math.PI * root * 5.04 * s)) * Math.min(1, s * 200) * Math.min(1, (beat * 4 - s) * 60));
  }
  return x;
}

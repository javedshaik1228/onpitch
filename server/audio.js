/* Reading songs: decoding, loudness and finding the beat. */
import { spawn } from "node:child_process";

export function run(cmd, args, { input } = {}) {
  return new Promise((ok, fail) => {
    const p = spawn(cmd, args, { windowsHide: true }), out = [], err = [];
    p.stdout.on("data", (d) => out.push(d));
    p.stderr.on("data", (d) => err.push(d));
    p.on("error", (e) => fail(e.code === "ENOENT" ? new Error(`${cmd} is not installed. OnPitch needs FFmpeg to read songs and videos.`) : e));
    p.on("close", (code) => (code ? fail(new Error(Buffer.concat(err).toString().trim().split("\n").slice(-2).join(" ") || `${cmd} failed`)) : ok({ out: Buffer.concat(out), err: Buffer.concat(err).toString() })));
    p.stdin.on("error", () => {});
    p.stdin.end(input);
  });
}

/** Decodes any audio file. Returns interleaved samples. */
export async function decode(file, rate, channels, from = 0, length = 0) {
  const { out } = await run("ffmpeg", ["-v", "error", ...(from ? ["-ss", String(from)] : []), "-i", file, "-vn", ...(length ? ["-t", String(length)] : []), "-f", "f32le", "-ac", String(channels), "-ar", String(rate), "-"]);
  return new Float32Array(out.buffer.slice(out.byteOffset, out.byteOffset + out.length - (out.length % 4)));
}

/** In-place complex FFT; length must be a power of two. */
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len / 2, a = (-2 * Math.PI) / len, cos = new Float64Array(half), sin = new Float64Array(half);
    for (let k = 0; k < half; k++) { cos[k] = Math.cos(a * k); sin[k] = Math.sin(a * k); }
    for (let i = 0; i < n; i += len) for (let k = 0; k < half; k++) {
      const p = i + k, q = p + half, x = re[q] * cos[k] - im[q] * sin[k], y = re[q] * sin[k] + im[q] * cos[k];
      re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y;
    }
  }
}

const RATE = 22050, SIZE = 1024, HOP = 128;

/** Spectrum in 24 bands over time, and how sharply it rises ("attack"). */
function features(x) {
  const frames = Math.max(0, Math.floor((x.length - SIZE) / HOP) + 1), bands = 24;
  const win = Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
  const edges = Array.from({ length: bands + 1 }, (_, i) => Math.round((40 * (9000 / 40) ** (i / bands) * SIZE) / RATE));
  for (let i = 1; i <= bands; i++) edges[i] = Math.max(edges[i], edges[i - 1] + 1);
  const spec = new Float32Array(frames * bands), attack = new Float64Array(frames), low = new Float64Array(frames);
  const re = new Float64Array(SIZE), im = new Float64Array(SIZE);
  // two real frames per transform: one in the real part, one in the imaginary part
  for (let f = 0; f < frames; f += 2) {
    for (let i = 0; i < SIZE; i++) { re[i] = x[f * HOP + i] * win[i]; im[i] = f + 1 < frames ? x[(f + 1) * HOP + i] * win[i] : 0; }
    fft(re, im);
    for (let b = 0; b < bands; b++) {
      let p = 0, q = 0;
      for (let k = edges[b]; k < edges[b + 1]; k++) {
        const j = SIZE - k, ar = (re[k] + re[j]) / 2, ai = (im[k] - im[j]) / 2, br = (im[k] + im[j]) / 2, bi = (re[j] - re[k]) / 2;
        p += ar * ar + ai * ai; q += br * br + bi * bi;
      }
      spec[f * bands + b] = Math.log1p(30 * Math.sqrt(p));
      if (f + 1 < frames) spec[(f + 1) * bands + b] = Math.log1p(30 * Math.sqrt(q));
    }
  }
  const lag = 3;
  for (let f = lag; f < frames; f++) for (let b = 0; b < bands; b++) {
    const d = Math.max(0, spec[f * bands + b] - spec[(f - lag) * bands + b]);
    attack[f] += d; if (b < 5) low[f] += d;
  }
  // remove the slow part so loud sections do not outweigh quiet ones
  const flat = (y) => { const r = Math.round((0.5 * RATE) / HOP), out = new Float64Array(y.length); let sum = 0; for (let i = -r; i < y.length; i++) { if (i + r < y.length) sum += y[i + r]; if (i - r - 1 >= 0) sum -= y[i - r - 1]; if (i >= 0) out[i] = Math.max(0, y[i] - sum / (2 * r + 1)); } return out; };
  return { frames, bands, spec, attack: flat(attack), low: flat(low), rate: RATE / HOP };
}

/** Strength of a steady pulse at f beats per second, and where it falls. */
function pulse(y, rate, f, a = 0, b = y.length) {
  let re = 0, im = 0, sum = 0;
  for (let i = a; i < b; i++) if (y[i]) { const p = (2 * Math.PI * f * i) / rate; re += y[i] * Math.cos(p); im += y[i] * Math.sin(p); sum += y[i]; }
  return { mag: Math.hypot(re, im) / (sum || 1), phase: ((Math.atan2(im, re) / (2 * Math.PI) + 1) % 1) / f };
}
const sample = (y, i) => { const k = Math.floor(i), r = i - k; return k < 0 || k + 1 >= y.length ? 0 : y[k] * (1 - r) + y[k + 1] * r; };

/** Average attack landing on a grid of beats. */
function onGrid(y, rate, period, first) {
  let s = 0, n = 0;
  for (let t = first * rate; t < y.length; t += period * rate, n++) s += Math.max(sample(y, t), 0.7 * sample(y, t - 1), 0.7 * sample(y, t + 1));
  return s / (n || 1);
}

/* The analysis window sees a hit slightly before its middle reaches it: 30.7 ms on
   sharp test hits. Real drums rise more slowly and read 15-22 ms late, so lean early. */
const DELAY = 0.0227;

/** Finds the tempo and the first bar line. Times are in seconds. */
export function findBeat(x) {
  const F = features(x), y = F.attack, r = F.rate;
  if (F.frames < r * 4) throw new Error("This song is too short to find a beat in.");
  // 1. repeat distance, by comparing the attacks with themselves
  const size = 2 ** Math.ceil(Math.log2(F.frames * 2)), re = new Float64Array(size), im = new Float64Array(size), mean = y.reduce((a, b) => a + b, 0) / y.length;
  for (let i = 0; i < y.length; i++) re[i] = y[i] - mean;
  fft(re, im);
  for (let i = 0; i < size; i++) { re[i] = re[i] * re[i] + im[i] * im[i]; im[i] = 0; }
  fft(re, im);
  const ac = (s) => Math.max(0, sample(re, s * r)) / re[0];
  let best = { score: -1 };
  for (let bpm = 60; bpm <= 200; bpm += 0.25) {
    const p = 60 / bpm, score = (ac(p) + ac(2 * p) + ac(4 * p) + 0.5 * ac(p / 2)) * Math.exp(-0.5 * (Math.log2(bpm / 122) / 0.75) ** 2);
    if (score > best.score) best = { score, bpm };
  }
  // 2. exact tempo, over the whole song
  let f = best.bpm / 60;
  const pow = (g) => pulse(y, r, g).mag + pulse(y, r, 2 * g).mag;
  for (const [span, step] of [[0.02, 0.0005], [0.0007, 0.00003]]) {
    let top = { m: -1 };
    for (let g = f * (1 - span); g <= f * (1 + span); g += f * step) { const m = pow(g); if (m > top.m) top = { m, g }; }
    f = top.g;
  }
  const whole = Math.round(f * 60) / 60;
  if (Math.abs(whole - f) * 60 < 0.06 && pow(whole) > pow(f) * 0.985) f = whole;
  const period = 1 / f;
  // 3. where the beats fall
  let phase = 0, top = -1;
  for (let p = 0; p < period; p += 0.002) { const s = onGrid(y, r, period, p); if (s > top) { top = s; phase = p; } }
  let num = 0, den = 0;
  for (let d = -0.02; d <= 0.0201; d += 0.001) { const w = onGrid(y, r, period, phase + d) ** 6; num += w * d; den += w; }
  phase += num / den;
  // 4. which beat starts the bar: the bass and the harmony change there
  const beats = Math.floor((F.frames / r - phase) / period), score = [0, 0, 0, 0], count = [0, 0, 0, 0];
  const avg = (k) => { const a = Math.max(0, Math.round((phase + k * period) * r)), b = Math.min(F.frames, Math.round((phase + (k + 1) * period) * r)), v = new Float64Array(F.bands); for (let i = a; i < b; i++) for (let j = 0; j < F.bands; j++) v[j] += F.spec[i * F.bands + j] / (b - a || 1); return v; };
  const rows = Array.from({ length: beats }, (_, k) => avg(k)), lowMean = F.low.reduce((a, b) => a + b, 0) / F.low.length || 1;
  for (let k = 1; k < beats; k++) {
    const change = rows[k].reduce((s, v, j) => s + Math.abs(v - rows[k - 1][j]), 0) / F.bands;
    const kick = Math.max(...[-1, 0, 1].map((d) => sample(F.low, (phase + k * period) * r + d))) / lowMean;
    score[k % 4] += change * 4 + Math.min(kick, 12) * 0.12; count[k % 4]++;
  }
  const mean4 = score.map((s, i) => s / (count[i] || 1)), down = mean4.indexOf(Math.max(...mean4));
  // 5. does the tempo hold? compare the beat position along the song
  const piece = Math.round(12 * r), drift = [];
  for (let a = 0; a + piece <= y.length; a += piece) { const p = pulse(y, r, f, a, a + piece); if (p.mag > 0.12) drift.push(p.phase); }
  const ref = drift.length ? [...drift].sort((a, b) => a - b)[drift.length >> 1] : 0, wrap = (d) => ((d + period * 1.5) % period) - period / 2;
  const spread = Math.sqrt(drift.reduce((s, d) => s + wrap(d - ref) ** 2, 0) / (drift.length || 1));
  const bar = period * 4, first = (((phase + down * period + DELAY) % bar) + bar) % bar;
  return { bpm: Math.round(f * 60 * 1000) / 1000, first: Math.round(first * 10000) / 10000, steady: spread < 0.045 && drift.length > 1 };
}

/** Loudness outline for drawing, 0 to 1. */
export function outline(x, points) {
  const step = x.length / points, out = [];
  for (let i = 0; i < points; i++) { let s = 0, n = 0; for (let k = Math.floor(i * step); k < (i + 1) * step; k += 4) { s += x[k] * x[k]; n++; } out.push(Math.sqrt(s / (n || 1))); }
  const top = Math.max(...out, 1e-6);
  return out.map((v) => Math.round((v / top) * 100) / 100);
}

/** The bar lines where the song changes the most, strongest first: good places for a reveal. */
export function findMoments(x, { bpm, first }, most = 6) {
  const F = features(x), bar = 240 / bpm, bars = Math.floor((x.length / RATE - first) / bar), row = Array.from({ length: bars }, () => new Float64Array(F.bands));
  for (let b = 0; b < bars; b++) { const from = Math.max(0, Math.round((first + b * bar) * F.rate)), to = Math.min(F.frames, Math.round((first + (b + 1) * bar) * F.rate)); for (let i = from; i < to; i++) for (let j = 0; j < F.bands; j++) row[b][j] += F.spec[i * F.bands + j] / (to - from || 1); }
  const span = 4, mean = (a, b, j) => { let s = 0; for (let k = a; k < b; k++) s += row[k][j]; return s / (b - a); }, all = [];
  const level = row.map((v) => v.reduce((a, b) => a + b, 0)), usual = [...level].sort((a, b) => a - b)[bars >> 1] ?? 0;
  for (let b = 2; b < bars - 2; b++) {
    const w = Math.min(span, b, bars - b); let change = 0, lift = 0;
    if (level.slice(b, b + w).some((v) => v < usual * 0.4)) continue; // fading out is not a moment
    for (let j = 0; j < F.bands; j++) { const d = mean(b, b + w, j) - mean(b - w, b, j); change += Math.abs(d); lift += d; }
    all.push({ bar: b, time: Math.round((first + b * bar) * 100) / 100, change: change / F.bands, lift: lift / F.bands });
  }
  const out = [];
  for (const m of all.sort((a, b) => b.change - a.change)) if (out.length < most && out.every((o) => Math.abs(o.bar - m.bar) >= span)) out.push(m);
  const top = out[0]?.change || 1;
  return out.map((m) => ({ time: m.time, strength: Math.round((m.change / top) * 100) / 100, energy: Math.abs(m.lift) < 0.4 * m.change ? "similar" : m.lift > 0 ? "rises" : "drops" }));
}

export async function analyse(file) {
  const x = await decode(file, RATE, 1), beat = findBeat(x);
  return { duration: Math.round((x.length / RATE) * 1000) / 1000, wave: outline(x, 1200), ...beat, moments: findMoments(x, beat) };
}

/** Seconds to add to a time in the song to get the same moment in its instrumental,
    and how alike the two recordings are (0 to 1). */
export function lineUp(song, inst, rate) {
  const step = Math.round(rate / 500);
  const att = (x) => { let p = 0, hp = 0; const out = new Float64Array(Math.floor(x.length / step)); for (let i = 0; i < out.length; i++) { let s = 0; for (let k = i * step; k < (i + 1) * step; k++) { hp = 0.75 * (hp + x[k] - (x[k - 1] ?? 0)); s += Math.abs(hp); } const v = Math.log1p((200 * s) / step); out[i] = Math.max(0, v - p); p = p * 0.6 + v * 0.4; } const m = out.reduce((a, b) => a + b, 0) / out.length; return out.map((v) => v - m); };
  const a = att(song), b = att(inst), n = 2 ** Math.ceil(Math.log2(a.length + b.length));
  const ar = new Float64Array(n), ai = new Float64Array(n), br = new Float64Array(n), bi = new Float64Array(n);
  ar.set(a); br.set(b); fft(ar, ai); fft(br, bi);
  for (let i = 0; i < n; i++) { const x = br[i] * ar[i] + bi[i] * ai[i], y = br[i] * ai[i] - bi[i] * ar[i]; br[i] = x; bi[i] = y; } // conjugate, so a second forward pass inverts it
  fft(br, bi);
  let k = 0; for (let i = 1; i < n; i++) if (br[i] > br[k]) k = i;
  const [l, c, r] = [br[(k + n - 1) % n], br[k], br[(k + 1) % n]], fine = (l - r) / (2 * (l - 2 * c + r) || 1);
  const lag = k > n / 2 ? k - n : k, power = (v) => v.reduce((s, q) => s + q * q, 0);
  const i0 = Math.max(0, -lag), i1 = Math.min(a.length, b.length - lag);
  const same = c / n / Math.sqrt((power(a.subarray(i0, i1)) * power(b.subarray(i0 + lag, i1 + lag))) || 1);
  return { offset: Math.round(((lag + fine) * step * 10000) / rate) / 10000, match: Math.round(Math.max(0, Math.min(1, same)) * 100) / 100 };
}

export async function matchInstrumental(song, inst) {
  const [a, b] = await Promise.all([decode(song, RATE, 1), decode(inst, RATE, 1)]);
  return { ...lineUp(a, b, RATE), duration: b.length / RATE };
}

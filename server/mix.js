/* The ad's soundtrack: the song follows the scenes, effects follow the movement. */
import { writeFile, stat } from "node:fs/promises";
import { timing } from "../src/model.js";
import { soundList } from "../src/compose.js";
import { decode, run } from "./audio.js";
import { effect, riser, RATE } from "./effects.js";

const cache = new Map();
async function track(file) {
  const { mtimeMs, size } = await stat(file), key = `${file}|${mtimeMs}|${size}`;
  if (!cache.has(key)) { if (cache.size > 3) cache.delete(cache.keys().next().value); cache.set(key, decode(file, RATE, 2)); }
  try { return await cache.get(key); } catch (e) { cache.delete(key); throw e; }
}

/** Two copies of the sound: as recorded, and muffled. Run forwards and back so both stay in time. */
function muffle(x, hz) {
  const w = Math.tan((Math.PI * hz) / RATE), n = 1 / (1 + Math.SQRT2 * w + w * w), b = w * w * n, a1 = 2 * (w * w - 1) * n, a2 = (1 - Math.SQRT2 * w + w * w) * n, y = Float32Array.from(x);
  for (const dir of [1, -1]) for (let ch = 0; ch < 2; ch++) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let k = 0, i = dir > 0 ? ch : y.length - 2 + ch; k < y.length / 2; k++, i += dir * 2) { const v = y[i], o = b * (v + 2 * x1 + x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = o; y[i] = o; }
  }
  return y;
}

const LEVEL = { soft: { db: -4, open: 0.35 }, full: { db: 0, open: 1 } };

/** Points of [seconds, loudness in dB, openness 0-1] through the ad. */
export function curve(ad) {
  const t = timing(ad), pts = [], glide = t.beat * 0.5;
  t.scenes.forEach(({ scene, start, dur, index }) => {
    const to = scene.music === "soft" ? LEVEL.soft : LEVEL.full, from = scene.music === "full" ? LEVEL.full : LEVEL.soft, next = t.scenes[index + 1]?.scene.music;
    const lead = index ? Math.min(0.02, dur / 4) : 0;
    if (!index && from === LEVEL.soft) { // every ad opens at full strength, then makes room for the words
      const loud = Math.min(t.beat * 3, dur * 0.4);
      pts.push([0, LEVEL.full.db, 1], [loud, LEVEL.full.db, 1], [loud + glide, from.db, from.open]);
    } else pts.push([start + (index && from.open < pts.at(-1)[2] ? glide : lead), from.db, from.open]);
    pts.push([start + dur - (next ? 0.02 : 0), to.db, to.open]);
  });
  return pts;
}

/** Stretches of the ad where the song itself goes quiet. */
export function gaps(x, from = 0) {
  const step = Math.round(RATE * 0.05), quiet = [], n = Math.floor(x.length / 2 / step);
  let since = -1;
  for (let i = 0; i <= n; i++) {
    let s = 0; if (i < n) for (let k = i * step * 2; k < (i + 1) * step * 2; k++) s += x[k] * x[k];
    const low = i < n && Math.sqrt(s / (step * 2)) < 0.012;
    if (low && since < 0) since = i;
    if (!low && since >= 0) { if ((i - since) * 0.05 >= 0.4) quiet.push({ from: from + since * 0.05, to: from + i * 0.05 }); since = -1; }
  }
  return quiet;
}

export async function mix(ad, dir, out) {
  const t = timing(ad), N = Math.ceil(t.total * RATE), y = new Float32Array(N * 2), found = [];
  if (ad.song && N) {
    const cut = async (file, shift) => { const x = await track(`${dir}/${file}`), at = Math.round((t.songStart + shift) * RATE) * 2, part = new Float32Array(N * 2); for (let i = Math.max(0, -at); i < part.length && at + i < x.length; i++) part[i] = x[at + i]; return part; };
    const song = await cut(ad.song.file, 0), inst = ad.song.instrumental ? await cut(ad.song.instrumental, ad.song.instrumentalOffset) : null;
    const base = inst ?? song, dull = muffle(base, 900), pts = curve(ad), fade = Math.round(0.012 * RATE);
    const voice = new Float32Array(N);
    if (inst) for (const { scene, start, dur } of t.scenes) if (scene.vocals) {
      const a = Math.round(start * RATE), b = Math.min(N, Math.round((start + dur) * RATE));
      for (let i = Math.max(0, a - fade); i < Math.min(N, b + fade); i++) voice[i] = Math.max(voice[i], Math.min(1, (i - a + fade) / fade, (b + fade - i) / fade));
    }
    const heard = new Float32Array(N * 2), end = Math.min(t.bar, t.total * 0.2);
    let p = 0;
    for (let i = 0; i < N; i++) {
      const s = i / RATE; while (p < pts.length - 2 && s >= pts[p + 1][0]) p++;
      const [a, b] = [pts[p], pts[Math.min(p + 1, pts.length - 1)]], r = b[0] > a[0] ? Math.min(1, Math.max(0, (s - a[0]) / (b[0] - a[0]))) : 1;
      const open = a[2] + (b[2] - a[2]) * r, gain = 10 ** ((a[1] + (b[1] - a[1]) * r) / 20) * Math.min(1, (t.total - s) / end) ** 1.5, v = voice[i];
      for (let ch = 0; ch < 2; ch++) {
        const k = i * 2 + ch, m = dull[k] + (base[k] - dull[k]) * open;
        heard[k] = m * Math.sqrt(1 - v) + (v ? song[k] * Math.sqrt(v) : 0);
        y[k] = heard[k] * gain * 0.8;
      }
    }
    found.push(...gaps(heard.subarray(0, Math.floor((t.total - end) * RATE) * 2)));
  }
  const add = (x, at, k) => { for (let i = Math.max(0, -at); i < x.length && at + i < N; i++) { y[(at + i) * 2] += x[i] * k; y[(at + i) * 2 + 1] += x[i] * k; } };
  for (const s of soundList(ad)) { const { x, hit } = effect(s.fx); add(x, Math.round(s.at * RATE) - hit, s.level); }
  for (const { scene, start, dur } of t.scenes) if (scene.music === "build") { const len = Math.min(dur, t.bar * 2), x = riser(len); add(x, Math.round((start + dur) * RATE) - x.length, 0.15); }
  const wav = (v) => {
    const b = Buffer.alloc(44 + v.length * 2);
    b.write("RIFF", 0); b.writeUInt32LE(36 + v.length * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
    b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(v.length * 2, 40);
    for (let i = 0; i < v.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v[i])) * 32767), 44 + i * 2);
    return b;
  };
  const limit = (g) => y.map((v) => { const a = Math.abs(v * g); return Math.sign(v) * (a < 0.7 ? a : 0.7 + 0.18 * Math.tanh((a - 0.7) / 0.18)); });
  // bring the whole ad to -14 LUFS, the level video sites play at
  const measure = async (v) => Number(/I:\s+(-?[\d.]+) LUFS\s+Threshold/.exec((await run("ffmpeg", ["-hide_banner", "-i", "-", "-af", "ebur128", "-f", "null", "-"], { input: wav(v) })).err)?.[1] ?? -14);
  let gain = 0.8;
  if (ad.song && t.total > 1) for (let i = 0; i < 2; i++) { const l = await measure(limit(gain)); if (l > -60) gain *= 10 ** ((-14 - l) / 20); }
  gain = Math.min(gain, 8);
  await writeFile(out, wav(limit(gain)));
  return { gaps: found };
}

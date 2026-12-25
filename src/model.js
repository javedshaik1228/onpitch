/* The ad file: its defaults, its timing and the checks made on it.
   Used by the editor, the server and the tests. */
import { SCENES } from "./scenes/index.js";
import { STYLES } from "./motion.js";

export const SHAPES = { wide: { name: "Wide 16:9", W: 1920, H: 1080 } };
export const MUSIC = { soft: "Soft", build: "Building", full: "Full" };
export const FONTS = {
  figtree: { name: "Figtree", family: "Figtree", file: "figtree-latin-wght-normal.woff2", weight: "300 900" },
  anton: { name: "Anton", family: "Anton", file: "anton-latin-400-normal.woff2", weight: "400", heavy: 400 },
  fredoka: { name: "Fredoka", family: "Fredoka", file: "fredoka-latin-600-normal.woff2", weight: "600", heavy: 600 },
  playfair: { name: "Playfair Italic", family: "Playfair", file: "playfair-display-latin-500-italic.woff2", weight: "500", heavy: 500, italic: true },
};

let n = 0;
const newId = () => `s${Date.now().toString(36)}${(n++).toString(36)}`;

export function newScene(type) {
  const d = SCENES[type];
  return { id: newId(), type, bars: d.bars, music: d.music, vocals: false, ...structuredClone(d.defaults) };
}

export function newAd(name) {
  return {
    version: 1, name, shape: "wide", style: "punchy",
    brand: { name, logo: null, accent: "#ff3d7f", light: "#f3f2ee", dark: "#0e0c10", font: "figtree", fontFile: null },
    song: null,
    scenes: ["logo-reveal", "demo", "closing"].map(newScene),
  };
}

/** Song: { file, name, bpm, first, startBar, instrumental, instrumentalOffset, vocals... } */
export function timing(ad) {
  const bpm = ad.song?.bpm ?? 120, beat = 60 / bpm, bar = beat * 4;
  let at = 0;
  const scenes = ad.scenes.map((s, i) => {
    const row = { scene: s, index: i, startBar: at, start: at * bar, dur: s.bars * bar };
    at += s.bars;
    return row;
  });
  return { bpm, beat, bar, bars: at, total: at * bar, scenes, songStart: ad.song ? ad.song.first + ad.song.startBar * bar : 0 };
}

/** What a scene gets to know about its place in the song. */
export function clock(t, row) {
  const k = Math.min(1.25, Math.max(0.6, t.beat / 0.42));
  return { beat: t.beat, bar: t.bar, beats: row.scene.bars * 4, dur: row.dur, u: (s) => s * k, first: row.index === 0, last: row.index === t.scenes.length - 1 };
}

const HEX = /^#[0-9a-f]{6}$/i;
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export const inkOn = (bg, dark = "#111111") => (contrast(bg, "#ffffff") >= contrast(bg, dark) ? "#ffffff" : dark);

/** Reads any ad file safely: unknown values fall back to defaults. */
export function clean(input) {
  const base = newAd("Untitled ad"), ad = { ...base, ...input };
  ad.name = String(ad.name || base.name).slice(0, 80);
  if (!SHAPES[ad.shape]) ad.shape = "wide";
  if (!STYLES[ad.style]) ad.style = "punchy";
  ad.brand = { ...base.brand, ...ad.brand };
  for (const k of ["accent", "light", "dark"]) if (!HEX.test(ad.brand[k])) ad.brand[k] = base.brand[k];
  if (!FONTS[ad.brand.font] && !(ad.brand.font === "custom" && ad.brand.fontFile)) ad.brand.font = "figtree";
  if (ad.song) {
    ad.song = { startBar: 0, first: 0, instrumental: null, instrumentalOffset: 0, ...ad.song };
    ad.song.bpm = Math.min(300, Math.max(40, Number(ad.song.bpm) || 120));
    ad.song.first = Number(ad.song.first) || 0;
    ad.song.startBar = Math.max(0, Math.round(Number(ad.song.startBar) || 0));
  }
  ad.scenes = (Array.isArray(ad.scenes) ? ad.scenes : []).filter((s) => SCENES[s?.type]).map((s) => {
    const d = SCENES[s.type], out = { ...newScene(s.type), ...s };
    if (!/^[a-z0-9]{1,24}$/i.test(out.id)) out.id = newId();
    if (!MUSIC[out.music]) out.music = d.music;
    out.bars = Math.min(32, Math.max(d.min(out, 60 / (ad.song?.bpm ?? 120)), Math.round(Number(out.bars) || d.bars)));
    return out;
  });
  return ad;
}

/** Things worth fixing before rendering, in plain words. */
export function warnings(ad) {
  const t = timing(ad), out = [], b = ad.brand;
  if (!ad.scenes.length) out.push({ text: "Add a scene to start." });
  if (!ad.song) out.push({ text: "No song yet. The ad will only have sound effects.", tab: "song" });
  if (t.total > 60.5) out.push({ text: `The ad is ${Math.round(t.total)} seconds long. Most feeds work best under 60.` });
  if (ad.song?.duration && t.songStart + t.total > ad.song.duration + 0.05) out.push({ text: "The song ends before the ad does. Start it earlier or shorten a scene.", tab: "song" });
  if (contrast(b.light, inkOn(b.light, b.dark)) < 4.5) out.push({ text: "Text will be hard to read on your light background.", tab: "brand" });
  if (contrast(b.accent, b.dark) < 2) out.push({ text: "Your main colour barely shows on the dark background.", tab: "brand" });
  for (const { scene, index, dur } of t.scenes) {
    const say = (text) => out.push({ text: `Scene ${index + 1}: ${text}`, scene: scene.id });
    if (SCENES[scene.type].warn) SCENES[scene.type].warn(scene, dur, t).forEach(say);
  }
  return out;
}

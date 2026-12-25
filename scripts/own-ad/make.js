/* Puts OnPitch's own ad together from the filmed shots: node scripts/own-ad/make.js <folder with song.mp4, scenes.mp4, play.mp4> */
import { copyFile } from "node:fs/promises";
import path from "node:path";
import { create, folder, load, save, ROOT } from "../../server/store.js";
import { run, analyse } from "../../server/audio.js";
import { take } from "../../server/media.js";
import { newScene, warnings, timing } from "../../src/model.js";
import { song } from "./song.js";
const from = process.argv[2], slug = await create("OnPitch ad"), media = folder(slug, "media"), s = song(), wav = path.join(media, "up.wav");
await run("ffmpeg", ["-y", "-v", "error", "-f", "f32le", "-ac", "2", "-ar", String(s.rate), "-i", "-", wav], { input: Buffer.from(s.x.buffer) });
const tune = await take(wav, media, "song", "onpitch-theme.wav"), found = await analyse(path.join(media, tune.file));
const shots = await Promise.all(["song", "scenes", "play"].map(async (n) => { const tmp = path.join(media, `up-${n}.mp4`); await copyFile(path.join(from, `${n}.mp4`), tmp); const v = await take(tmp, media, "clip", `${n}.mp4`); return { file: v.file, kind: v.kind, name: v.name, duration: v.duration }; }));
await copyFile(path.join(ROOT, "editor/icon.svg"), path.join(media, "logo.svg"));
const ad = await load(slug), scene = (type, o) => ({ ...newScene(type), ...o });
Object.assign(ad.brand, { name: "OnPitch", logo: "logo.svg", accent: "#ffb454", light: "#f4f3f0", dark: "#1d1d20" });
ad.song = { file: tune.file, name: tune.name, startBar: 0, ...found };
ad.scenes = [
  scene("closing", { bars: 3, music: "full", claims: "You built it.\nNobody noticed.", title: "Make some noise.", line1: "", line2: "", button: "" }),
  scene("logo-reveal", { bars: 2, music: "soft", tagline: "Product ads, cut to the beat." }),
  scene("demo", { bars: 5, music: "soft", media: shots[0], captions: "Drop in a song.\nIt finds the beat.", zoomAt: 40, zoomBy: 2.2, focusX: 88, focusY: 42 }),
  scene("demo", { bars: 5, music: "build", media: shots[1], bg: "accent", captions: "Drag your scenes.\nType your words.", zoomAt: 60, zoomBy: 1.2, focusX: 58, focusY: 42 }),
  scene("demo", { bars: 4, music: "full", media: shots[2], bg: "dark", layout: "big", captions: "Every cut lands on the beat.", zoom: false }),
  scene("closing", { bars: 4, music: "soft", claims: "No uploads.\nNo subscription.", line1: "Make your pitch.", line2: "Make it move.", button: "Runs on your own computer" }),
];
const done = await save(slug, ad); console.log(slug, `${timing(done).total.toFixed(1)} s`, found.bpm, found.first, warnings(done));

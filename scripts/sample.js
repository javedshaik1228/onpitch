/* Makes a sample ad from generated music and a generated recording, so nothing in it belongs to anyone else. */
import { writeFile, copyFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { create, folder, save, load, ADS, ROOT } from "../server/store.js";
import { run, analyse } from "../server/audio.js";
import { take } from "../server/media.js";
import { song } from "../test/synth.js";

/** A small made-up app. The strip along the bottom counts frames, so tests can read the exact moment shown. */
export async function recording(file, seconds = 14, fps = 60, strip = true) {
  const W = 640, H = 360, frames = [];
  for (let f = 0; f < seconds * fps; f++) {
    const b = Buffer.alloc(W * H * 3, 0xf4), t = f / fps, box = (x, y, w, h, c) => { for (let j = Math.max(0, y | 0); j < Math.min(H, (y + h) | 0); j++) for (let i = Math.max(0, x | 0); i < Math.min(W, (x + w) | 0); i++) { const k = (j * W + i) * 3; b[k] = c >> 16; b[k + 1] = (c >> 8) & 255; b[k + 2] = c & 255; } };
    box(0, 0, 130, H, 0x23232b); for (let i = 0; i < 6; i++) box(18, 30 + i * 34, 60 + ((i * 29) % 36), 10, i === Math.floor(t / 2) % 6 ? 0xffb454 : 0x5a5a66);
    box(156, 26, 190, 18, 0x23232b); box(156, 56, 458, 210, 0xffffff);
    for (let i = 0; i < 9; i++) { const h = 150 * (0.35 + 0.6 * Math.abs(Math.sin(i * 1.7 + 0.6))) * Math.min(1, Math.max(0, t * 1.2 - i * 0.12)) * (1 + 0.08 * Math.sin(t * 3 + i)); box(176 + i * 48, 252 - h, 30, h, i === 6 ? 0xff5b3d : 0x3d6bff); }
    box(156, 280, 140, 44, 0xffffff); box(315, 280, 140, 44, 0xffffff); box(474, 280, 140, 44, 0xffffff); for (let i = 0; i < 3; i++) box(168 + i * 159, 298, 30 + ((t * 20 + i * 25) % 84), 9, 0x23232b);
    if (strip) for (let i = 0; i < 12; i++) box(i * 53.33, 338, 53.33, 22, (f >> i) & 1 ? 0xffffff : 0x000000);
    frames.push(b);
  }
  await run("ffmpeg", ["-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${W}x${H}`, "-r", String(fps), "-i", "-", "-vf", "scale=1920:1080:flags=neighbor", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "12", "-pix_fmt", "yuv420p", file], { input: Buffer.concat(frames) });
}

export async function sample(name = "Sample ad") {
  await mkdir(ADS, { recursive: true });
  const slug = await create(name), dir = folder(slug, "media"), raw = path.join(dir, "raw.f32"), rate = 44100, x = song({ bpm: 118, first: 0.6, seconds: 48, rate });
  await writeFile(raw, Buffer.from(x.buffer)); await run("ffmpeg", ["-y", "-v", "error", "-f", "f32le", "-ar", String(rate), "-ac", "1", "-i", raw, path.join(dir, "up.wav")]); await rm(raw);
  await recording(path.join(dir, "up.mp4"));
  const s = await take(path.join(dir, "up.wav"), dir, "song", "sample-beat.wav"), v = await take(path.join(dir, "up.mp4"), dir, "clip", "sample-app.mp4"), ad = await load(slug);
  await copyFile(path.join(ROOT, "editor/icon.svg"), path.join(dir, "logo.svg"));
  Object.assign(ad.brand, { name: "OnPitch", accent: "#ffb454", light: "#f4f3f0", dark: "#1d1d20", logo: "logo.svg" });
  ad.song = { file: s.file, name: s.name, startBar: 2, ...(await analyse(path.join(dir, s.file))) };
  Object.assign(ad.scenes[0], { tagline: "Product ads, cut to the beat.", bars: 2, music: "build" });
  Object.assign(ad.scenes[1], { media: { file: v.file, kind: v.kind, name: v.name, duration: v.duration }, captions: "Open the app.\nSee the day.", address: "OnPitch", focusX: 76, focusY: 40 });
  Object.assign(ad.scenes[2], { claims: "No uploads.\nNo subscription.", line1: "Make your pitch.", line2: "Make it move.", button: "Runs on your own computer" });
  await save(slug, ad); return slug;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) console.log(`Made ads/${await sample()}. Open it in the editor.`);

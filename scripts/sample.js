/* Makes a sample ad from generated music and a generated recording, so nothing in it belongs to anyone else. */
import { writeFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { create, folder, save, load, ADS } from "../server/store.js";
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
  await writeFile(path.join(dir, "logo.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#ff5b3d"/><path d="M28 66V44M50 72V28M72 66V52" stroke="#fff" stroke-width="11" stroke-linecap="round"/></svg>');
  Object.assign(ad.brand, { name: "Tally", accent: "#ff5b3d", logo: "logo.svg" });
  ad.song = { file: s.file, name: s.name, startBar: 2, ...(await analyse(path.join(dir, s.file))) };
  Object.assign(ad.scenes[0], { tagline: "Your numbers, at a glance.", bars: 2, music: "build" });
  Object.assign(ad.scenes[1], { media: { file: v.file, kind: v.kind, name: v.name, duration: v.duration }, captions: "Open the app.\nSee the day.", address: "tally.example", focusX: 76, focusY: 40 });
  Object.assign(ad.scenes[2], { claims: "No setup.\nNo sign-up.", line1: "Stop guessing.", line2: "Start counting.", button: "tally.example" });
  await save(slug, ad); return slug;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) console.log(`Made ads/${await sample()}. Open it in the editor.`);

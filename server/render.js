/* Makes the finished video: mix, page, clips, then the HyperFrames renderer. */
import { spawn } from "node:child_process";
import { mkdir, writeFile, copyFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { build, extraFonts } from "../src/compose.js";
import { SCENES } from "../src/scenes/index.js";
import { timing, FONTS } from "../src/model.js";
import { mix } from "./mix.js";
import { run } from "./audio.js";
import { info } from "./media.js";
import { folder, load, slugOf, problem, ROOT } from "./store.js";

const pkg = createRequire(import.meta.url).resolve("hyperframes/package.json");
const HYPERFRAMES = path.join(path.dirname(pkg), "bin/hyperframes.mjs");
const jobs = new Map();
const QUALITY = { draft: { fps: 30, quality: "draft" }, final: { fps: 60, quality: "high" } };

/** Writes everything the renderer needs into one folder. */
export async function prepare(slug, ad, dir) {
  await rm(dir, { recursive: true, force: true });
  await mkdir(path.join(dir, "assets"), { recursive: true });
  const media = folder(slug, "media"), t = timing(ad), used = new Set([ad.brand.logo, ad.brand.fontFile].filter(Boolean)), page = structuredClone(ad);
  for (const { scene, dur, index } of t.scenes) {
    const clip = SCENES[scene.type].clip?.(scene, t.beat), length = dur - (clip?.lead ?? 0), out = page.scenes[index];
    for (const f of SCENES[scene.type].files?.(scene) ?? []) used.add(f);
    if (!clip) { if (scene.media) used.add(scene.media.file); continue; }
    // cut to the exact length, holding the last frame if the recording is short
    const file = `clip-${index}.mp4`, from = Math.min(clip.from, Math.max(0, clip.duration - 0.1));
    await run("ffmpeg", ["-y", "-v", "error", "-ss", String(from), "-i", path.join(media, clip.file), "-an", "-vf", `fps=60,tpad=stop_mode=clone:stop_duration=${length.toFixed(3)}`, "-t", (length + 0.05).toFixed(3), "-c:v", "libx264", "-preset", "veryfast", "-crf", "14", "-g", "30", "-pix_fmt", "yuv420p", path.join(dir, "assets", file)]);
    out.media.file = file; out.clipStart = 0;
  }
  for (const f of used) await copyFile(path.join(media, f), path.join(dir, "assets", f));
  for (const font of [FONTS[ad.brand.font], ...extraFonts(ad)].filter(Boolean)) await copyFile(path.join(ROOT, "editor/fonts", font.file), path.join(dir, "assets", font.file));
  const sound = await mix(ad, media, path.join(dir, "assets/music.wav"));
  const asset = (f) => `assets/${encodeURIComponent(f)}`;
  await writeFile(path.join(dir, "index.html"), build(page, { asset, fontUrl: asset, audio: "assets/music.wav" }));
  return { total: t.total, ...sound };
}

export function hyperframes(args, dir, onText = () => {}, job = {}) {
  return new Promise((ok, fail) => {
    const p = spawn(process.execPath, [HYPERFRAMES, ...args], { cwd: dir, windowsHide: true, env: { ...process.env, HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1" } });
    job.process = p; let text = "";
    const read = (d) => { text = (text + d).slice(-20000); onText(String(d)); };
    p.stdout.on("data", read); p.stderr.on("data", read);
    p.on("error", fail);
    p.on("close", (code) => (code ? fail(Object.assign(new Error("The renderer stopped with an error."), { detail: text.slice(-1500) })) : ok(text)));
  });
}

export async function start(slug, quality = "final") {
  if ([...jobs.values()].some((j) => j.state === "working")) throw problem(409, "A video is already rendering. Wait for it or cancel it.");
  const q = QUALITY[quality] ?? QUALITY.final, id = Date.now().toString(36), job = { id, slug, state: "working", step: "Mixing the sound", progress: 0, started: Date.now() };
  jobs.set(id, job);
  job.done = (async () => {
    const dir = folder(slug, ".build");
    try {
      const ad = await load(slug);
      if (!ad.scenes.length) throw problem(422, "Add a scene first.");
      const { total } = await prepare(slug, ad, dir);
      if (job.state !== "working") return;
      const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-"), file = `${slugOf(ad.name)}-${stamp}${quality === "draft" ? "-draft" : ""}-${id.slice(-3)}.mp4`;
      await mkdir(folder(slug, "renders"), { recursive: true });
      job.step = "Drawing the frames";
      await hyperframes(["render", "--fps", String(q.fps), "--quality", q.quality, "--output", folder(slug, "renders", file)], dir, (s) => {
        const all = [...s.matchAll(/(\d{1,3})\s?%/g)].map((m) => Number(m[1])).filter((n) => n <= 100);
        if (all.length) job.progress = Math.max(job.progress, all.at(-1) / 100);
      }, job);
      const made = await info(folder(slug, "renders", file));
      if (Math.abs(made.duration - total) > 0.15 || !made.audio) throw new Error("The finished video does not match the ad's length or has no sound.");
      Object.assign(job, { state: "done", progress: 1, file, seconds: Math.round((Date.now() - job.started) / 1000) });
    } catch (e) {
      if (job.state === "working") Object.assign(job, { state: "failed", error: e.message, detail: e.detail });
    }
  })();
  return job;
}
export const status = (id) => { const j = jobs.get(id); if (!j) throw problem(404, "No such render."); const { process: _, done: __, ...rest } = j; return rest; };
export async function cancel(id) {
  const j = jobs.get(id); if (!j) throw problem(404, "No such render.");
  if (j.state !== "working") return;
  j.state = "cancelled";
  const pid = j.process?.pid;
  if (!pid) return;
  if (process.platform === "win32") await run("taskkill", ["/pid", String(pid), "/t", "/f"]).catch(() => {}); // the renderer starts its own browser
  else j.process.kill("SIGTERM");
}

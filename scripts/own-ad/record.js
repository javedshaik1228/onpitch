/* Films the real editor for OnPitch's own ad: node scripts/own-ad/record.js <song|scenes|play> <out.mp4> <folder for the filmed ads>
   The page's clock is moved by hand, one frame at a time, so the film is smooth however slow the computer is. */
import { spawn } from "node:child_process";
import { readdir, copyFile, writeFile, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import puppeteer from "puppeteer-core";
const [take, out, ads] = process.argv.slice(2), FPS = 60, BAR = 240 / 128;
process.env.ONPITCH_ADS = path.join(path.resolve(ads), take);
const { serve } = await import("../../server/index.js"), store = await import("../../server/store.js"), { run, analyse } = await import("../../server/audio.js"), { take: accept } = await import("../../server/media.js"), { recording } = await import("../sample.js"), { song } = await import("./song.js");

// a made-up product to make an ad for
const slug = await store.create("Tally launch"), media = store.folder(slug, "media"), wav = path.join(media, "up.wav"), s = song();
await run("ffmpeg", ["-y", "-v", "error", "-f", "f32le", "-ac", "2", "-ar", String(s.rate), "-i", "-", wav], { input: Buffer.from(s.x.buffer) });
await recording(path.join(media, "up.mp4"), 14, 60, false);
const clip = await accept(path.join(media, "up.mp4"), media, "clip", "tally-app.mp4"), ad = await store.load(slug);
await writeFile(path.join(media, "logo.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#ff5b3d"/><path d="M28 66V44M50 72V28M72 66V52" stroke="#fff" stroke-width="11" stroke-linecap="round"/></svg>');
Object.assign(ad.brand, { name: "Tally", accent: "#ff5b3d", logo: "logo.svg" });
Object.assign(ad.scenes[0], { tagline: "Your numbers, at a glance.", music: "build" });
Object.assign(ad.scenes[1], { media: { file: clip.file, kind: clip.kind, name: clip.name, duration: clip.duration }, captions: "Open the app.\nSee the day.", address: "tally.example", focusX: 70, focusY: 38 });
Object.assign(ad.scenes[2], { claims: "No setup.\nNo sign-up.", line1: "Stop guessing.", line2: "Start counting.", button: "tally.example" });
if (take !== "song") { await copyFile(wav, path.join(media, "launch-day.wav")); ad.song = { file: "launch-day.wav", name: "launch-day.wav", ...(await analyse(wav)), startBar: 13 }; }
if (take === "scenes") { ad.scenes[0].tagline = ""; ad.scenes.splice(1, 0, ad.scenes.shift()); }
await store.save(slug, ad);

const server = await serve(0), url = `http://localhost:${server.address().port}/#${slug}`;
const cache = path.join(os.homedir(), ".cache/hyperframes/chrome/chrome-headless-shell"), newest = (await readdir(cache)).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1), files = await readdir(path.join(cache, newest), { recursive: true });
const browser = await puppeteer.launch({ executablePath: path.join(cache, newest, files.find((f) => /chrome-headless-shell(\.exe)?$/.test(f))), headless: "shell", args: ["--mute-audio", "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required"] });
try {
  const page = await browser.newPage(); page.on("pageerror", (e) => console.error("page:", e.message));
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 2 });
  await page.evaluateOnNewDocument(() => {
    let t = 0; performance.now = () => t; window.setClock = (v) => { t = v * 1000; };
    HTMLMediaElement.prototype.play = function () { return Promise.resolve(); }; // sound and film are moved by the clock instead
    const real = window.fetch; window.gate = Promise.resolve();
    window.fetch = async (...a) => { const r = await real(...a); if (String(a[0]).includes("/media?use=song")) await window.gate; return r; };
  });
  await page.goto(url); await page.waitForFunction(() => document.getElementById("sound").textContent === "" && document.getElementById("frame").contentDocument?.getAnimations().length > 0, { timeout: 30000 });
  await new Promise((r) => setTimeout(r, 1200));
  await page.evaluate(() => { const c = document.createElement("div"); c.id = "cursor"; c.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24"><path d="M4 2l15 12-6.7.8L9 21z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg><span></span>'; c.style.cssText = "position:fixed;left:0;top:0;z-index:99;pointer-events:none;filter:drop-shadow(0 3px 5px #0008)"; c.lastChild.style.cssText = "position:absolute;left:24px;top:22px;padding:7px 12px;border-radius:8px;background:#fff;color:#1d1d20;font-weight:700;white-space:nowrap;display:none"; document.body.append(c); });
  const mid = (sel, i = 0, fx = 0.5) => page.evaluate((q, k, f) => { const b = [...document.querySelectorAll(q)].at(k).getBoundingClientRect(); return [b.left + b.width * f, b.top + b.height / 2]; }, sel, i, fx);
  const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * x * (x * (x * 6 - 15) + 10); };
  let at = [760, 420], path0 = [], carry = null;
  /** go(t0, t1, target): the pointer travels between two times. */
  const pos = (t) => { let p = path0[0]?.from ?? at; for (const m of path0) if (t >= m.t0) { const k = smooth((t - m.t0) / (m.t1 - m.t0)); p = [m.from[0] + (m.to[0] - m.from[0]) * k, m.from[1] + (m.to[1] - m.from[1]) * k - Math.sin(k * Math.PI) * 14]; } return p; };
  const go = (t0, t1, to) => { path0.push({ t0, t1, from: at, to }); at = to; };
  const steps = [], when = (t, fn) => steps.push({ t, fn });
  let bars = 5;
  if (take === "song") {
    await page.click('[data-tab="song"]'); const drop = await mid("#panel .drop"); at = [500, 560]; carry = "launch-day.wav";
    go(0.35, 1.7, drop); const data = (await readFile(wav)).toString("base64");
    await page.evaluate((b) => { window.songFile = new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], "launch-day.wav"); }, data);
    when(1.45, () => page.evaluate(() => document.querySelector("#panel .drop").dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true }))));
    when(BAR, () => { carry = null; return page.evaluate(() => { window.gate = new Promise((r) => (window.openGate = r)); const d = new DataTransfer(); d.items.add(window.songFile); document.querySelector("#panel .drop").dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: d })); }); });
    when(BAR * 1.5, async () => { await page.evaluate(() => window.openGate()); await page.waitForSelector("#songmap", { timeout: 20000 }); });
    when(BAR * 1.75, async () => { go(BAR * 1.8, BAR * 2.7, await mid("#songmap", 0, 0.3)); });
    when(BAR * 2.75, async () => { await page.mouse.move(...(await mid("#songmap", 0, 0.3))); await page.mouse.down(); const to = await mid("#songmap", 0, 0.55); go(BAR * 2.8, BAR * 3.6, to); });
    when(BAR * 3.65, () => page.mouse.up()); when(BAR * 3.7, async () => { go(BAR * 3.7, BAR * 4.2, await mid("#listen")); });
    when(BAR * 4.25, () => page.click("#listen"));
  } else if (take === "scenes") {
    at = [820, 330]; const b = await mid(".block", 1, 0.4), x = await mid(".block", 0, 0.02);
    go(0.3, BAR * 0.95, b); when(BAR, async () => { await page.mouse.move(...b); await page.mouse.down(); go(BAR, BAR * 1.9, [x[0] + 60, b[1] - 4]); });
    when(BAR * 2, async () => { await page.mouse.up(); }); when(BAR * 2.1, async () => { go(BAR * 2.1, BAR * 2.9, await mid("#panel input", 2, 0.3)); });
    when(BAR * 2.96, async () => { await page.mouse.click(...(await mid("#panel input", 2, 0.3))); });
    const text = "Your numbers, at a glance."; [...text].forEach((c, i) => when(BAR * 3 + 0.15 + i * 0.085, () => page.keyboard.type(c)));
  } else {
    bars = 4; at = await mid("#play"); path0.push({ t0: 0, t1: 0.01, from: at, to: at }); await page.evaluate(() => { document.getElementById("home").click(); });
    when(0, () => page.evaluate(() => document.getElementById("play").click())); go(0.3, 1.5, [560, 690]);
  }
  steps.sort((a, b) => a.t - b.t); // steps may add moves, never earlier steps
  const film = spawn("ffmpeg", ["-y", "-v", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "14", "-pix_fmt", "yuv420p", out], { stdio: ["pipe", "inherit", "inherit"] });
  const frames = Math.round((bars * BAR + 0.1) * FPS); let last = null;
  for (let f = 0; f < frames; f++) {
    const t = f / FPS; await page.evaluate((v) => window.setClock(v), t);
    while (steps.length && steps[0].t <= t + 1e-6) await steps.shift().fn();
    const p = pos(t); if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.05) await page.mouse.move(...p); last = p;
    await page.evaluate(async (x, y, name, play) => {
      const c = document.getElementById("cursor"); c.style.transform = `translate(${x - 5}px, ${y - 3}px)`; c.lastChild.style.display = name ? "block" : "none"; c.lastChild.textContent = name ?? "";
      const frame = () => new Promise((r) => requestAnimationFrame(r)); await frame(); await frame();
      if (play) for (const v of document.getElementById("frame").contentDocument.querySelectorAll("video")) if (v.seeking) await Promise.race([new Promise((r) => v.addEventListener("seeked", r, { once: true })), new Promise((r) => setTimeout(r, 400))]);
    }, p[0], p[1], carry, take === "play");
    const shot = await page.screenshot({ type: "jpeg", quality: 93, optimizeForSpeed: true });
    if (!film.stdin.write(shot)) await new Promise((r) => film.stdin.once("drain", r));
  }
  film.stdin.end(); await new Promise((ok, no) => film.on("close", (c) => (c ? no(new Error("The film could not be saved.")) : ok()))); console.log(`${take}: ${frames} frames`);
} finally { await browser.close(); server.closeAllConnections(); server.close(); }

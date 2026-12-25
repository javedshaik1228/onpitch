/* Films the real editor while it builds OnPitch's own ad:
   node scripts/own-ad/record.js <song|scenes|look|play> <out.mp4> <folder for the filmed ads> <song file> <time of the song's big moment, in seconds>
   The page's clock is moved by hand, one frame at a time, so the film is smooth however slow the computer is. */
import { spawn } from "node:child_process";
import { copyFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { launch } from "../../server/browser.js";
import { ownAd, INTRO_BAR } from "./ad.js";
const [take, out, ads, songFile, moment] = process.argv.slice(2), FPS = 60, BAR = 2, SONG = `on-melancholy-hill${path.extname(songFile)}`;
process.env.ONPITCH_ADS = path.join(path.resolve(ads), `${take}-${Date.now().toString(36)}`);
const { serve } = await import("../../server/index.js"), store = await import("../../server/store.js"), { analyse } = await import("../../server/audio.js");

const slug = await store.create("OnPitch ad"), media = store.folder(slug, "media"), found = await analyse(songFile);
await copyFile(songFile, path.join(media, SONG)); await copyFile(path.join(store.ROOT, "editor/icon.svg"), path.join(media, "logo.svg"));
// recordings of the editor stand in for the films that are being made here
const still = { file: "editor.png", poster: "editor.png", kind: "image", name: "editor.mp4", duration: 0 };
const ad = ownAd({ song: { file: SONG, name: "on-melancholy-hill.mp3", ...found, startBar: Math.round((Number(moment) - found.first) / (240 / found.bpm)) - INTRO_BAR }, shots: { song: still, scenes: still, look: still, play: still }, stills: [still] });
if (take === "song") ad.song = null;
if (take === "scenes") ad.scenes = [ad.scenes[0], ad.scenes[2], ad.scenes[3]];
if (take === "look") { ad.brand.accent = "#ff3d7f"; Object.assign(ad.scenes[2], { bg: "accent", logo: false }); ad.scenes = [ad.scenes[2], ...ad.scenes.filter((_, i) => i !== 2)]; }
await copyFile(path.join(store.ROOT, "editor/icon.svg"), path.join(media, "editor.png"));
await store.save(slug, ad);

const server = await serve(0), url = `http://localhost:${server.address().port}/#${slug}`, browser = await launch();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  const page = await browser.newPage(); page.on("pageerror", (e) => console.error("page:", e.message));
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 2 });
  await page.evaluateOnNewDocument(() => {
    let t = 0; performance.now = () => t; window.setClock = (v) => { t = v * 1000; };
    HTMLMediaElement.prototype.play = function () { return Promise.resolve(); }; // sound and film are moved by the clock instead
    const real = window.fetch; window.gate = Promise.resolve();
    window.fetch = async (...a) => { const r = await real(...a); if (String(a[0]).includes("/media?use=song")) await window.gate; return r; };
  });
  const settled = async () => { await page.waitForFunction(() => document.getElementById("sound").textContent === "" && document.getElementById("frame").contentDocument?.getAnimations().length > 0, { timeout: 60000 }); await sleep(900); };
  await page.goto(url); await settled();
  await writeFile(path.join(media, "editor.png"), await page.screenshot({ type: "png" })); await page.reload(); await settled();
  await page.evaluate(() => { const c = document.createElement("div"); c.id = "cursor"; c.popover = "manual"; c.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24"><path d="M4 2l15 12-6.7.8L9 21z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg><span></span>'; c.style.cssText = "position:fixed;inset:0 auto auto 0;margin:0;border:0;padding:0;background:none;overflow:visible;pointer-events:none;filter:drop-shadow(0 3px 5px #0008)"; c.lastChild.style.cssText = "position:absolute;left:24px;top:22px;padding:7px 12px;border-radius:8px;background:#fff;color:#1d1d20;font-weight:700;white-space:nowrap;display:none"; document.body.append(c); c.showPopover(); });
  const onTop = () => page.evaluate(() => { const c = document.getElementById("cursor"); c.hidePopover(); c.showPopover(); }); // above an open menu too
  const mid = (sel, i = 0, fx = 0.5) => page.evaluate((q, k, f) => { const b = [...document.querySelectorAll(q)].at(k).getBoundingClientRect(); return [b.left + b.width * f, b.top + b.height / 2]; }, sel, i, fx);
  const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * x * (x * (x * 6 - 15) + 10); };
  let at = [760, 420], path0 = [], carry = null;
  const pos = (t) => { let p = path0[0]?.from ?? at; for (const m of path0) if (t >= m.t0) { const k = smooth((t - m.t0) / (m.t1 - m.t0)); p = [m.from[0] + (m.to[0] - m.from[0]) * k, m.from[1] + (m.to[1] - m.from[1]) * k - Math.sin(k * Math.PI) * 14]; } return p; };
  /** go(t0, t1, target): the pointer travels between two times. */
  const go = (t0, t1, to) => { path0.push({ t0, t1, from: at, to }); at = to; };
  const steps = [], when = (t, fn) => steps.push({ t, fn }), click = async (sel, i = 0) => page.mouse.click(...(await mid(sel, i)));
  let bars = 4;
  if (take === "song") {
    bars = 3; await page.click('[data-tab="song"]'); at = [500, 560]; carry = "on-melancholy-hill.mp3";
    go(0.3, 1.8, await mid("#panel .drop"));
    await page.evaluate(async (from, name) => { window.songFile = new File([await (await fetch(from)).blob()], name); }, `/ads/${slug}/media/${SONG}`, "on-melancholy-hill.mp3");
    when(1.5, () => page.evaluate(() => document.querySelector("#panel .drop").dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true }))));
    when(BAR, () => { carry = null; return page.evaluate(() => { window.gate = new Promise((r) => (window.openGate = r)); const d = new DataTransfer(); d.items.add(window.songFile); document.querySelector("#panel .drop").dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: d })); }); });
    when(2.6, async () => { await page.evaluate(() => window.openGate()); await page.waitForSelector("#songmap", { timeout: 60000 }); });
    when(2.75, async () => { go(2.8, 3.5, await mid("#songmap", 0, 0.12)); });
    when(3.6, async () => { await page.mouse.move(...(await mid("#songmap", 0, 0.12))); await page.mouse.down(); go(3.65, 4.6, await mid("#songmap", 0, 0.417)); });
    when(4.65, () => page.mouse.up()); when(4.7, async () => { go(4.7, 5.2, await mid("#listen")); }); when(5.25, () => page.click("#listen"));
  } else if (take === "scenes") {
    await click(".block", 1); await sleep(600); at = [700, 330];
    go(0.2, 0.9, await mid("#adder")); when(1, async () => { await click("#adder"); await onTop(); go(1.05, 1.75, await mid('#add [data-type="sound-bars"]')); });
    when(BAR, async () => { await click('#add [data-type="sound-bars"]'); await sleep(500); }); when(2.1, async () => { go(2.1, 2.7, await mid(".block", 2, 0.4)); });
    when(2.75, async () => { const b = await mid(".block", 2, 0.4), wide = (await mid(".block", 1, 1))[0] - (await mid(".block", 1, 0))[0]; await page.mouse.move(...b); await page.mouse.down(); go(2.8, 3.8, [b[0] - wide * 1.05, b[1] - 4]); });
    when(BAR * 2, async () => { await page.mouse.up(); await sleep(400); }); when(4.1, async () => { go(4.1, 4.75, await mid("#panel input", 0, 0.4)); });
    when(4.85, async () => page.mouse.click(...(await mid("#panel input", 0, 0.4)), { count: 3 }));
    [..."Like this."].forEach((c, i) => when(5.2 + i * 0.13, () => page.keyboard.type(c)));
  } else if (take === "look") {
    await page.click('[data-tab="brand"]'); await sleep(300); at = [760, 330]; go(0.1, 0.55, await mid("#panel input[type=color]"));
    ["#c04dff", "#4d7dff", "#23c48e", "#ffb454"].forEach((c, i) => when(0.75 + i * 0.4, async () => { await page.evaluate((v) => { const n = document.querySelector("#panel input[type=color]"); n.value = v; n.dispatchEvent(new Event("input", { bubbles: true })); }, c); await sleep(500); }));
    when(2.02, async () => { go(2.02, 2.45, await mid("#style button", 1)); }); when(2.5, async () => { await click("#style button", 1); await sleep(700); });
    when(3.4, async () => { go(3.4, 3.9, await mid("#style button", 2)); }); when(4, async () => { await click("#style button", 2); await sleep(700); });
    when(4.9, async () => { go(4.9, 5.4, await mid("#shape button", 1)); }); when(5.5, async () => { await click("#shape button", 1); await sleep(700); }); when(5.9, () => { go(5.9, 7, [760, 560]); });
  } else {
    bars = 2; at = await mid("#play"); path0.push({ t0: 0, t1: 0.01, from: at, to: at });
    await page.evaluate((k) => { const r = document.getElementById("ruler"), b = document.getElementById("track").getBoundingClientRect(); r.setPointerCapture = () => {}; r.dispatchEvent(new PointerEvent("pointerdown", { clientX: b.left + b.width * k })); r.onpointermove = null; }, 4 / ad.scenes.reduce((n, s) => n + s.bars, 0)); await sleep(500);
    when(0, () => page.evaluate(() => document.getElementById("play").click())); go(0.3, 1.5, [560, 690]);
  }
  steps.sort((a, b) => a.t - b.t); // steps may add moves, never earlier steps
  const film = spawn("ffmpeg", ["-y", "-v", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "14", "-pix_fmt", "yuv420p", out], { stdio: ["pipe", "inherit", "inherit"] });
  const frames = Math.round((bars * BAR + 0.1) * FPS); let last = null;
  for (let f = 0; f < frames; f++) {
    const t = f / FPS; await page.evaluate((v) => window.setClock(v), t);
    while (steps.length && steps[0].t <= t + 1e-6) await steps.shift().fn();
    const p = pos(t); if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.05) await page.mouse.move(...p); last = p;
    await page.evaluate(async (x, y, name) => {
      const c = document.getElementById("cursor"); c.style.transform = `translate(${x - 5}px, ${y - 3}px)`; c.lastChild.style.display = name ? "block" : "none"; c.lastChild.textContent = name ?? "";
      const frame = () => new Promise((r) => requestAnimationFrame(r)); await frame(); await frame();
    }, p[0], p[1], carry);
    const shot = await page.screenshot({ type: "jpeg", quality: 93, optimizeForSpeed: true });
    if (!film.stdin.write(shot)) await new Promise((r) => film.stdin.once("drain", r));
  }
  film.stdin.end(); await new Promise((ok, no) => film.on("close", (c) => (c ? no(new Error("The film could not be saved.")) : ok()))); console.log(`${take}: ${frames} frames`);
} finally { await browser.close(); server.closeAllConnections(); server.close(); }

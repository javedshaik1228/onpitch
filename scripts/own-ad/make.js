/* Puts OnPitch's own ad together:
   node scripts/own-ad/make.js <folder with song.mp4, scenes.mp4, look.mp4, play.mp4> <song file> <time of the song's big moment, in seconds> [tall] */
import { copyFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { create, folder, save, ROOT } from "../../server/store.js";
import { analyse } from "../../server/audio.js";
import { take } from "../../server/media.js";
import { serve } from "../../server/index.js";
import { build } from "../../src/compose.js";
import { warnings, timing, clean } from "../../src/model.js";
import { launch } from "../../server/browser.js";
import { ownAd, INTRO_BAR } from "./ad.js";
const [from, songFile, moment, shape] = process.argv.slice(2), slug = await create("OnPitch ad"), media = folder(slug, "media");
const bring = async (file, use, name) => { const tmp = path.join(media, `up-${name}`); await copyFile(file, tmp); return take(tmp, media, use, name); };
await copyFile(path.join(ROOT, "editor/icon.svg"), path.join(media, "logo.svg"));
const [tune, found, ...films] = await Promise.all([bring(songFile, "song", path.basename(songFile)), analyse(songFile), ...["song", "scenes", "look", "play"].map((n) => bring(path.join(from, `${n}.mp4`), "clip", `${n}.mp4`))]);
const shots = Object.fromEntries(["song", "scenes", "look", "play"].map((n, i) => [n, films[i]])), song = { file: tune.file, name: tune.name, ...found, startBar: Math.round((Number(moment) - found.first) / (240 / found.bpm)) - INTRO_BAR };
const ad = clean({ ...ownAd({ song, shots }), shape: "wide" }), t = timing(ad);

// a still of every scene, for the ring that shows them all
const server = await serve(0), base = `http://localhost:${server.address().port}`, browser = await launch(), stills = [];
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 0.5 });
  await page.goto(`${base}/icon.svg`); await page.goto(`${base}/index.html`); await page.setContent(build(ad, { asset: (f) => `${base}/ads/${slug}/media/${encodeURIComponent(f)}`, fontUrl: (f) => `${base}/fonts/${f}` }));
  await page.evaluate(() => document.fonts.ready);
  for (const { scene, start, dur } of t.scenes) {
    if (scene.type === "clip-ring") continue;
    const share = { "sound-bars": 0.02, "colour-cuts": 0.2, demo: 0.45 }[scene.type] ?? 0.64;
    await page.evaluate(async (at) => {
      for (const a of document.getAnimations()) a.currentTime = at * 1000;
      for (const v of document.querySelectorAll("video")) { const s = at - Number(v.dataset.start); if (s < 0 || s > Number(v.dataset.duration)) continue; if (v.readyState < 1) await new Promise((r) => (v.onloadedmetadata = r)); v.currentTime = s; await new Promise((r) => (v.onseeked = r)); }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, start + dur * share);
    const file = `still-${stills.length + 1}.png`; await writeFile(path.join(media, file), await page.screenshot({ type: "png" })); stills.push({ file, poster: file, kind: "image", name: file });
  }
} finally { await browser.close(); server.closeAllConnections(); server.close(); }
// neighbours in the ring should look different
const mixed = stills.filter((_, i) => i % 2 === 0).concat(stills.filter((_, i) => i % 2));
const done = await save(slug, { ...ownAd({ song, shots, stills: mixed }), shape: shape === "tall" ? "tall" : "wide", ...(shape === "tall" ? { name: "OnPitch ad vertical" } : {}) });
console.log(slug, `${t.total.toFixed(1)} s, ${found.bpm} beats a minute, the name arrives at ${(t.scenes[2].start + t.songStart).toFixed(2)} s of the song`, warnings(done));

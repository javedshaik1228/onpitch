/* Stills from an ad on one sheet, so an AI tool can see what it made. */
import { build } from "../src/compose.js";
import { SCENES } from "../src/scenes/index.js";
import { timing, SHAPES } from "../src/model.js";
import { launch } from "./browser.js";
import { problem } from "./store.js";

/** Shares of a scene at which its text has arrived. */
const SETTLED = { "sound-bars": [0.1, 0.85], "colour-cuts": [0.1, 0.9], demo: [0.42], closing: [0.3, 0.92], "clip-ring": [0.75] };
export const settled = (ad) => timing(ad).scenes.flatMap((r) => (SETTLED[r.scene.type] ?? [0.72]).map((k) => r.start + r.dur * k));

let queue = Promise.resolve();
export const look = (...a) => (queue = queue.catch(() => {}).then(() => draw(...a)));
async function draw(ad, base, slug, times) {
  const t = timing(ad), { W, H } = SHAPES[ad.shape], at = (Array.isArray(times) && times.length ? times.map(Number).filter((x) => x >= 0 && x < t.total) : settled(ad)).slice(0, 24);
  if (!at.length) throw problem(422, ad.scenes.length ? `Those times are outside the ad, which is ${t.total.toFixed(1)} seconds long.` : "Add a scene first.");
  const w = H > W ? 300 : 560, k = w / W, h = Math.round(H * k), cols = Math.min(at.length, H > W ? 6 : 3), browser = await launch();
  try {
    const page = await browser.newPage(), shots = [];
    await page.setViewport({ width: W, height: H, deviceScaleFactor: k }); await page.goto(`${base}/icon.svg`); await page.goto(`${base}/index.html`);
    await page.setContent(build(ad, { asset: (f) => `${base}/ads/${slug}/media/${encodeURIComponent(f)}`, fontUrl: (f) => `${base}/fonts/${f}` }));
    await page.evaluate(() => document.fonts.ready);
    for (const s of at) {
      await page.evaluate(async (now) => {
        for (const a of document.getAnimations()) a.currentTime = now * 1000;
        const wait = (v, e) => new Promise((r) => { v.addEventListener(e, r, { once: true }); setTimeout(r, 5000); });
        for (const v of document.querySelectorAll("video")) { const q = now - Number(v.dataset.start); if (q < 0 || q > Number(v.dataset.duration)) continue; if (v.readyState < 1) await wait(v, "loadedmetadata"); v.currentTime = Math.min(q + Number(v.dataset.from ?? 0), Math.max(0, v.duration - 0.02)); await wait(v, "seeked"); }
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }, s);
      const row = t.scenes.findLast((r) => r.start <= s + 1e-6);
      shots.push({ label: `Scene ${row.index + 1}, ${SCENES[row.scene.type].name}, ${s.toFixed(1)} s`, png: await page.screenshot({ encoding: "base64" }) });
    }
    await page.setViewport({ width: cols * (w + 8), height: Math.ceil(shots.length / cols) * (h + 30), deviceScaleFactor: 1 });
    await page.setContent(`<body style="margin:0;background:#444;color:#fff;font:15px system-ui;display:grid;grid-template-columns:repeat(${cols},${w}px);gap:8px">${shots.map((x) => `<div><div style="height:22px;overflow:hidden">${x.label}</div><img width="${w}" height="${h}" style="display:block" src="data:image/png;base64,${x.png}"></div>`).join("")}`);
    return Buffer.from(await page.screenshot({ type: "jpeg", quality: 85 }));
  } finally { await browser.close(); }
}

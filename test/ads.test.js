import test from "node:test";
import assert from "node:assert/strict";
import { newAd, newScene, clean, timing, warnings, contrast, inkOn } from "../src/model.js";
import { build, soundList } from "../src/compose.js";
import { SCENES } from "../src/scenes/index.js";

const opts = { asset: (f) => f, fontUrl: (f) => f };
const orders = (a) => (a.length < 2 ? [a] : a.flatMap((x, i) => orders([...a.slice(0, i), ...a.slice(i + 1)]).map((r) => [x, ...r])));
const media = { file: "a.mp4", kind: "video", name: "a", duration: 9 };

test("any scene can open or close an ad, at any speed, length and text", () => {
  const texts = { demo: ["", "One.", "One.\nTwo.\nThree.\nFour words right here."], closing: ["", "No fuss.", "A.\nB.\nC.\nD."] };
  let n = 0;
  for (const bpm of [45, 80, 118, 149, 200, 300]) for (const order of [...orders(Object.keys(SCENES)), ...Object.keys(SCENES).map((t) => [t])]) for (const k of [0, 1, 2]) for (const extra of [0, 5]) for (const zoom of [true, false]) {
    const ad = newAd("t"); ad.song = { file: "s.mp3", bpm, first: 0, startBar: 0 }; ad.brand.logo = "l.svg";
    ad.scenes = order.map((type) => { const s = newScene(type); if (type === "demo") Object.assign(s, { captions: texts.demo[k], zoom, zoomAt: [20, 50, 85][k], media }); if (type === "closing") s.claims = texts.closing[k]; s.bars = SCENES[type].min(s, 60 / bpm) + extra; return s; });
    const done = clean(ad), html = build(done, opts), t = timing(done), tracks = JSON.parse(/TRACKS = (\[.*\]);/.exec(html)[1]); n++;
    for (const { id, frames } of tracks) {
      assert.ok(html.includes(`id="${id}"`), `${id} moves but is not on the page`);
      frames.forEach((f, i) => assert.ok(f.offset >= (frames[i - 1]?.offset ?? 0) && f.offset <= 1));
      assert.ok(!JSON.stringify(frames).includes("NaN") && !JSON.stringify(frames).includes("undefined"));
    }
    for (const s of soundList(done)) assert.ok(s.at >= 0 && s.at < t.total, `${s.fx} at ${s.at} of ${t.total}`);
    assert.ok(soundList(done).some((s) => s.at === 0), "the ad opens with a sound");
  }
  assert.ok(n > 600);
});

test("scenes start on bar lines", () => {
  const ad = newAd("t"); ad.song = { file: "s", bpm: 149, first: 0.3, startBar: 4 };
  const t = timing(clean(ad)); assert.ok(Math.abs(t.songStart - (0.3 + (4 * 240) / 149)) < 1e-9);
  for (const r of t.scenes) assert.ok(Math.abs(r.start / t.bar - Math.round(r.start / t.bar)) < 1e-9);
});

test("text cannot break out into the page", () => {
  const ad = newAd('<script>alert(1)</script>'), bad = '"><img src=x onerror=alert(1)></script>';
  Object.assign(ad.scenes[0], { intro: bad, title: bad, tagline: bad }); Object.assign(ad.scenes[1], { captions: bad, address: bad }); Object.assign(ad.scenes[2], { claims: bad, line1: bad, line2: bad, button: bad });
  ad.scenes[0].id = '"><u>'; ad.brand.accent = "red;}</style>";
  const html = build(clean(ad), opts);
  assert.ok(!html.includes("<img src=x") && !html.includes("<u>") && !html.includes("red;}") && html.match(/<\/script>/g).length === 1);
});

test("a broken ad file is repaired", () => {
  const ad = clean({ name: 5, shape: "round", style: "?", brand: { accent: "no" }, song: { bpm: "x" }, scenes: [{ type: "nope" }, null, { type: "demo", bars: 999, music: "loud" }] });
  assert.equal(ad.scenes.length, 1); assert.equal(ad.scenes[0].bars, 32); assert.equal(ad.scenes[0].music, "full"); assert.equal(ad.song.bpm, 120); build(ad, opts);
});

test("warnings catch hard-to-read colours, long ads and missing recordings", () => {
  const ad = newAd("t"); ad.scenes[0].bars = 32; ad.brand.accent = ad.brand.dark = "#808080";
  const all = warnings(ad).map((w) => w.text).join(" ");
  for (const w of ["No song", "seconds long", "barely shows", "hard to read on your light", "recording or picture"]) assert.match(all, new RegExp(w));
  assert.ok(contrast("#000000", "#ffffff") > 20); assert.equal(inkOn("#ffffff"), "#111111"); assert.equal(inkOn("#101010"), "#ffffff");
});

import test from "node:test";
import assert from "node:assert/strict";
import { newAd, newScene, clean, timing, warnings, contrast, inkOn } from "../src/model.js";
import { build, soundList } from "../src/compose.js";
import { SCENES } from "../src/scenes/index.js";
import { STYLES } from "../src/motion.js";
import { lineup } from "../src/scenes/parts.js";
import { ICONS } from "../editor/icons.js";
import { EFFECTS } from "../server/effects.js";

const opts = { asset: (f) => f, fontUrl: (f) => f };
const types = Object.keys(SCENES);
/** Every scene on its own, and every scene followed by every other. */
const orders = [...types.map((t) => [t]), ...types.flatMap((a) => types.map((b) => [a, b])), types, [...types].reverse()];
const media = { file: "a.mp4", kind: "video", name: "a", duration: 9 };

const texts = {
  demo: [{ captions: "" }, { captions: "One." }, { captions: "One.\nTwo.\nThree.\nFour words right here." }], closing: [{ claims: "" }, { claims: "No fuss.", button: "" }, { claims: "A.\nB.\nC.\nD." }],
  "sound-bars": [{ text: "" }, {}, { text: "A longer line of text for this one" }], "clip-ring": [{ line1: "", line2: "" }, { line2: "" }, { items: [{ file: "a.mp4", poster: "a.jpg" }, { file: "b.png" }] }],
  "colour-cuts": [{ words: "" }, { words: "One", mixed: false }, { words: "a\n".repeat(16), pace: "2" }], "big-word": [{ text: "" }, { note: "Small." }, { bg: "light" }],
  "big-number": [{ from: "x", to: "" }, { from: "100", to: "3" }, { to: "1,250,000.5", label: "" }], "full-screen": [{ keys: "", lines: "" }, { keys: "", media }, { keys: "A+B+C", lines: "1\n2\n3\n4\n5\n6", media }],
};
test("any scene can open, follow or close, in every shape and style, at any speed, length and text", () => {
  let n = 0;
  for (const bpm of [45, 80, 118, 149, 200, 300]) for (const order of orders) for (const k of [0, 1, 2]) for (const extra of [0, 5]) {
    const ad = newAd("t"); ad.song = { file: "s.mp3", bpm, first: 0, startBar: 0 }; ad.brand.logo = "l.svg"; ad.shape = ["wide", "tall"][n % 2]; ad.style = Object.keys(STYLES)[(n >> 1) % 3];
    ad.scenes = order.map((type) => { const s = { ...newScene(type), ...texts[type]?.[k] }; if (type === "demo") Object.assign(s, { zoom: n % 4 > 0, zoomAt: [20, 50, 85][k], layout: ["beside", "big", "lines"][(n >> 2) % 3], media }); s.bars = SCENES[type].min(s, 60 / bpm) + extra; return s; });
    const done = clean(ad), html = build(done, opts), t = timing(done), tracks = JSON.parse(/TRACKS = (\[.*\]);/.exec(html)[1]), about = `${order} ${bpm} ${k} ${extra} ${ad.style} ${ad.shape}`; n++;
    for (const { id, frames } of tracks) {
      assert.ok(html.includes(`id="${id}"`), `${id} moves but is not on the page: ${about}`);
      frames.forEach((f, i) => assert.ok(f.offset >= (frames[i - 1]?.offset ?? 0) && f.offset <= 1, about));
      assert.ok(!/NaN|undefined/.test(JSON.stringify(frames)), about);
    }
    assert.ok(!/undefined|NaN/.test(html.slice(html.indexOf("<body>"), html.indexOf("<script>"))), about);
    for (const s of soundList(done)) assert.ok(s.at >= 0 && s.at < t.total && s.level > 0 && EFFECTS.includes(s.fx), `${s.fx} at ${s.at} of ${t.total}: ${about}`);
    assert.ok(soundList(done).some((s) => s.at === 0), `the ad opens with a sound: ${about}`);
  }
  assert.ok(n > 3000);
});

test("lines spread over the beats, and timed lyrics follow the song", () => {
  const c = { beats: 8, beat: 0.5, dur: 4, start: 10, songStart: 60 };
  assert.deepEqual(lineup("a\nb\nc\nd", 6, c), { list: ["a", "b", "c", "d"], times: [0, 1, 2, 3] });
  assert.deepEqual(lineup("[1:02] early\n[1:09.5] now\n[1:11.25] next\n[1:13]\n[1:20] later", 6, c), { list: ["now", "next"], times: [0, 1.25] });
});

test("every scene has a picture and simple settings", () => { for (const d of Object.values(SCENES)) { assert.ok(ICONS[d.type] && d.name && d.about); for (const f of d.fields) assert.ok(f.kind === "focus" || f.key in d.defaults, `${d.type}.${f.key}`); } });

test("scenes start on bar lines", () => {
  const ad = newAd("t"); ad.song = { file: "s", bpm: 149, first: 0.3, startBar: 4 };
  const t = timing(clean(ad)); assert.ok(Math.abs(t.songStart - (0.3 + (4 * 240) / 149)) < 1e-9);
  for (const r of t.scenes) assert.ok(Math.abs(r.start / t.bar - Math.round(r.start / t.bar)) < 1e-9);
});

test("text cannot break out into the page", () => {
  const ad = newAd('<script>alert(1)</script>'), bad = '"><img src=x onerror=alert(1)></script>';
  Object.assign(ad.scenes[0], { intro: bad, title: bad, tagline: bad }); Object.assign(ad.scenes[1], { captions: bad, address: bad }); Object.assign(ad.scenes[2], { claims: bad, line1: bad, line2: bad, button: bad });
  for (const [type, keys] of Object.entries({ "sound-bars": ["text"], "clip-ring": ["line1", "line2"], "colour-cuts": ["words"], "big-word": ["text", "note"], "big-number": ["label", "before", "after"], "full-screen": ["keys", "lines"] })) ad.scenes.push({ ...newScene(type), ...Object.fromEntries(keys.map((k) => [k, bad])) });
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

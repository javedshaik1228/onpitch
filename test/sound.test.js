import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { findBeat, lineUp, decode, run } from "../server/audio.js";
import { effect, EFFECTS, riser, RATE } from "../server/effects.js";
import { mix, curve, gaps } from "../server/mix.js";
import { clean, newAd, timing } from "../src/model.js";
import { song, noise } from "./synth.js";

const wrap = (d, p) => ((((d + p / 2) % p) + p) % p) - p / 2;

test("the beat finder gets tempo and bar lines right", () => {
  for (const [bpm, first] of [[120, 0.3], [149, 1.1], [92, 0.05], [104.37, 0.9], [84.5, 2.2]]) {
    const r = findBeat(song({ bpm, first, seconds: 45 }));
    assert.ok(Math.abs(r.bpm - bpm) < 0.03, `${bpm}: got ${r.bpm}`);
    assert.ok(Math.abs(wrap(r.first - first, 240 / bpm)) < 0.015, `${bpm}: bar off by ${wrap(r.first - first, 240 / bpm)}`);
    assert.ok(r.steady);
  }
  assert.throws(() => findBeat(new Float32Array(22050)), /too short/);
});

test("an instrumental is lined up, and a wrong one is noticed", () => {
  const rate = 22050, inst = song({ bpm: 118, first: 0.4, seconds: 40 }), shift = Math.round(3.217 * rate), full = new Float32Array(inst.length + shift);
  const r = noise(99); full.set(inst, shift); for (let i = 0; i < full.length; i++) full[i] += 0.15 * Math.sin(i * 0.05) * Math.sin(i * 0.0004) + 0.01 * r();
  const good = lineUp(full, inst, rate); assert.ok(Math.abs(good.offset + 3.217) < 0.004, `offset ${good.offset}`); assert.ok(good.match > 0.3);
  assert.ok(lineUp(full, song({ bpm: 97, first: 1, seconds: 40, seed: 5 }), rate).match < 0.12);
});

test("effects are heard on time", () => {
  for (const name of EFFECTS) {
    const { x, hit } = effect(name), top = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0); assert.ok(top > 0.99 && x.every(Number.isFinite));
    if (name === "whoosh") { let at = 0, best = 0; for (let i = 0; i + 960 < x.length; i += 96) { let e = 0; for (let k = 0; k < 960; k++) e += x[i + k] ** 2; if (e > best) { best = e; at = i + 480; } } assert.ok(Math.abs(at - hit) < RATE * 0.03, `whoosh peaks ${(at - hit) / RATE} s off`); }
    else assert.ok(x.findIndex((v) => Math.abs(v) > 0.3) - hit < RATE * 0.004, `${name} starts late`);
  }
  assert.equal(riser(2).length, 2 * RATE);
});

test("the mix is the right length, loud from the start, and level", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "onpitch-")), x = song({ bpm: 120, first: 0.5, seconds: 60, rate: 48000 });
  try {
    await run("ffmpeg", ["-v", "error", "-f", "f32le", "-ar", "48000", "-ac", "1", "-i", "-", path.join(dir, "s.wav")], { input: Buffer.from(x.buffer) });
    const ad = clean({ ...newAd("t"), song: { file: "s.wav", bpm: 120, first: 0.5, startBar: 2, duration: 60 } }), out = path.join(dir, "m.wav"), r = await mix(ad, dir, out), y = await decode(out, 48000, 1);
    assert.equal(y.length, timing(ad).total * 48000); assert.deepEqual(r.gaps, []);
    const rms = (a, b) => Math.sqrt(y.subarray(a * 48000, b * 48000).reduce((s, v) => s + v * v, 0) / ((b - a) * 48000));
    assert.ok(rms(0, 1) > 0.8 * rms(5, 10), "opens as loud as the demo"); assert.ok(rms(2.5, 3.5) < 0.8 * rms(5, 10), "makes room for the words"); assert.ok(rms(23.8, 24) < 0.05 * rms(5, 10), "fades out");
    const I = Number(/I:\s+(-?[\d.]+) LUFS\s+Threshold/.exec((await run("ffmpeg", ["-hide_banner", "-i", out, "-af", "ebur128", "-f", "null", "-"])).err)[1]); assert.ok(Math.abs(I + 14) < 0.7, `${I} LUFS`);
    ad.song = null; await mix(ad, dir, out);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("music levels follow the scenes in order", () => {
  for (const music of ["soft", "build", "full"]) { const ad = clean(newAd("t")); ad.scenes.forEach((s) => (s.music = music)); const p = curve(ad); p.forEach(([t], i) => assert.ok(!i || t >= p[i - 1][0], `${music} ${JSON.stringify(p)}`)); assert.equal(p[0][2], 1); }
});
test("silent stretches are reported", () => {
  const x = new Float32Array(48000 * 2 * 4).fill(0.2); x.fill(0, 48000 * 2 * 1.5, 48000 * 2 * 2.5); const [g] = gaps(x); assert.ok(Math.abs(g.from - 1.5) < 0.06 && Math.abs(g.to - 2.5) < 0.06);
});

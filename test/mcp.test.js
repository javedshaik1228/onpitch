import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import os from "node:os";
import path from "node:path";
import { song } from "./synth.js";
import { run } from "../server/audio.js";
const PORT = 4300 + (process.pid % 500), waiting = new Map(); let dir, ai, n = 0;
const ask = (method, params) => new Promise((ok) => { const id = ++n; waiting.set(id, ok); ai.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`); });
const use = async (name, args = {}) => { const { result } = await ask("tools/call", { name, arguments: args }), c = result.content[0]; return result.isError ? { error: c.text } : c.type === "image" ? c : name === "guide" ? c.text : JSON.parse(c.text); };
before(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "onpitch-ai-"));
  const x = song({ bpm: 120, first: 0.5, seconds: 60, rate: 44100 }); await writeFile(path.join(dir, "s.raw"), Buffer.from(x.buffer));
  await Promise.all([run("ffmpeg", ["-y", "-v", "error", "-f", "f32le", "-ar", "44100", "-ac", "1", "-i", path.join(dir, "s.raw"), path.join(dir, "tune.wav")]), run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=s=640x360:d=9:r=30", path.join(dir, "app.mp4")])]);
  ai = spawn(process.execPath, [fileURLToPath(new URL("../server/mcp.js", import.meta.url))], { env: { ...process.env, PORT: String(PORT), ONPITCH_ADS: path.join(dir, "ads") }, stdio: ["pipe", "pipe", "inherit"] });
  createInterface({ input: ai.stdout }).on("line", (l) => { const m = JSON.parse(l); waiting.get(m.id)?.(m); waiting.delete(m.id); });
});
after(async () => { const gone = new Promise((r) => ai.once("close", r)); ai.stdin.end(); await gone; await rm(dir, { recursive: true, force: true, maxRetries: 5 }); });

test("an AI tool can connect, read the guide, and make, change, see and share an ad", async () => {
  const hello = (await ask("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } })).result; assert.equal(hello.serverInfo.name, "onpitch"); assert.equal(hello.protocolVersion, "2025-06-18");
  assert.ok((await ask("resources/list")).error); assert.equal((await ask("tools/list")).result.tools.length, 9);
  const guide = await use("guide"); for (const t of ["colour-cuts", "clipStart", "song.land"]) assert.ok(guide.includes(t), t);

  const made = await use("create_ad", { name: "Kettle", brand: { accent: "#3366ff" }, song: { file: path.join(dir, "tune.wav") }, scenes: [{ type: "big-word", text: "Tea, late?" }, { type: "logo-reveal", tagline: "Boils on time." }, { type: "demo", media: path.join(dir, "app.mp4"), captions: ["Set it.", "Forget it."], bars: 4 }, { type: "closing", claims: "No app.\nNo cable.", button: "" }] });
  assert.equal(made.error, undefined); assert.equal(made.song.bpm, 120); assert.equal(made.brand.name, "Kettle"); assert.equal(made.scenes[2].media, "app.mp4"); assert.equal(made.scenes[2].captions, "Set it.\nForget it."); assert.deepEqual(made.to_fix, []);

  // a moment of the song starts a chosen scene, and other settings stay
  const landed = await use("update_ad", { ad: made.ad, style: "smooth", song: { land: { time: "0:20.5", scene: 2 } } }); assert.equal(landed.scenes[1].song_time, "0:20.5"); assert.equal(landed.scenes[2].media, "app.mp4");
  const [a, b, c] = landed.scenes, moved = await use("update_ad", { ad: made.ad, scenes: [{ id: b.id }, { id: a.id, text: "Tea?" }, { id: c.id, media: "app.mp4", clipStart: 1 }] }); assert.deepEqual(moved.scenes.map((s) => s.id), [b.id, a.id, c.id]); assert.equal(moved.scenes[0].tagline, "Boils on time."); assert.equal(moved.scenes[1].text, "Tea?"); assert.equal(moved.scenes[2].clipStart, 1);

  // what the person does in the editor at the same time is kept
  const url = `http://localhost:${PORT}/api/ads/${made.ad}`, r = await fetch(url), seen = r.headers.get("etag"), mine = await r.json(); mine.brand.accent = "#aa0000";
  assert.equal((await fetch(url, { headers: { "If-None-Match": seen } })).status, 304); assert.equal((await fetch(url, { method: "PUT", body: JSON.stringify(mine), headers: { "If-Match": seen } })).status, 200); assert.equal((await fetch(url, { method: "PUT", body: JSON.stringify(mine), headers: { "If-Match": seen } })).status, 412);
  const both = await use("edit_scene", { ad: made.ad, scene: a.id, settings: { text: "Tea time." } }); assert.equal(both.brand.accent, "#aa0000"); assert.equal(both.scenes[1].text, "Tea time.");

  const seenByAI = await use("look_at_ad", { ad: made.ad }); assert.equal(seenByAI.mimeType, "image/jpeg"); assert.ok(seenByAI.data.length > 20000);
});
test("mistakes come back in plain words and change nothing", async () => {
  const ad = (await use("list_ads"))[0].ad, before = JSON.stringify(await use("get_ad", { ad })), bad = [
    [{ scenes: [{ type: "explosion" }] }, /no scene type "explosion"/], [{ scenes: [{ type: "big-word", text: "This line is much too long to fit" }] }, /24 characters at most/], [{ scenes: [{ type: "big-word", colour: "red" }] }, /no setting "colour".*text, note/], [{ scenes: [{ type: "demo", media: "clip.mp4" }] }, /full path/],
    [{ scenes: [{ type: "demo", captions: ["a", "b", "c", "d", "e"] }] }, /4 lines at most/], [{ scenes: [{ type: "demo", media: path.join(dir, "gone.mp4") }] }, /no file at/], [{ brand: { accent: "pink" } }, /colour such as/], [{ song: { land: { time: "0:01", scene: 3 } } }, /before that moment/], [{ song: { start_at: "9:00" } }, /after the end/], [{ colour: 1 }, /does not take: colour/]];
  for (const [change, why] of bad) assert.match((await use("update_ad", { ad, ...change })).error ?? "", why);
  assert.equal(JSON.stringify(await use("get_ad", { ad })), before); assert.match((await use("get_ad", { ad: "../../x" })).error, /No such ad/);
});

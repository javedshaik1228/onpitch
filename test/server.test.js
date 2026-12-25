import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, rm, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
let dir, server, base;
before(async () => { dir = await mkdtemp(path.join(os.tmpdir(), "onpitch-")); process.env.ONPITCH_ADS = dir; server = await (await import("../server/index.js")).serve(0); base = `http://localhost:${server.address().port}`; });
after(async () => { server.closeAllConnections(); server.close(); await rm(dir, { recursive: true, force: true }); });
const call = (p, method = "GET", body) => fetch(base + p, { method, body });
const raw = (p, headers) => new Promise((ok) => http.get({ port: server.address().port, host: "127.0.0.1", path: p, headers }, (r) => { r.resume(); ok(r.statusCode); }));

test("ads are created, saved, copied and listed", async () => {
  const { slug } = await (await call("/api/ads", "POST", JSON.stringify({ name: "Héllo / Wörld" }))).json(); assert.equal(slug, "he-llo-wo-rld");
  const ad = await (await call(`/api/ads/${slug}`)).json(); ad.scenes[0].tagline = "Saved"; await Promise.all(Array.from({ length: 6 }, () => call(`/api/ads/${slug}`, "PUT", JSON.stringify(ad))));
  assert.equal((await (await call(`/api/ads/${slug}`)).json()).scenes[0].tagline, "Saved"); assert.deepEqual((await readdir(path.join(dir, slug))).sort(), ["ad.json", "media"]);
  const copy = await (await call("/api/ads", "POST", JSON.stringify({ name: "Two", from: slug }))).json(); assert.equal((await (await call(`/api/ads/${copy.slug}`)).json()).scenes[0].tagline, "Saved");
  assert.equal((await (await call("/api/ads")).json()).length, 2);
});
test("only this computer's own page is answered, and only its files", async () => {
  assert.equal(await raw("/", { host: "evil.example" }), 403); assert.equal(await raw("/api/ads", { host: "localhost", origin: "http://evil.example" }), 403);
  for (const p of ["/..%2fpackage.json", "/src/..%2f..%2fpackage.json", "/ads/x/media/..%2f..%2fad.json", "/ads/..%2f..%2f/media/a", "/api/ads/..%2f..%2fx", "/server/index.js"]) assert.equal(await raw(p, { host: "localhost" }), 404, p);
  assert.equal(await raw("/", { host: "localhost" }), 200); assert.equal(await raw("/src/model.js", { host: "127.0.0.1" }), 200);
});
test("files that cannot be used are refused and leave nothing behind", async () => {
  const { slug } = await (await call("/api/ads", "POST", JSON.stringify({ name: "Files" }))).json();
  assert.equal((await call(`/api/ads/${slug}/media?use=song&name=a.exe`, "POST", "x")).status, 415); assert.equal((await call(`/api/ads/${slug}/media?use=clip&name=a.mp4`, "POST", "not a video")).status, 422); assert.equal((await call(`/api/ads/${slug}/media?use=song&name=a.mp3`, "POST", "not a song")).status, 422);
  assert.deepEqual(await readdir(path.join(dir, slug, "media")), []);
  const logo = await (await call(`/api/ads/${slug}/media?use=logo&name=${encodeURIComponent("../../My logo.svg")}`, "POST", "<svg/>")).json(); assert.match(logo.file, /^My-logo-\w+\.svg$/);
  const r = await fetch(`${base}/ads/${slug}/media/${logo.file}`, { headers: { range: "bytes=1-3" } }); assert.equal(r.status, 206); assert.equal(await r.text(), "svg");
});

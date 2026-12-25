/* The OnPitch server. It only answers this computer. */
import http from "node:http";
import { createReadStream, createWriteStream, readFileSync } from "node:fs";
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import path from "node:path";
import * as store from "./store.js";
import * as render from "./render.js";
import { check, take } from "./media.js";
import { analyse, matchInstrumental, decode, run } from "./audio.js";
import { effect, RATE } from "./effects.js";
import { mix } from "./mix.js";
import { clean } from "../src/model.js";
import { look } from "./look.js";

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".mp4": "video/mp4", ".wav": "audio/wav", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf" };
const VERSION = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
const MAX_UPLOAD = 4 * 1024 ** 3;

async function body(req) {
  let s = ""; for await (const d of req) { s += d; if (s.length > 5e6) throw store.problem(413, "Too much data."); }
  try { return s ? JSON.parse(s) : {}; } catch { throw store.problem(400, "That request could not be read."); }
}
async function sendFile(req, res, file) {
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) throw store.problem(404, "Not found.");
  const head = { "Content-Type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream", "Accept-Ranges": "bytes", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" };
  if (file.endsWith(".svg")) head["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'; img-src data:";
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  let start = 0, end = info.size - 1, code = 200;
  if (m && (m[1] || m[2])) {
    start = m[1] ? Number(m[1]) : Math.max(0, info.size - Number(m[2])); if (m[1] && m[2]) end = Math.min(end, Number(m[2]));
    if (start > end) { res.writeHead(416, { "Content-Range": `bytes */${info.size}` }); return res.end(); }
    code = 206; head["Content-Range"] = `bytes ${start}-${end}/${info.size}`;
  }
  res.writeHead(code, { ...head, "Content-Length": Math.max(0, end - start + 1) });
  if (req.method === "HEAD" || !info.size) return res.end();
  await pipeline(createReadStream(file, { start, end }), res).catch(() => {});
}
const inside = (base, rel) => { const f = path.resolve(base, rel); if (f !== base && !f.startsWith(base + path.sep)) throw store.problem(404, "Not found."); return f; };

/** Sixteen bars of the song with a click on every beat, higher on the first of each bar. */
async function clicks(slug, song) {
  const beat = 60 / song.bpm, from = Math.max(0, song.first + song.startBar * beat * 4 - 0.05), length = beat * 64;
  const x = await decode(store.folder(slug, "media", path.basename(song.file)), RATE, 2, 0, from + length), a = Math.round(from * RATE) * 2, y = x.slice(a, a + Math.round(length * RATE) * 2).map((v) => v * 0.5), tick = effect("tick").x;
  for (let k = 0; k < 64; k++) { const at = Math.round((song.first + (song.startBar * 4 + k) * beat - from) * RATE), step = k % 4 ? 1 : 1.5; for (let i = 0; i * step < tick.length - 1; i++) for (const ch of [0, 1]) if ((at + i) * 2 + ch < y.length && at + i >= 0) y[(at + i) * 2 + ch] += tick[Math.floor(i * step)] * (k % 4 ? 0.3 : 0.5); }
  const { out } = await run("ffmpeg", ["-v", "error", "-f", "f32le", "-ac", "2", "-ar", String(RATE), "-i", "-", "-f", "wav", "-"], { input: Buffer.from(y.buffer, y.byteOffset, y.byteLength) });
  return { wav: out, from };
}

async function api(req, res, url) {
  const send = (v, code = 200, more = {}) => { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store", ...more }); res.end(JSON.stringify(v)); };
  const [what, slug, action] = url.pathname.split("/").slice(2).map(decodeURIComponent), m = req.method;
  if (what === "jobs") { if (m === "POST" && action === "cancel") { await render.cancel(slug); return send({}); } if (m === "GET") return send(render.status(slug)); }
  if (what === "about" && m === "GET") return send({ app: "onpitch", version: VERSION, ads: store.ADS });
  if (what !== "ads") throw store.problem(404, "Not found.");
  if (!slug) { if (m === "GET") return send(await store.list()); if (m === "POST") { const b = await body(req); return send({ slug: await store.create(String(b.name || "Untitled ad").slice(0, 80), b.from) }); } }
  if (slug && !action) { if (m === "GET") { const v = await store.version(slug); if (req.headers["if-none-match"] === v) { res.writeHead(304, { ETag: v }); return res.end(); } return send(await store.load(slug), 200, { ETag: v }); } if (m === "PUT") { await store.load(slug); const r = await store.saveOver(slug, await body(req), req.headers["if-match"]); return send(r.ad, 200, { ETag: r.version }); } }
  if (action === "renders" && m === "GET") { const f = await readdir(store.folder(slug, "renders")).catch(() => []); return send(f.filter((x) => x.endsWith(".mp4")).sort((a, b) => b.localeCompare(a))); }
  if (m !== "POST") throw store.problem(405, "Not allowed.");
  if (action === "media") {
    const use = url.searchParams.get("use"), name = url.searchParams.get("name") ?? ""; check(use, name); await store.load(slug);
    const dir = store.folder(slug, "media"), tmp = path.join(dir, `.upload-${Date.now()}-${Math.random().toString(36).slice(2)}${path.extname(name).toLowerCase()}`);
    try {
      let n = 0;
      await pipeline(req, async function* (src) { for await (const d of src) { n += d.length; if (n > MAX_UPLOAD) throw store.problem(413, "That file is over 4 GB."); yield d; } }, createWriteStream(tmp));
      const made = await take(tmp, dir, use, name), file = path.join(dir, made.file);
      if (use === "song") Object.assign(made, await analyse(file).catch((e) => { throw store.problem(422, e.message); }));
      if (use === "instrumental") { const ad = await store.load(slug); if (!ad.song) throw store.problem(422, "Add the full song first."); Object.assign(made, await matchInstrumental(path.join(dir, ad.song.file), file)); }
      return send(made);
    } finally { await rm(tmp, { force: true }); }
  }
  if (action === "mix") {
    const ad = clean(await body(req)), out = store.folder(slug, ".preview", "mix.wav"); await mkdir(path.dirname(out), { recursive: true });
    return send({ ...(await mix(ad, store.folder(slug, "media"), out)), url: `/ads/${slug}/.preview/mix.wav?v=${Date.now()}` });
  }
  if (action === "clicks") {
    const ad = clean(await body(req)); if (!ad.song) throw store.problem(422, "Add a song first.");
    const { wav, from } = await clicks(slug, ad.song); await mkdir(store.folder(slug, ".preview"), { recursive: true }); await writeFile(store.folder(slug, ".preview", "clicks.wav"), wav);
    return send({ url: `/ads/${slug}/.preview/clicks.wav?v=${Date.now()}`, from });
  }
  if (action === "look") {
    const png = await look(await store.load(slug), `http://localhost:${req.socket.localPort}`, slug, (await body(req)).times); res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "no-store" }); return res.end(png);
  }
  if (action === "render") { const { id } = await render.start(slug, (await body(req)).quality); return send({ id }); }
  throw store.problem(404, "Not found.");
}

async function handle(req, res) {
  // only this computer's own pages may talk to the server
  const host = (req.headers.host ?? "").replace(/:\d+$/, ""), origin = req.headers.origin;
  if (!["localhost", "127.0.0.1"].includes(host) || (origin && origin !== `http://${req.headers.host}`)) throw store.problem(403, "Not allowed.");
  const url = new URL(req.url, "http://localhost"), p = decodeURIComponent(url.pathname);
  if (p.startsWith("/api/")) return api(req, res, url);
  if (!["GET", "HEAD"].includes(req.method)) throw store.problem(405, "Not allowed.");
  if (p.startsWith("/src/")) return sendFile(req, res, inside(path.join(store.ROOT, "src"), p.slice(5)));
  const ad = /^\/ads\/([^/]+)\/(media|renders|\.preview)\/([^/]+)$/.exec(p);
  if (ad) return sendFile(req, res, inside(store.folder(ad[1], ad[2]), ad[3]));
  return sendFile(req, res, inside(path.join(store.ROOT, "editor"), p === "/" ? "index.html" : p.slice(1)));
}

export function serve(port = 4170) {
  const server = http.createServer((req, res) => handle(req, res).catch((e) => {
    if (!e.status && e.code !== "ERR_STREAM_PREMATURE_CLOSE") console.error(e);
    if (res.headersSent) return res.destroy();
    res.writeHead(e.status ?? 500, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: e.status ? e.message : `Something went wrong: ${e.message}` }));
  }));
  server.requestTimeout = 0;
  return new Promise((ok, fail) => { server.once("error", fail); server.listen(port, "127.0.0.1", () => ok(server)); });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const port = Number(process.env.PORT) || 4170;
  await mkdir(store.ADS, { recursive: true });
  const link = `http://localhost:${port}`;
  const open = () => { if (process.argv.includes("--open")) { const [c, ...a] = { win32: ["cmd", "/c", "start", "", link], darwin: ["open", link] }[process.platform] ?? ["xdg-open", link]; spawn(c, a, { stdio: "ignore", windowsHide: true }).on("error", () => {}); } };
  try { await serve(port); console.log(`OnPitch is open at ${link}\nPress Ctrl+C to stop it.`); open(); }
  catch (e) { if (e.code !== "EADDRINUSE") throw e; console.log(`Something is already running at ${link}. Opening it.`); open(); }
}

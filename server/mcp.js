/* Lets AI tools (Claude Code, Codex, Antigravity and others) make and edit ads.
   They start this file and talk to it over MCP. It works through the same local server as the
   editor, and starts that server if it is not running, so changes show up in the open page. */
import { createInterface } from "node:readline";
import { openAsBlob, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { serve } from "./index.js";
import { SCENES } from "../src/scenes/index.js";
import { STYLES } from "../src/motion.js";
import { SHAPES, MUSIC, FONTS, clean, newScene, timing, warnings } from "../src/model.js";
import { timed, rows } from "../src/scenes/parts.js";

const VERSION = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
const PORT = Number(process.env.PORT) || 4170, BASE = `http://localhost:${PORT}`;
const fail = (text) => { throw new Error(text); };

/* ---- the local server ---- */
async function about() {
  const r = await fetch(`${BASE}/api/about`).catch((e) => (e.cause?.code === "ECONNREFUSED" ? null : fail(`OnPitch cannot be reached at ${BASE}: ${e.cause?.message ?? e.message}.`))); if (!r) return null;
  const me = await r.json().catch(() => ({}));
  return r.ok && me.app === "onpitch" ? me : fail(`Something else, or an older OnPitch, is running at ${BASE}. Close it and try again.`);
}
let starting;
async function ready() {
  const me = await about(); if (me) return me;
  await (starting ??= serve(PORT).catch((e) => { if (e.code !== "EADDRINUSE") throw e; }).finally(() => (starting = null)));
  return (await about()) ?? fail("OnPitch could not start.");
}
async function call(p, { method = "GET", json, body, headers } = {}) {
  await ready();
  const r = await fetch(`${BASE}/api/${p}`, { method, headers, body: body ?? (json ? JSON.stringify(json) : undefined) });
  if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => ({}))).error ?? "Something went wrong."), { status: r.status });
  return r;
}
const get = async (p, o) => (await call(p, o)).json();
/** Applies a change to the newest version of an ad, again if the person edited it meanwhile. */
async function edit(slug, fn) {
  for (let i = 0; ; i++) {
    const r = await call(`ads/${slug}`), ad = await r.json(), notes = []; await fn(ad, notes);
    try { return { ad: await (await call(`ads/${slug}`, { method: "PUT", json: ad, headers: { "If-Match": r.headers.get("etag") } })).json(), notes }; } catch (e) { if (e.status !== 412 || i > 4) throw e; }
  }
}
async function upload(slug, use, file) {
  if (typeof file !== "string" || !path.isAbsolute(file)) fail(`Give the full path of the ${use} file, not "${file}".`);
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) fail(`There is no file at ${file}.`);
  const body = await openAsBlob(file);
  return (await call(`ads/${slug}/media?use=${use}&name=${encodeURIComponent(path.basename(file))}`, { method: "POST", body })).json();
}

/* ---- reading what the AI sends ---- */
const seconds = (v) => { if (typeof v === "number" && v >= 0) return v; const m = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(String(v).trim()); return m ? Number(m[1] ?? 0) * 60 + Number(m[2]) : fail(`"${v}" is not a time. Use seconds, or minutes and seconds such as 1:20.`); };
const oneOf = (name, v, options) => (Object.hasOwn(options, v) ? v : fail(`${name} cannot be "${v}". Use one of: ${Object.keys(options).join(", ")}.`));
const clock = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
const mediaKeys = (type) => SCENES[type].fields.filter((f) => f.kind === "media" || f.kind === "medias");

/** Adds the files that scenes mention, once each, before anything is changed. */
async function bring(slug, scenes, ad) {
  const have = new Map(ad.scenes.flatMap((s) => [s.media, ...(Array.isArray(s.items) ? s.items : [])]).filter(Boolean).flatMap((m) => [[m.file, m], [m.name, m]])), out = new Map();
  for (const s of scenes) {
    const type = s.type ?? ad.scenes.find((x) => x.id === s.id)?.type; if (!SCENES[type]) continue; // reported by settings()
    for (const f of mediaKeys(type)) for (const v of [s[f.key]].flat()) {
      if (v == null || out.has(v)) continue;
      if (typeof v !== "string") fail(`${f.key} takes ${f.kind === "medias" ? "a list of full file paths" : "the full path of a file"}.`);
      if (have.has(v) && !path.isAbsolute(v)) out.set(v, have.get(v)); else { const r = await upload(slug, "clip", v); out.set(v, { file: r.file, poster: r.poster ?? r.file, kind: r.kind, name: r.name, duration: r.duration ?? 0 }); }
    }
  }
  return out;
}
/** Checks one scene's settings and returns them in the form the ad file uses. */
function settings(input, type, files) {
  const d = SCENES[type], out = {}, where = d.name, keys = new Map(d.fields.map((f) => [f.key, f]));
  for (const [k, v] of Object.entries(input)) {
    if (k === "id" || k === "type") continue;
    if (k === "bars") { out.bars = Number.isInteger(v) && v >= 1 && v <= 32 ? v : fail(`${where}: bars is a whole number from 1 to 32.`); continue; }
    if (k === "music") { out.music = oneOf(`${where}: music`, v, MUSIC); continue; }
    if (k === "vocals") { out.vocals = !!v; continue; }
    if ((k === "focusX" || k === "focusY") && keys.has("focus")) { out[k] = v >= 0 && v <= 100 ? Number(v) : fail(`${where}: ${k} is a percentage from 0 to 100.`); continue; }
    const f = keys.get(k); if (!f || f.kind === "focus") fail(`${where} has no setting "${k}". It has: ${[...settingNames(d), "bars", "music", "vocals"].join(", ")}.`);
    if (f.kind === "text") { const t = String(v ?? "").replace(/\s*\n\s*/g, " "); out[k] = t.length <= f.max ? t : fail(`${where}: ${k} can be ${f.max} characters at most. "${t}" has ${t.length}.`); }
    else if (f.kind === "lines") { const t = Array.isArray(v) ? v.join("\n") : String(v ?? ""), n = rows(t, 1e4).length, most = timed(t) ? f.max : f.shown ?? f.max; out[k] = n <= most ? t : fail(`${where}: ${k} shows ${most} lines at most, not ${n}.`); }
    else if (f.kind === "select") out[k] = oneOf(`${where}: ${k}`, String(v), f.options);
    else if (f.kind === "toggle") out[k] = !!v;
    else if (f.kind === "range" || f.kind === "number") out[k] = Number.isFinite(v) && v >= f.min && v <= (f.max ?? Infinity) ? v : fail(`${where}: ${k} is a number from ${f.min}${f.max == null ? " up" : ` to ${f.max}`}.`);
    else if (f.kind === "media") { out[k] = v == null ? null : files.get(v); if (v == null || !Object.hasOwn(input, "clipStart")) out.clipStart = 0; }
    else if (f.kind === "medias") out[k] = [v ?? []].flat().map((x) => files.get(x)).slice(0, f.max);
  }
  return out;
}
const settingNames = (d) => d.fields.flatMap((f) => (f.kind === "focus" ? ["focusX", "focusY"] : [f.key]));

const HEX = /^#[0-9a-f]{6}$/i;
/** Everything create_ad and update_ad can change. */
async function apply(slug, a) {
  const now = clean(await get(`ads/${slug}`));
  if (a.scenes !== undefined && !Array.isArray(a.scenes)) fail("scenes is a list.");
  for (const s of a.scenes ?? []) { if (s?.id ? !now.scenes.some((x) => x.id === s.id) : !SCENES[s?.type]) fail(s?.id ? `There is no scene with the id "${s.id}".` : `There is no scene type "${s?.type}". Use one of: ${Object.keys(SCENES).join(", ")}.`); }
  const b = a.brand ?? {}, song = a.song ?? {};
  for (const k of Object.keys(b)) if (!["name", "logo", "accent", "light", "dark", "font", "font_file"].includes(k)) fail(`brand has no setting "${k}".`);
  for (const k of Object.keys(song)) if (!["file", "instrumental", "start_at", "land", "bpm"].includes(k)) fail(`song has no setting "${k}".`);
  for (const k of ["accent", "light", "dark"]) if (b[k] !== undefined && !HEX.test(b[k])) fail(`brand.${k} is a colour such as #ff3d7f.`);
  if (b.name && b.name.length > 24) fail("brand.name can be 24 characters at most.");
  if (b.font !== undefined) oneOf("brand.font", b.font, FONTS);
  if (a.shape !== undefined) oneOf("shape", a.shape, SHAPES);
  if (a.style !== undefined) oneOf("style", a.style, STYLES);
  const plain = new Map((a.scenes ?? []).flatMap((s) => Object.values(s).flat()).filter((v) => typeof v === "string").map((v) => [v, null]));
  for (const s of a.scenes ?? []) settings(s, s.type ?? now.scenes.find((x) => x.id === s.id).type, plain); // find mistakes before adding files

  const files = await bring(slug, a.scenes ?? [], now), logo = b.logo ? await upload(slug, "logo", b.logo) : null, font = b.font_file ? await upload(slug, "font", b.font_file) : null;
  const tune = song.file ? await upload(slug, "song", song.file) : null;
  const done = await edit(slug, (ad, notes) => {
    for (const k of ["name", "shape", "style"]) if (a[k] !== undefined) ad[k] = a[k];
    for (const k of ["name", "accent", "light", "dark", "font"]) if (b[k] !== undefined) ad.brand[k] = b[k];
    if (b.logo !== undefined) ad.brand.logo = logo?.file ?? null;
    if (font) Object.assign(ad.brand, { font: "custom", fontFile: font.file });
    if (tune) { const { file, name, duration, wave, moments, bpm, first, steady } = tune; ad.song = { file, name, duration, wave, moments, bpm, first, steady, startBar: 0, instrumental: null, instrumentalOffset: 0 }; }
    if (a.scenes) ad.scenes = a.scenes.map((s) => { const old = ad.scenes.find((x) => x.id === s.id); if (s.id && !old) fail(`The scene "${s.id}" was just removed in the editor. Read the ad again.`); const type = s.type ?? old.type, base = old?.type === type ? old : { ...newScene(type), ...(old ? { id: old.id } : {}) }; return { ...base, ...settings(s, type, files) }; });
    const asked = ad.scenes.map((s) => s.bars), tidy = clean(ad); Object.assign(ad, tidy);
    tidy.scenes.forEach((s, i) => { if (s.bars !== asked[i]) notes.push(`Scene ${i + 1} is ${s.bars} bars, because its text needs that long.`); });
    place(ad, song, notes);
  });
  if (song.instrumental) { const r = await upload(slug, "instrumental", song.instrumental); Object.assign(done, await edit(slug, (ad) => { Object.assign(ad.song, { instrumental: r.file, instrumentalName: r.name, instrumentalOffset: r.offset, match: r.match }); })); if (r.match < 0.12) done.notes.push("The instrumental does not seem to be the same recording as the song."); }
  return done;
}
/** Chooses which part of the song plays. */
function place(ad, song, notes) {
  if (song.bpm === undefined && song.start_at === undefined && !song.land) return;
  const s = ad.song ?? fail("Add a song first."); 
  if (song.bpm !== undefined) { if (!(song.bpm >= 40 && song.bpm <= 300)) fail("song.bpm is from 40 to 300."); s.startBar = Math.round((s.startBar * 240) / s.bpm / (240 / song.bpm)); s.bpm = song.bpm; s.first %= 240 / s.bpm; s.checked = true; }
  const bar = 240 / s.bpm, at = (v) => Math.round((seconds(v) - s.first) / bar);
  if (song.land) {
    const rowsNow = timing(ad).scenes, row = rowsNow[Number(song.land.scene) - 1] ?? fail(`song.land.scene is a scene number from 1 to ${rowsNow.length}.`), start = at(song.land.time) - row.startBar;
    if (start < 0) fail(`The scenes before scene ${row.index + 1} last ${(row.startBar * bar).toFixed(1)} seconds, but the song only has ${seconds(song.land.time).toFixed(1)} seconds before that moment. Shorten them or choose a later moment.`);
    s.startBar = start;
  } else if (song.start_at !== undefined) s.startBar = Math.max(0, at(song.start_at));
  if (timing(ad).songStart >= (s.duration ?? Infinity)) fail("That is after the end of the song.");
}

/* ---- what the AI gets back ---- */
function report(slug, ad, notes = []) {
  const t = timing(ad), s = ad.song, short = (m) => (m ? m.name : null);
  return {
    ad: slug, name: ad.name, editor: `${BASE}/#${slug}`, shape: ad.shape, style: ad.style, seconds: Math.round(t.total * 10) / 10,
    brand: { ...ad.brand },
    song: s && { name: s.name, bpm: s.bpm, seconds_per_bar: Math.round(t.bar * 1000) / 1000, length: clock(s.duration ?? 0), plays_from: clock(t.songStart), plays_to: clock(t.songStart + t.total), instrumental: s.instrumentalName ?? null, beat_confirmed: !!(s.steady || s.checked), big_changes: (s.moments ?? []).map((m) => ({ ...m, time: clock(m.time) })) },
    scenes: t.scenes.map(({ scene, index, start, dur }) => ({ number: index + 1, id: scene.id, type: scene.type, starts_at: `${start.toFixed(1)} s`, ...(s ? { song_time: clock(t.songStart + start) } : {}), lasts: `${dur.toFixed(1)} s`, bars: scene.bars, music: scene.music, ...(s?.instrumental ? { vocals: scene.vocals } : {}), ...Object.fromEntries(settingNames(SCENES[scene.type]).map((k) => { const v = scene[k], kind = SCENES[scene.type].fields.find((f) => f.key === k)?.kind; return [k, kind === "media" ? short(v) : kind === "medias" ? v.map(short) : v]; })) })),
    ...(notes.length ? { notes } : {}), to_fix: warnings(ad).map((w) => w.text),
  };
}
const guide = () => `# Making an ad with OnPitch

OnPitch turns a list of scenes into a video whose every cut lands on the beat of a song. You write the words and choose the scenes. OnPitch does the movement, the sound effects, the music mix and the timing.

## Steps
1. From the product description, work out: who it is for, the one problem it solves, and two to four things it does. Use only facts you were given. Never invent numbers, reviews, customers, prices or features. If you know the product's code or website, read it. Ask only for what you cannot do without: usually the song.
2. create_ad with the brand, the song and all the scenes in one call. Recordings and pictures are optional but make a much better ad; ask for them, or take screenshots of the product yourself if you can.
3. Read big_changes in the reply: the times where the song changes the most. Put the reveal of the name on one of them with update_ad: song.land {"time": "1:20", "scene": 3}. Pick a change that has room before it and enough song after it. If the person names a moment, use theirs. Do this again after changing the length of earlier scenes.
4. look_at_ad and check the pictures: is every line readable, does each scene show what its words say, is anything empty? Fix it and look again.
5. Tell the person what you made and give them the editor link. They can change anything there and you will see it: read the ad again with get_ad before editing it later.
6. render_ad when they are happy, then render_status until it is done, and give them the file's path.

## A shape that works (30 to 60 seconds)
Hook: the problem, in the viewer's words (closing scene used first, sound-bars or big-word) → the name (logo-reveal, on the song's change) → two or three proofs, one idea each (demo, full-screen) → a burst (colour-cuts or big-number, only with a true number) → close: claims, name, what to do next (closing). Vary the backgrounds from scene to scene.

## Writing the words
- Two to five words a line. Say it out loud: it should fit in a breath.
- One idea per scene. Verbs and nouns, no adjectives doing the work: "Drop in a song. It finds the beat."
- Say what the person gets, not what the product has.
- Write like someone talking. No "revolutionize", "seamless", "unleash", "elevate", "supercharge", "game-changer", "effortless", no "Not X. Just Y.", no exclamation marks, no emoji.
- Do not repeat a line or an idea. The last line should be the one they remember.
- A joke is good if it is true.

## Settings of the whole ad
shape: ${Object.entries(SHAPES).map(([k, v]) => `${k} (${v.name})`).join(", ")}. style: ${Object.entries(STYLES).map(([k, v]) => `${k} (${v.name})`).join(", ")}. brand.font: ${Object.keys(FONTS).join(", ")}, or give brand.font_file.
Lengths are in bars; a bar is four beats, 2 seconds at 120 beats a minute.

## Every scene also has
bars (1 to 32), music (${Object.keys(MUSIC).join(", ")}: how loud and open the song is; build into something important, full on the reveal and the proofs, soft at the close), vocals (true or false, only when the song has an instrumental).

## Scenes
${Object.values(SCENES).map((d) => `### ${d.type}\n${d.about} Usually ${d.bars} bars.\n${d.fields.map((f) => {
    const what = { text: `text, up to ${f.max} characters`, lines: `up to ${f.shown ?? f.max} lines (a list or text with line breaks)`, number: `number, ${f.unit}`, range: `${f.min} to ${f.max} ${f.unit}`, select: `one of ${Object.entries(f.options ?? {}).map(([k, v]) => `${k} (${v})`).join(", ")}`, toggle: "true or false", media: "full path of a video or picture on this computer", medias: `list of up to ${f.max} full paths of pictures or videos`, focus: "percent from the left and from the top of the recording" }[f.kind];
    return `- ${f.kind === "focus" ? "focusX, focusY" : f.key}: ${f.label}. ${what}.${f.hint ? ` ${f.hint}` : ""}`;
  }).join("\n")}`).join("\n\n")}
`;

/* ---- the tools ---- */
const str = (description) => ({ type: "string", description }), obj = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const AD = str("The ad's id, from list_ads or create_ad.");
const PARTS = {
  shape: { type: "string", enum: Object.keys(SHAPES) }, style: { type: "string", enum: Object.keys(STYLES) },
  brand: { ...obj({ name: str("Product name, up to 24 characters."), logo: { type: ["string", "null"], description: "Full path of a picture." }, accent: str("Main colour, such as #ff3d7f."), light: str("Light background colour."), dark: str("Dark background colour."), font: { type: "string", enum: Object.keys(FONTS) }, font_file: str("Full path of a font file.") }), description: "Name, logo, colours and font." },
  song: { ...obj({ file: str("Full path of the song."), instrumental: str("Full path of the same song without vocals. Scenes then choose whether vocals play."), start_at: str("Where in the song the ad starts, such as 0:45. It moves to the nearest bar."), land: { ...obj({ time: str("A moment in the song, such as 1:20."), scene: { type: "integer", description: "The scene number that should start at that moment." } }, ["time", "scene"]), description: "Starts a scene exactly on a moment in the song." }, bpm: { type: "number", description: "Only to correct a wrong tempo." } }), description: "The song and which part of it plays." },
  scenes: { type: "array", description: "All scenes in order. Each has a type and its settings (see guide). In update_ad, give a scene's id to keep it and change only the settings you list; scenes you leave out are removed.", items: { type: "object", properties: { id: str("An existing scene's id."), type: { type: "string", enum: Object.keys(SCENES) }, bars: { type: "integer" }, music: { type: "string", enum: Object.keys(MUSIC) } }, additionalProperties: true } },
};
let lastJob;
const TOOLS = {
  guide: { about: "How to make a good ad with OnPitch: the steps, how to write the text, and every scene with its settings. Read this first.", input: obj({}), reads: true, run: guide },
  list_ads: { about: "Lists the ads on this computer.", input: obj({}), reads: true, run: async () => (await get("ads")).map((a) => ({ ad: a.slug, name: a.name, changed: new Date(a.changed).toISOString() })) },
  get_ad: { about: "Reads an ad: brand, song with its biggest changes, every scene with its settings and timing, and things to fix. The person may have edited it, so read it before changing it.", input: obj({ ad: AD }, ["ad"]), reads: true, run: async ({ ad }) => report(ad, clean(await get(`ads/${ad}`))) },
  create_ad: { about: "Makes a new ad. Read the guide first, then give everything at once: brand, song and scenes with the text you wrote.", input: obj({ name: str("What to call the ad."), ...PARTS }, ["name", "scenes"]), run: async (a) => {
    const plain = new Map(); for (const s of a.scenes ?? []) { if (!SCENES[s?.type]) fail(`There is no scene type "${s?.type}". Use one of: ${Object.keys(SCENES).join(", ")}.`); settings(s, s.type, plain); }
    const { slug } = await get("ads", { method: "POST", json: { name: a.name } });
    try { const r = await apply(slug, { ...a, brand: { name: String(a.name).slice(0, 24), ...a.brand } }); return report(slug, r.ad, r.notes); } catch (e) { fail(`${e.message} The ad "${slug}" was created but is not finished: fix this and use update_ad on it.`); }
  } },
  update_ad: { about: "Changes an ad: any of its name, shape, style, brand, song or whole list of scenes. Only what you give is changed. The person can undo it in the editor.", input: obj({ ad: AD, name: str("New name."), ...PARTS }, ["ad"]), run: async ({ ad, ...a }) => { const r = await apply(ad, a); return report(ad, r.ad, r.notes); } },
  edit_scene: { about: "Changes some settings of one scene and leaves the rest alone.", input: obj({ ad: AD, scene: str("The scene's id, from get_ad."), settings: { type: "object", description: "The settings to change, such as {\"captions\": [\"Press play.\"], \"bars\": 3}.", additionalProperties: true } }, ["ad", "scene", "settings"]), run: async ({ ad, scene, settings: set }) => {
    const now = clean(await get(`ads/${ad}`)), s = now.scenes.find((x) => x.id === scene) ?? fail(`There is no scene with the id "${scene}".`), files = await bring(ad, [{ ...set, type: s.type }], now), want = settings(set, s.type, files);
    const r = await edit(ad, (a, notes) => { const x = a.scenes.find((y) => y.id === scene) ?? fail("That scene was just removed in the editor."); Object.assign(x, want); const bars = clean(a).scenes.find((y) => y.id === scene).bars; if (want.bars && bars !== want.bars) notes.push(`The scene is ${bars} bars, because its text needs that long.`); });
    return report(ad, r.ad, r.notes);
  } },
  look_at_ad: { about: "Shows pictures of the ad, one or two for each scene, or at the times you give. Use it to check your work.", input: obj({ ad: AD, times: { type: "array", items: { type: "number" }, description: "Seconds from the ad's start, up to 24. Leave out to see every scene." } }, ["ad"]), reads: true, run: async ({ ad, times }) => ({ picture: Buffer.from(await (await call(`ads/${ad}/look`, { method: "POST", json: { times } })).arrayBuffer()).toString("base64") }) },
  render_ad: { about: "Starts making the finished video. A minute of video takes a few minutes. Follow it with render_status.", input: obj({ ad: AD, quality: { type: "string", enum: ["draft", "final"], description: "draft is quicker, 30 frames a second. final is 60." } }, ["ad"]), run: async ({ ad, quality = "final" }) => { const { id } = await get(`ads/${ad}/render`, { method: "POST", json: { quality } }); lastJob = id; return { render: id, state: "working", next: "Call render_status until the state is done." }; } },
  render_status: { about: "Waits up to 40 seconds and tells how far a render is. Keep calling it until the state is done.", input: obj({ render: str("The id from render_ad.") }, ["render"]), reads: true, run: async ({ render }) => {
    let j; for (let i = 0; i < 40; i++) { j = await get(`jobs/${render}`); if (j.state !== "working") break; await new Promise((r) => setTimeout(r, 1000)); }
    return { state: j.state, ...(j.state === "working" ? { step: j.step, percent: Math.round(j.progress * 100) } : {}), ...(j.file ? { file: path.join((await ready()).ads, j.slug, "renders", j.file) } : {}), ...(j.error ? { error: j.error } : {}) };
  } },
};

/* ---- MCP: one JSON message per line ---- */
const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const write = (m) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`);
async function answer({ id, method, params = {} }) {
  if (method === "initialize") return write({ id, result: { protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[1], capabilities: { tools: {} }, serverInfo: { name: "onpitch", version: VERSION }, instructions: "OnPitch makes product ads cut to the beat of a song. Given a product description and a song, call guide, write the ad's text yourself, then create_ad, look_at_ad and, when the person is happy, render_ad." } });
  if (method === "ping") return write({ id, result: {} });
  if (method === "tools/list") return write({ id, result: { tools: Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.about, inputSchema: t.input, annotations: { readOnlyHint: !!t.reads, destructiveHint: false, openWorldHint: false } })) } });
  if (method === "tools/call") {
    const t = Object.hasOwn(TOOLS, params.name ?? "") ? TOOLS[params.name] : null; if (!t) return write({ id, error: { code: -32602, message: `There is no tool called ${params.name}.` } });
    try {
      const a = params.arguments ?? {}, missing = t.input.required.filter((k) => a[k] === undefined), extra = Object.keys(a).filter((k) => !t.input.properties[k]);
      if (missing.length) fail(`${params.name} needs: ${missing.join(", ")}.`); if (extra.length) fail(`${params.name} does not take: ${extra.join(", ")}.`);
      if (t.input.properties.ad && !/^[a-z0-9-]+$/.test(a.ad)) fail(`No such ad: "${a.ad}". Use an id from list_ads.`);
      const r = await t.run(a);
      write({ id, result: { content: [r?.picture ? { type: "image", data: r.picture, mimeType: "image/jpeg" } : { type: "text", text: typeof r === "string" ? r : JSON.stringify(r, null, 1) }] } });
    } catch (e) { write({ id, result: { isError: true, content: [{ type: "text", text: e.message }] } }); }
    return;
  }
  if (id !== undefined) write({ id, error: { code: -32601, message: "Not supported." } });
}
let open = 0, closed = false;
const leave = async () => { if (!closed || open) return; while (lastJob && (await get(`jobs/${lastJob}`).catch(() => ({}))).state === "working") await new Promise((r) => setTimeout(r, 1000)); process.exit(0); }; // lets a render finish
createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return; let m; try { m = JSON.parse(line); } catch { return write({ id: null, error: { code: -32700, message: "That message could not be read." } }); }
  open++; answer(m).catch((e) => write({ id: m.id ?? null, error: { code: -32603, message: e.message } })).finally(() => { open--; leave(); });
}).on("close", () => { closed = true; leave(); });

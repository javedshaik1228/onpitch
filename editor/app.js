import { SCENES } from "/src/scenes/index.js";
import { build } from "/src/compose.js";
import { newScene, clean, timing, warnings, SHAPES, MUSIC, FONTS } from "/src/model.js";
import { STYLES } from "/src/motion.js";
import { ICONS } from "/icons.js";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); for (const [k, v] of Object.entries(props)) if (k.includes("-")) e.setAttribute(k, v); e.append(...kids.filter((k) => k != null)); return e; };
let slug, ad, chosen, tab = "scene", past = [], future = [], gaps = [];

/* ---- talking to the server ---- */
async function call(path, { method = "POST", json, file, headers, whole } = {}) {
  const r = await fetch(`/api/${path}`, { method, headers, body: file ?? (json ? JSON.stringify(json) : undefined) }).catch(() => { throw new Error("OnPitch is not running. Start it again, then reload this page."); });
  const data = await r.json().catch(() => ({}));
  if (!r.ok && r.status !== 304) throw Object.assign(new Error(data.error ?? "Something went wrong."), { status: r.status });
  return whole ? { data, status: r.status, version: r.headers.get("ETag") } : data;
}
let toastTimer;
function toast(text) { $("toast").textContent = text; $("toast").hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => ($("toast").hidden = true), 7000); }
const safely = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message); } };

/* ---- changing the ad ---- */
let saving = Promise.resolve(), saveTimer, dirty = false, lastKey, lastAt = 0, version = null;
/** key: edits with the same key in quick succession undo as one step. */
function change(fn, { key, panel = true } = {}) {
  const before = JSON.stringify(ad);
  fn(ad); ad = clean(ad);
  if (JSON.stringify(ad) === before) return;
  if (!key || key !== lastKey || Date.now() - lastAt > 1500) { past.push(before); if (past.length > 200) past.shift(); }
  lastKey = key; lastAt = Date.now(); future = [];
  refresh(panel);
}
function step(from, to) { if (!from.length) return; to.push(JSON.stringify(ad)); ad = clean(JSON.parse(from.pop())); lastKey = null; refresh(); }
function refresh(panel = true) {
  if (!ad.scenes.some((s) => s.id === chosen)) chosen = ad.scenes[0]?.id;
  dirty = true; $("saved").textContent = "Saving…"; clearTimeout(saveTimer); saveTimer = setTimeout(save, 400);
  draw(panel); show(); remix();
}
function save() {
  clearTimeout(saveTimer);
  if (!dirty) return saving;
  dirty = false; const to = slug, data = ad;
  return (saving = saving.catch(() => {}).then(() => call(`ads/${to}`, { method: "PUT", json: data, whole: true, headers: to === slug && version ? { "If-Match": version } : {} })).then((r) => { if (to === slug) version = r.version; if (!dirty) $("saved").textContent = "Saved"; }, async (e) => {
    if (e.status === 412 && to === slug) { await follow(true); return toast("Your AI tool changed this ad at the same moment, so its version is shown. Undo brings yours back."); }
    dirty = true; $("saved").textContent = "Not saved"; toast(e.message); throw e; }));
}
/** Shows changes made outside this page, by an AI tool for example. They can be undone like any other. */
async function follow(force = false) {
  const at = slug, r = await call(`ads/${at}`, { method: "GET", whole: true, headers: version && !force ? { "If-None-Match": version } : {} });
  if (r.status === 304 || at !== slug || (dirty && !force) || r.version === version) return;
  const before = JSON.stringify(ad), old = new Map(ad.scenes.map((s) => [s.id, JSON.stringify(s)])); version = r.version; ad = clean(r.data); if (JSON.stringify(ad) === before) return;
  clearTimeout(saveTimer); dirty = false; past.push(before); if (past.length > 200) past.shift(); future = []; lastKey = null;
  const touched = ad.scenes.find((s) => old.get(s.id) !== JSON.stringify(s)); if (touched && !playing) chosen = touched.id; else if (!ad.scenes.some((s) => s.id === chosen)) chosen = ad.scenes[0]?.id;
  $("saved").textContent = "Updated from outside"; draw(true); show(); remix(); if (touched) peek(chosen);
}
async function names() { const all = await call("ads", { method: "GET" }), key = JSON.stringify(all.map((a) => [a.slug, a.name]).sort()); others = all.filter((a) => a.slug !== slug); if (key !== listed && document.activeElement !== $("ads")) { listed = key; $("ads").replaceChildren(...all.map((a) => el("option", { value: a.slug, textContent: a.name }))); $("ads").value = slug; } }
let looks = 0, listed;
setInterval(async () => { if (!slug || document.hidden || document.querySelector(".moving")) return; try { await saving; if (!dirty) await follow(); if (++looks % 4 === 0) await names(); } catch {} }, 1000);
addEventListener("hashchange", () => { const to = location.hash.slice(1); if (to && to !== slug) safely(() => open(to))(); });
addEventListener("beforeunload", (e) => { if (dirty) { save(); e.preventDefault(); } });

/* ---- preview: the same page the renderer records, moved to the current time ---- */
const frame = $("frame"), audio = new Audio();
let now = 0, playing = false, anchor = 0, frameTimer, ready = false, showing = 0;
const asset = (f) => `/ads/${slug}/media/${encodeURIComponent(f)}`;
function show() {
  clearTimeout(frameTimer);
  frameTimer = setTimeout(() => {
    const turn = ++showing;
    ready = false;
    frame.onload = async () => { await frame.contentDocument.fonts.ready; if (turn !== showing) return; ready = true; seek(now, false); };
    try { frame.srcdoc = build(ad, { asset, fontUrl: (f) => `/fonts/${f}`, at: now }); } catch (e) { toast(e.message); }
  }, 120);
}
function place() {
  if (!ready) return;
  const doc = frame.contentDocument;
  for (const a of doc.getAnimations()) a.currentTime = now * 1000;
  for (const v of doc.querySelectorAll("video")) {
    const s = ad.scenes.find((x) => `${x.id}-video` === v.id), at = now - Number(v.dataset.start), on = at >= 0 && at < Number(v.dataset.duration);
    if (!s || !v.duration) { if (v.readyState === 0) v.onloadedmetadata = place; continue; }
    const want = Math.min(Math.max(0, at) + s.clipStart, v.duration - 0.02), held = Math.max(0, at) + s.clipStart >= v.duration - 0.02;
    if (playing && on && !held) { if (v.paused) { v.currentTime = want; v.play().catch(() => {}); } else if (Math.abs(v.currentTime - want) > 0.08) v.currentTime = want; }
    else { if (!v.paused) v.pause(); if (Math.abs(v.currentTime - want) > 0.012 && !v.seeking) v.currentTime = want; else if (v.seeking) v.onseeked = () => { v.onseeked = null; place(); }; }
  }
}
function seek(t, sound = true) {
  const total = timing(ad).total;
  now = Math.min(Math.max(0, t), Math.max(0, total - 0.001)); anchor = performance.now() - now * 1000;
  if (sound && audio.src) audio.currentTime = now;
  place(); clockFace();
}
function clockFace() {
  const t = timing(ad), f = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
  $("time").textContent = `${f(now)} / ${f(t.total)}  ·  bar ${Math.min(t.bars, Math.floor(now / t.bar + 1e-6) + 1)} of ${t.bars}`;
  $("head").style.translate = `${(t.total ? now / t.total : 0) * $("track").clientWidth}px 0`;
}
let until = null;
/** Plays just the chosen scene, to show what a motion style does. */
function sample() { const r = timing(ad).scenes.find((x) => x.scene.id === chosen); if (!r) return; play(false); seek(r.start); play(true); until = r.start + r.dur; }
async function play(on = !playing) {
  until = null;
  if (on && !ad.scenes.length) return;
  if (on) {
    stopCheck();
    if (now >= timing(ad).total - 0.05) seek(0);
    if (audio.src) { audio.currentTime = now; await audio.play().catch(() => {}); }
    anchor = performance.now() - now * 1000; playing = true; requestAnimationFrame(tick);
  } else { playing = false; audio.pause(); place(); }
  $("play").textContent = playing ? "Pause" : "Play";
}
function tick() {
  if (!playing) return;
  let t = (performance.now() - anchor) / 1000;
  if (audio.src && !audio.paused && !audio.ended) { const off = audio.currentTime - t; if (Math.abs(off) > 0.15) t = audio.currentTime; else t += off * 0.1; anchor = performance.now() - t * 1000; } // the sound leads
  if (until != null && t >= until - 0.02) { play(false); return peek(chosen); }
  if (t >= timing(ad).total) { play(false); return seek(0); }
  now = t; place(); clockFace(); requestAnimationFrame(tick);
}
let mixTimer, mixing = 0, mixKey;
/** What the soundtrack depends on. Text and colour changes leave it alone. */
const soundKey = () => JSON.stringify([ad.style, ad.song && { ...ad.song, wave: 0 }, ad.scenes.map(({ focusX, focusY, bg, intro, tagline, line1, line2, address, ...s }) => s)]);
function remix() {
  const key = soundKey(); if (key === mixKey) return; mixKey = key;
  const turn = ++mixing; clearTimeout(mixTimer); $("sound").textContent = "Updating the sound…";
  mixTimer = setTimeout(async () => {
    try {
      const r = await call(`ads/${slug}/mix`, { json: ad }); if (turn !== mixing) return;
      gaps = r.gaps; const was = playing; audio.src = r.url; audio.currentTime = now; if (was) audio.play().catch(() => {});
      $("sound").textContent = ""; notes();
    } catch (e) { if (turn === mixing) { $("sound").textContent = "The sound could not be updated."; toast(e.message); } }
  }, 500);
}

/* ---- timeline ---- */
let drawn;
function draw(panel) {
  const t = timing(ad), pct = (bars) => `${(bars / (t.bars || 1)) * 100}%`;
  $("name").value !== ad.name && document.activeElement !== $("name") && ($("name").value = ad.name);
  $("undo").disabled = !past.length; $("redo").disabled = !future.length; $("render").disabled = !ad.scenes.length;
  const every = t.bars > 40 ? 4 : t.bars > 20 ? 2 : 1;
  $("ruler").replaceChildren(...Array.from({ length: Math.ceil(t.bars / every) }, (_, i) => { const s = el("span", { textContent: i * every + 1 }); s.style.left = pct(i * every); return s; }));
  $("blocks").replaceChildren(...t.scenes.map(({ scene, startBar, dur }) => {
    const b = el("button", { className: "block", "aria-pressed": String(scene.id === chosen), title: "Drag to move. Drag the right edge to change the length." }, el("b", { textContent: SCENES[scene.type].name }), el("small", { textContent: `${scene.bars} bars · ${dur.toFixed(1)} s · ${MUSIC[scene.music]}${scene.vocals && ad.song?.instrumental ? " + vocals" : ""}` }), el("i"));
    b.style.left = pct(startBar); b.style.width = pct(scene.bars); b.dataset.id = scene.id; b.onpointerdown = grab; b.onclick = () => pick(scene.id); return b;
  }));
  for (const [key, names] of [["shape", { wide: "Wide", tall: "Vertical" }], ["style", Object.fromEntries(Object.entries(STYLES).map(([k, s]) => [k, s.name]))]])
    $(key).replaceChildren(...Object.entries(names).map(([k, name]) => el("button", { textContent: name, "aria-pressed": String(ad[key] === k), onclick: () => { change((a) => { a[key] = k; }); if (key === "style") sample(); else if (!playing) peek(chosen); } })));
  if (drawn !== ad.shape) { drawn = ad.shape; size(); }
  wave(t); clockFace(); notes(); if (panel) panelDraw();
}
function pick(id) { chosen = id; tab = "scene"; document.querySelectorAll(".block").forEach((b) => b.setAttribute("aria-pressed", b.dataset.id === id)); panelDraw(); peek(id); }
/** While paused, shows a scene once its text has arrived, so edits can be seen. */
function peek(id, share) { const r = timing(ad).scenes.find((x) => x.scene.id === id); if (!r || playing) return; const settled = r.start + (share ? r.dur * share : r.scene.type === "demo" ? Math.min(r.dur * 0.6, 2.2) : r.dur * 0.72); if (share || now < settled || now >= r.start + r.dur) seek(settled); }
function grab(e) {
  if (e.button) return;
  const block = e.currentTarget, id = block.dataset.id, x0 = e.clientX, t = timing(ad), px = $("track").clientWidth / t.bars, row = t.scenes.find((r) => r.scene.id === id), size = e.target.tagName === "I";
  let moved = false, bars = row.scene.bars, to = row.index;
  block.setPointerCapture(e.pointerId);
  block.onpointermove = (m) => {
    const d = m.clientX - x0; if (!moved && Math.abs(d) < 4) return; moved = true; block.classList.add("moving");
    if (size) { bars = Math.min(32, Math.max(SCENES[row.scene.type].min(row.scene, t.beat), row.scene.bars + Math.round(d / px))); block.style.width = `${bars * px}px`; block.querySelector("small").textContent = `${bars} bars · ${(bars * t.bar).toFixed(1)} s`; }
    else { block.style.translate = `${d}px 0`; const edge = row.startBar + (d < 0 ? 0 : row.scene.bars) + d / px, rest = t.scenes.filter((r) => r !== row); to = rest.filter((r) => r.startBar + r.scene.bars / 2 < edge).length; rest.forEach((r) => { const el = document.querySelector(`[data-id="${r.scene.id}"]`), shift = r.index > row.index && rest.indexOf(r) < to ? -row.scene.bars : r.index < row.index && rest.indexOf(r) >= to ? row.scene.bars : 0; el.style.translate = `${shift * px}px 0`; }); }
  };
  const end = (ok) => () => {
    block.onpointermove = block.onpointerup = block.onpointercancel = null; if (!moved) return;
    block.onclick = null; chosen = id;
    if (ok) change((a) => { if (size) a.scenes[row.index].bars = bars; else a.scenes.splice(to, 0, ...a.scenes.splice(row.index, 1)); });
    draw(true); peek(id);
  };
  block.onpointerup = end(true); block.onpointercancel = end(false);
}
function wave(t) {
  const c = $("wave"), W = (c.width = c.clientWidth * devicePixelRatio), H = (c.height = 52 * devicePixelRatio), g = c.getContext("2d"), s = ad.song;
  if (!s?.wave || !t.total) return;
  const n = Math.floor(W / (3 * devicePixelRatio)), how = { soft: () => 0.5, build: (r) => 0.5 + r / 2, full: () => 1 };
  for (let i = 0; i < n; i++) {
    const at = ((i + 0.5) / n) * t.total, r = t.scenes.findLast((x) => x.start <= at), v = (s.wave[Math.floor(((t.songStart + at) / s.duration) * s.wave.length)] ?? 0) * how[r.scene.music]((at - r.start) / r.dur), h = Math.max(1, v * H * 0.86);
    g.fillStyle = r.scene.vocals && s.instrumental ? "#ffb454" : "#8c8b93"; g.fillRect((i / n) * W, (H - h) / 2, (W / n) * 0.62, h);
  }
}
function notes() {
  const list = warnings(ad), t = timing(ad);
  for (const g of gaps) list.push({ text: `The music goes quiet from ${g.from.toFixed(1)} to ${g.to.toFixed(1)} seconds.`, at: g.from });
  if (ad.song?.instrumental && ad.song.match < 0.12) list.push({ text: "The instrumental does not seem to match the song. Listen before you render.", tab: "song" });
  if (ad.song && !ad.song.steady && !ad.song.checked) list.push({ text: "The beat could not be confirmed. Check it with the click track.", tab: "song" });
  $("notes").replaceChildren(...list.map((n) => el("li", {}, el("button", { textContent: n.text, onclick: () => { if (n.at != null) return seek(Math.max(0, n.at - 1)); if (n.scene) return pick(n.scene); if (n.tab) { tab = n.tab; panelDraw(); } } }))));
  return t;
}
const scrub = (e) => { const go = (x) => { const b = $("track").getBoundingClientRect(); seek(((x - b.left) / b.width) * timing(ad).total); }; go(e.clientX); const t = e.currentTarget; t.setPointerCapture(e.pointerId); t.onpointermove = (m) => go(m.clientX); t.onpointerup = t.onpointercancel = () => (t.onpointermove = null); };
$("ruler").onpointerdown = $("wave").onpointerdown = scrub;

/* ---- side panel ---- */
function choose(use, accept, done, many = false) {
  const slot = async (files, box) => {
    if (!files.length) return; box.classList.add("busy"); box.textContent = use === "song" ? "Finding the beat…" : use === "instrumental" ? "Lining it up with the song…" : "Adding…"; const to = slug;
    try { await save(); for (const file of many ? [...files] : [files[0]]) { const r = await call(`ads/${to}/media?use=${use}&name=${encodeURIComponent(file.name)}`, { file }); if (to === slug) done(r); } } catch (e) { toast(e.message); } finally { panelDraw(); }
  };
  return (text) => { const b = el("button", { className: "drop", textContent: text, onclick: () => { const f = $("file"); f.accept = accept; f.multiple = many; f.value = ""; f.onchange = () => slot(f.files, b); f.click(); } }); b.ondragover = (e) => { e.preventDefault(); b.classList.add("over"); }; b.ondragleave = () => b.classList.remove("over"); b.ondrop = (e) => { e.preventDefault(); slot(e.dataTransfer.files, b); }; return b; };
}
const label = (text, input, hint) => el("label", {}, el("span", { textContent: text }), input, hint ? el("small", { textContent: hint }) : null);
const select = (options, value, on) => { const s = el("select", { onchange: () => on(s.value) }, ...Object.entries(options).map(([v, t]) => el("option", { value: v, textContent: t }))); s.value = value; return s; };
const check = (text, value, on) => { const i = el("input", { type: "checkbox", checked: value, onchange: () => on(i.checked) }), l = el("label", { className: "check" }, i, el("span", { textContent: text })); return l; };

function field(f, s) {
  const set = (v, opt) => change((a) => { a.scenes.find((x) => x.id === s.id)[f.key] = v; peek(s.id, f.peek); }, opt), quiet = { key: `${s.id}.${f.key}`, panel: false };
  if (f.kind === "text") return label(f.label, el("input", { value: s[f.key] ?? "", maxLength: f.max, oninput: (e) => set(e.target.value, quiet) }), f.hint);
  if (f.kind === "lines") return label(f.label, el("textarea", { rows: 3, value: s[f.key] ?? "", oninput: (e) => set(e.target.value.split("\n").slice(0, f.max).join("\n"), quiet) }), f.hint ?? `Up to ${f.max} lines.`);
  if (f.kind === "number") return label(`${f.label} (${f.unit})`, el("input", { type: "number", min: f.min, step: f.step, max: Math.max(0, (s.media?.duration ?? 1) - 0.1).toFixed(1), value: s[f.key], oninput: (e) => { const v = Number(e.target.value); if (Number.isFinite(v)) set(Math.min(Math.max(0, v), Math.max(0, (s.media?.duration ?? 1) - 0.1)), quiet); } }));
  if (f.kind === "range") { const text = () => `${f.label}: ${s[f.key]}${f.unit}`, l = label(text(), el("input", { type: "range", min: f.min, max: f.max, step: f.step ?? 1, value: s[f.key], oninput: (e) => { s[f.key] = Number(e.target.value); l.firstChild.textContent = text(); set(Number(e.target.value), quiet); } })); return l; }
  if (f.kind === "select") return label(f.label, select(f.options, s[f.key], (v) => set(v)));
  if (f.kind === "toggle") return check(f.label, s[f.key], (v) => set(v));
  if (f.kind === "media") return el("div", { className: "item" }, el("span", { textContent: f.label }), choose("clip", "video/*,image/*,.mkv,.mov", (r) => change((a) => { const x = a.scenes.find((y) => y.id === s.id); if (x) { x.media = { file: r.file, kind: r.kind, name: r.name, duration: r.duration ?? 0 }; x.clipStart = 0; } }))(s.media ? `${s.media.name}. Click or drop to replace.` : "Click to choose, or drop a file here"));
  if (f.kind === "medias") {
    const add = (r) => change((a) => { const x = a.scenes.find((y) => y.id === s.id); if (x && x[f.key].length < f.max) x[f.key].push({ file: r.file, poster: r.poster ?? r.file, kind: r.kind, name: r.name }); });
    return el("div", { className: "item" }, el("span", { textContent: `${f.label} (${s[f.key].length} of ${f.max})` }), s[f.key].length ? el("div", { className: "clips" }, ...s[f.key].map((it, i) => el("button", { "aria-label": `Remove ${it.name}`, onclick: () => set(s[f.key].filter((_, k) => k !== i)) }, el("img", { src: asset(it.poster), alt: "" })))) : null, s[f.key].length < f.max ? choose("clip", "video/*,image/*,.mkv,.mov", add, true)("Click to choose, or drop several files here") : null, el("small", { textContent: f.hint }));
  }
  if (f.kind === "focus") {
    const dot = el("i"), at = (x, y) => { dot.style.left = `${x}%`; dot.style.top = `${y}%`; }, box = el("div", { className: "focus" }, s.media ? el(s.media.kind === "video" ? "video" : "img", { src: asset(s.media.file) + (s.media.kind === "video" ? `#t=${s.clipStart + 1}` : ""), muted: true }) : null, dot); at(s.focusX, s.focusY);
    box.onpointerdown = (e) => { box.setPointerCapture(e.pointerId); const go = (m) => { const b = box.getBoundingClientRect(), p = (v) => Math.round(Math.min(100, Math.max(0, v * 100))), x = p((m.clientX - b.left) / b.width), y = p((m.clientY - b.top) / b.height); at(x, y); change((a) => Object.assign(a.scenes.find((q) => q.id === s.id), { focusX: x, focusY: y }), { key: `${s.id}.focus`, panel: false }); }; go(e); box.onpointermove = go; box.onpointerup = box.onpointercancel = () => (box.onpointermove = null); };
    const nudge = (k, name) => el("input", { type: "number", min: 0, max: 100, value: s[k], "aria-label": name, onchange: (e) => change((a) => { a.scenes.find((q) => q.id === s.id)[k] = Math.min(100, Math.max(0, Number(e.target.value) || 0)); }) });
    return el("div", { className: "item" }, el("span", { textContent: `${f.label} (click the spot)` }), box, el("div", { className: "three", style: "grid-template-columns:1fr 1fr" }, nudge("focusX", "Zoom spot, percent from the left"), nudge("focusY", "Zoom spot, percent from the top")));
  }
}
const views = {
  scene() {
    const i = ad.scenes.findIndex((s) => s.id === chosen), s = ad.scenes[i]; if (!s) return [el("p", { textContent: "Add a scene from the bar below." })];
    const d = SCENES[s.type], set = (k, v) => change((a) => { a.scenes[i][k] = v; }), move = (by) => change((a) => a.scenes.splice(i + by, 0, ...a.scenes.splice(i, 1))), least = d.min(s, timing(ad).beat);
    return [el("div", {}, el("h2", { textContent: d.name }), el("p", { textContent: d.about })),
      ...d.fields.filter((f) => !f.when || f.when(s)).map((f) => field(f, s)),
      label("Length in bars", el("input", { type: "number", min: least, max: 32, value: s.bars, onchange: (e) => set("bars", Number(e.target.value)) }), `At least ${least} for this text.`),
      label("Music", select(MUSIC, s.music, (v) => set("music", v))),
      ad.song?.instrumental ? check("Vocals in this scene", s.vocals, (v) => set("vocals", v)) : null,
      el("div", { className: "row" }, el("button", { textContent: "Move left", disabled: !i, onclick: () => move(-1) }), el("button", { textContent: "Move right", disabled: i === ad.scenes.length - 1, onclick: () => move(1) })),
      el("div", { className: "row" }, el("button", { textContent: "Duplicate", onclick: () => change((a) => { const c = { ...structuredClone(s), id: newScene(s.type).id }; a.scenes.splice(i + 1, 0, c); chosen = c.id; }) }), el("button", { textContent: "Remove", onclick: () => change((a) => a.scenes.splice(i, 1)) }))];
  },
  song() {
    const s = ad.song, add = choose("song", "audio/*", (r) => { taps = []; change((a) => { const keep = a.song; a.song = { file: r.file, name: r.name, duration: r.duration, wave: r.wave, moments: r.moments, bpm: r.bpm, first: r.first, steady: r.steady, startBar: 0, instrumental: null, instrumentalOffset: 0 }; if (keep) for (const x of a.scenes) x.vocals = false; }); });
    if (!s) return [el("h2", { textContent: "Song" }), el("p", { textContent: "Scenes last whole bars of your song, so every cut lands on the beat." }), add("Click to choose a song, or drop one here")];
    const t = timing(ad), set = (o) => { stopCheck(); change((a) => Object.assign(a.song, o)); }, beat = 60 / s.bpm, bar = beat * 4, wrap = (v, b = bar) => ((v % b) + b) % b;
    const retime = (bpm, first = s.first) => set({ bpm, first: wrap(first, 240 / bpm), startBar: Math.max(0, Math.round((t.songStart - first) / (240 / bpm))), checked: true });
    const map = el("div", { id: "songmap", title: "Drag to choose the part of the song" }), c = el("canvas", { width: 620, height: 128 }), win = el("i"), g = c.getContext("2d");
    g.fillStyle = "#a9a8af"; for (let k = 0; k < 155; k++) { const h = Math.max(2, (s.wave?.[Math.floor((k / 155) * s.wave.length)] ?? 0) * 110); g.fillRect(k * 4, 64 - h / 2, 2.4, h); }
    const most = Math.max(0, Math.floor((s.duration - s.first - t.total) / bar)), spot = (b) => { win.style.left = `${((s.first + b * bar) / s.duration) * 100}%`; win.style.width = `${Math.min(100, (t.total / s.duration) * 100)}%`; }; spot(s.startBar);
    map.onpointerdown = (e) => { map.setPointerCapture(e.pointerId); const w = map.clientWidth, x0 = e.clientX, inWin = e.target === win; let b = inWin ? s.startBar : null; const from = b ?? Math.round(((e.offsetX / w) * s.duration - t.total / 2 - s.first) / bar), go = (m) => { b = Math.min(most, Math.max(0, from + Math.round((((m.clientX - x0) / w) * s.duration) / bar))); spot(b); }; go(e); map.onpointermove = go; map.onpointerup = () => { map.onpointermove = null; set({ startBar: b }); }; map.onpointercancel = () => { map.onpointermove = null; spot(s.startBar); }; };
    map.append(c, win);
    const time = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;
    return [el("h2", { textContent: "Song" }), add(`${s.name}. Click or drop to replace.`),
      el("div", { className: "item" }, el("span", { textContent: `Part used: ${time(t.songStart)} to ${time(t.songStart + t.total)}` }), map, label("Start at bar", el("input", { type: "number", min: 1, max: most + 1, value: s.startBar + 1, onchange: (e) => set({ startBar: Math.min(most, Math.max(0, Number(e.target.value) - 1)) }) }))),
      el("div", { className: "item" }, el("span", { textContent: `Beat: ${s.bpm} beats a minute` }), el("small", { textContent: s.checked ? "Set by you." : s.steady ? "Found automatically. The tempo holds steady." : "Found automatically, but not confirmed. Please listen." }), el("button", { id: "listen", className: "main", textContent: "Listen with clicks", onclick: listen }), el("small", { textContent: "The clicks should land on the drums, with the high click on the first beat of each bar." })),
      el("div", { className: "item" }, el("span", { textContent: "If the clicks are off" }),
        el("div", { className: "row" }, el("button", { textContent: "10 ms earlier", onclick: () => retime(s.bpm, s.first - 0.01) }), el("button", { textContent: "10 ms later", onclick: () => retime(s.bpm, s.first + 0.01) })),
        el("div", { className: "row" }, el("button", { textContent: "Half speed", disabled: s.bpm < 80, onclick: () => retime(s.bpm / 2) }), el("button", { textContent: "Double speed", disabled: s.bpm > 150, onclick: () => retime(s.bpm * 2) })),
        el("button", { textContent: "High click is on the wrong beat: move it by one", onclick: () => retime(s.bpm, s.first + beat) }),
        el("button", { textContent: "Tap the beat while it plays", id: "tap", onclick: tap }),
        label("Or type the beats per minute", el("input", { type: "number", min: 40, max: 300, step: 0.01, value: s.bpm, onchange: (e) => { const v = Number(e.target.value); if (v >= 40 && v <= 300) retime(v); } }))),
      el("div", { className: "item" }, el("span", { textContent: "Instrumental (optional)" }), choose("instrumental", "audio/*", (r) => change((a) => Object.assign(a.song, { instrumental: r.file, instrumentalName: r.name, instrumentalOffset: r.offset, match: r.match })))(s.instrumental ? `${s.instrumentalName}. Click or drop to replace.` : "Add the version without vocals"),
        el("small", { textContent: s.instrumental ? (s.match < 0.12 ? "This does not seem to be the same song." : "Lined up with the song. Choose which scenes have vocals in their settings.") : "With both versions, you choose which scenes have vocals." }),
        s.instrumental ? el("button", { textContent: "Remove instrumental", onclick: () => set({ instrumental: null, instrumentalOffset: 0 }) }) : null),
      el("button", { textContent: "Remove song", onclick: () => { stopCheck(); change((a) => { a.song = null; }); } })];
  },
  brand() {
    const b = ad.brand, set = (k, v, opt) => change((a) => { a.brand[k] = v; }, opt), colour = (k, text) => label(text, el("input", { type: "color", value: b[k], oninput: (e) => set(k, e.target.value, { key: `brand.${k}`, panel: false }) }));
    return [el("h2", { textContent: "Brand" }), label("Product name", el("input", { value: b.name, maxLength: 24, oninput: (e) => set("name", e.target.value, { key: "brand.name", panel: false }) })),
      el("div", { className: "item" }, el("span", { textContent: "Logo" }), choose("logo", "image/*", (r) => set("logo", r.file))(b.logo ? `${b.logo}. Click or drop to replace.` : "Click to choose, or drop a picture here"), b.logo ? el("button", { textContent: "Remove logo", onclick: () => set("logo", null) }) : null),
      el("div", { className: "three" }, colour("accent", "Main"), colour("light", "Light"), colour("dark", "Dark")),
      label("Font", select({ ...Object.fromEntries(Object.entries(FONTS).map(([k, f]) => [k, f.name])), ...(b.fontFile ? { custom: "Your font" } : {}) }, b.font, (v) => set("font", v))),
      choose("font", ".woff2,.woff,.ttf,.otf", (r) => change((a) => Object.assign(a.brand, { font: "custom", fontFile: r.file })))(b.fontFile ? "Replace your font" : "Add your own font"),
      others.length ? label("Copy the brand from another ad", select({ "": "Choose an ad", ...Object.fromEntries(others.map((o) => [o.slug, o.name])) }, "", safely(async (from) => { if (!from) return; const src = await call(`ads/${from}`, { method: "GET" }), out = { ...src.brand }, bring = async (f, use) => { if (!f) return null; const blob = await (await fetch(`/ads/${from}/media/${encodeURIComponent(f)}`)).blob(); return (await call(`ads/${slug}/media?use=${use}&name=${encodeURIComponent(f)}`, { file: blob })).file; }; out.logo = await bring(out.logo, "logo"); out.fontFile = await bring(out.fontFile, "font"); change((a) => { a.brand = out; }); }))) : null];
  },
};
function panelDraw() { document.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === tab)); const p = $("panel"), y = p.scrollTop; p.replaceChildren(...views[tab]().filter(Boolean)); p.scrollTop = p.dataset.for === tab + chosen ? y : 0; p.dataset.for = tab + chosen; }

/* ---- checking the beat by ear ---- */
const clicks = new Audio(); let taps = [], checking = null;
clicks.onended = () => { stopCheck(); };
function stopCheck() { clicks.pause(); checking = null; taps = []; if ($("listen")) $("listen").textContent = "Listen with clicks"; }
const listen = safely(async () => {
  if (checking) return stopCheck();
  play(false); const b = $("listen"); b.disabled = true;
  try { const r = await call(`ads/${slug}/clicks`, { json: ad }); clicks.src = r.url; await clicks.play(); checking = r; taps = []; if ($("listen")) $("listen").textContent = "Stop"; } finally { b.disabled = false; }
});
async function tap() {
  if (!checking) { await listen(); $("tap").textContent = "Now tap here on every beat"; return; }
  taps.push(clicks.currentTime + checking.from);
  if (taps.length < 8) { $("tap").textContent = `Keep tapping: ${8 - taps.length} more`; return; }
  // straight line through the taps; keep the found beat if the taps agree with it
  const n = taps.length, mx = (n - 1) / 2, my = taps.reduce((a, b) => a + b, 0) / n, slope = taps.reduce((a, y, i) => a + (i - mx) * (y - my), 0) / taps.reduce((a, _, i) => a + (i - mx) ** 2, 0), bpm = Math.round((60 / slope) * 10) / 10, s = ad.song, near = Math.abs(bpm / s.bpm - 1) < 0.03;
  const first = my - mx * slope; stopCheck(); if (!(bpm >= 40 && bpm <= 300)) return toast("Those taps were uneven. Try again.");
  change((a) => { const use = near ? s.bpm : bpm, bar = 240 / use, was = timing(ad).songStart; Object.assign(a.song, { bpm: use, first: near ? s.first : ((first % bar) + bar) % bar, checked: true }); a.song.startBar = Math.max(0, Math.round((was - a.song.first) / bar)); });
  toast(near ? "Your taps match the tempo it found." : `Set to ${bpm} beats a minute. Listen again to check.`);
}

/* ---- rendering ---- */
let job;
$("render").onclick = safely(async () => { play(false); stopCheck(); await save(); job = (await call(`ads/${slug}/render`, { json: { quality: $("quality").value } })).id; $("jobvideo").hidden = $("jobfile").hidden = true; $("jobbar").hidden = $("jobcancel").hidden = false; $("jobbar").removeAttribute("value"); $("jobtitle").textContent = "Rendering your ad"; $("jobtext").textContent = "Mixing the sound"; $("job").showModal(); $("render").disabled = true; watch(job, slug); });
async function watch(id, from) {
  let j; try { j = await call(`jobs/${id}`, { method: "GET" }); } catch (e) { $("render").disabled = false; $("jobtitle").textContent = "The render stopped"; $("jobtext").textContent = e.message; return; }
  if (j.state === "working") { $("jobtext").textContent = `${j.step}${j.progress ? `: ${Math.round(j.progress * 100)}%` : ""}. You can close this and keep editing.`; if (j.progress) $("jobbar").value = j.progress; return setTimeout(() => watch(id, from), 700); }
  $("render").disabled = false; $("jobbar").hidden = $("jobcancel").hidden = true;
  if (j.state === "done") { const url = `/ads/${from}/renders/${j.file}`; $("jobtitle").textContent = "Your ad is ready"; $("jobtext").textContent = `Saved in ads/${from}/renders/${j.file}`; $("jobvideo").src = $("jobfile").href = url; $("jobvideo").hidden = $("jobfile").hidden = false; if (!$("job").open) $("job").showModal(); }
  else { $("jobtitle").textContent = j.state === "cancelled" ? "Render cancelled" : "The render failed"; $("jobtext").textContent = j.error ?? ""; if (j.detail) console.error(j.detail); if (j.state === "failed" && !$("job").open) $("job").showModal(); }
}
$("jobcancel").onclick = safely(() => call(`jobs/${job}/cancel`)); $("jobclose").onclick = () => $("job").close(); $("job").onclose = () => $("jobvideo").pause();

/* ---- opening ads ---- */
let others = [];
async function open(to) {
  await save(); play(false); stopCheck(); const got = await call(`ads/${to}`, { method: "GET", whole: true }); ad = clean(got.data); slug = to; version = got.version; past = []; future = []; gaps = []; now = 0; mixKey = null; audio.removeAttribute("src"); chosen = ad.scenes[0]?.id;
  history.replaceState(null, "", `#${slug}`); listed = null; $("ads").blur(); await names(); $("saved").textContent = "Saved"; draw(true); peek(chosen); show(); remix();
}
const ask = (value) => new Promise((ok) => { const d = $("ask"); $("askname").value = value; d.returnValue = ""; d.onclose = () => ok(d.returnValue === "yes" && $("askname").value.trim()); d.showModal(); $("askname").select(); });
const make = safely(async (from) => { const name = await ask(from ? `${ad.name} copy` : "My ad"); if (!name) return; await save(); const { slug: s } = await call("ads", { json: { name, from } }); await open(s); });
$("new").onclick = () => make(); $("copy").onclick = () => make(slug); $("ads").onchange = safely(() => open($("ads").value));
$("name").oninput = (e) => change((a) => { a.name = e.target.value || "Untitled ad"; }, { key: "name", panel: false });
$("undo").onclick = () => step(past, future); $("redo").onclick = () => step(future, past); $("play").onclick = () => play(); $("home").onclick = () => seek(0);
document.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { tab = b.dataset.tab; panelDraw(); }));
const icon = (type) => { const t = document.createElement("template"); t.innerHTML = `<svg viewBox="0 0 96 54" aria-hidden="true">${ICONS[type]}</svg>`; return t.content.firstChild; };
$("add").append(...Object.values(SCENES).map((d) => el("button", { "data-type": d.type, onclick: () => { $("add").hidePopover(); change((a) => { const s = newScene(d.type), i = a.scenes.findIndex((x) => x.id === chosen); a.scenes.splice(i + 1, 0, s); chosen = s.id; tab = "scene"; }); peek(chosen); } }, icon(d.type), el("b", { textContent: d.name }), el("small", { textContent: d.about }))));
addEventListener("keydown", (e) => {
  const typing = /^(input|textarea|select)$/i.test(e.target.tagName) && e.target.type !== "checkbox" && e.target.type !== "range"; if (document.querySelector("dialog[open]")) return;
  if ((e.ctrlKey || e.metaKey) && !typing && /^[zy]$/i.test(e.key)) { e.preventDefault(); e.key.toLowerCase() === "y" || e.shiftKey ? step(future, past) : step(past, future); }
  else if (!typing && e.key === " " && e.target.tagName !== "BUTTON") { e.preventDefault(); play(); }
  else if (!typing && e.key === "Home") seek(0);
});
const size = () => { const { W, H } = SHAPES[ad?.shape ?? "wide"], b = $("stage"), k = Math.min(b.clientWidth / W, b.clientHeight / H); Object.assign($("view").style, { width: `${W}px`, height: `${H}px`, transform: `translate(${(b.clientWidth - W * k) / 2}px, ${(b.clientHeight - H * k) / 2}px) scale(${k})` }); if (ad) { wave(timing(ad)); clockFace(); } };
new ResizeObserver(size).observe($("stage"));
await safely(async () => { let all = await call("ads", { method: "GET" }); if (!all.length) { await call("ads", { json: { name: "My first ad" } }); all = await call("ads", { method: "GET" }); } const want = location.hash.slice(1); await open(all.some((a) => a.slug === want) ? want : all[0].slug); size(); })();

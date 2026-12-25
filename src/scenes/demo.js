import { esc, words, count } from "../html.js";
import { wordsIn } from "./parts.js";

const lines = (s) => String(s.captions ?? "").split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 4);
const BOX = { beside: { x: 730, w: 1100 }, big: { x: 280, w: 1360 } };
const BAR_H = 58;

/** Where the window sits, when each caption lands and when the zoom happens. */
export function plan(s, c) {
  const b = BOX[s.layout] ?? BOX.beside, top = s.frame === "browser" ? BAR_H : 0;
  const caps = lines(s), h = Math.round((b.w * 9) / 16) + top;
  const y = s.layout === "big" ? (caps.length ? 70 : (c.H - h) / 2) : (c.H - h) / 2;
  const zoomBeat = s.zoom ? Math.min(c.beats - 4, Math.max(4, Math.round((c.beats * s.zoomAt) / 400) * 4)) : c.beats;
  const start = c.first ? 0 : 1;
  return { x: b.x, y, w: b.w, h, top, caps, zoomBeat, at: caps.map((_, i) => (i ? Math.max(start + i, Math.round((i * zoomBeat) / caps.length)) : start)) };
}

export default {
  type: "demo", name: "Product demo", about: "Your screen recording in a window, with captions and a zoom.",
  bars: 6, music: "full", min: (s) => Math.max(2, Math.ceil(lines(s).length / 2) + (s.zoom ? 1 : 0)),
  defaults: { media: null, clipStart: 0, captions: "Press play.\nSee it work.", layout: "beside", frame: "browser", address: "", bg: "light", zoom: true, zoomAt: 50, zoomBy: 1.3, focusX: 50, focusY: 50 },
  fields: [
    { key: "media", label: "Screen recording or picture", kind: "media" },
    { key: "clipStart", label: "Start the recording at", kind: "number", min: 0, step: 0.1, unit: "s", when: (s) => s.media?.kind === "video" },
    { key: "captions", label: "Captions, one per line", kind: "lines", max: 4 },
    { key: "layout", label: "Layout", kind: "select", options: { beside: "Text beside", big: "Big screen" } },
    { key: "frame", label: "Frame", kind: "select", options: { browser: "Browser", plain: "Plain" } },
    { key: "address", label: "Address bar text", kind: "text", max: 40, when: (s) => s.frame === "browser" },
    { key: "bg", label: "Background", kind: "select", options: { light: "Light", dark: "Dark", accent: "Main colour" } },
    { key: "zoom", label: "Zoom in", kind: "toggle" },
    { key: "zoomAt", label: "Zoom when", kind: "range", min: 20, max: 85, unit: "%", when: (s) => s.zoom },
    { key: "zoomBy", label: "How close", kind: "range", min: 1, max: 2.5, step: 0.1, unit: "×", when: (s) => s.zoom },
    { key: "focus", label: "Zoom on", kind: "focus", when: (s) => s.zoom },
  ],
  sounds(s, c) {
    const p = plan(s, c);
    return [
      c.first ? { fx: "impact", at: 0, level: 0.34 } : { fx: "whoosh", at: c.u(0.2), level: 0.12 },
      ...p.at.slice(1).map((b) => ({ fx: "tick", at: b * c.beat, level: 0.13 })),
      ...(s.zoom ? [{ fx: "whoosh", at: p.zoomBeat * c.beat, level: 0.14 }] : []),
    ];
  },
  warn(s, dur, t) {
    const out = [];
    if (!s.media) out.push("add a screen recording or picture.");
    else if (s.media.kind === "video" && s.media.duration - s.clipStart < dur - 0.1) out.push("the recording is shorter than the scene, so its last frame will be held.");
    if (lines(s).some((l) => count(l) > 7)) out.push("a caption is long. Aim for seven words or fewer.");
    return out;
  },
  /** The clip a scene plays, for the preview and the renderer. */
  clip: (s) => (s.media?.kind === "video" ? { file: s.media.file, from: s.clipStart, duration: s.media.duration } : null),
  html(s, c) {
    const id = s.id, p = plan(s, c), src = s.media && c.asset(s.media.file);
    const media = !s.media ? `<div class="empty">Your recording goes here</div>`
      : s.media.kind === "video" ? `<video id="${id}-video" class="media" src="${src}" data-start="${c.start}" data-duration="${c.dur}" data-track-index="${20 + c.index}" muted playsinline></video>`
      : `<img class="media" src="${src}" alt="">`;
    const cap = s.layout === "big" ? `left:160px;top:${p.y + p.h + 24}px;width:1600px;height:${c.H - p.y - p.h - 60}px;text-align:center;--size:92px;align-content:center`
      : `left:100px;top:240px;width:570px;height:600px;--size:138px;align-content:center`;
    return `<div class="stage" style="perspective:2200px">
      ${p.caps.map((t, i) => `<div class="big cap" id="${id}-cap${i}" data-fit style="${cap}">${words(`${id}-${i}`, t).html}</div>`).join("")}
      <div class="win" id="${id}-win" style="left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px">
        ${p.top ? `<div class="bar"><i></i><i></i><i></i><b>${esc(s.address)}</b></div>` : ""}
        <div class="screen" style="top:${p.top}px">${media}</div>
      </div></div>`;
  },
  motion(s, c, m) {
    const id = s.id, p = plan(s, c), { u, beat, dur, style, W, H } = c, win = `${id}-win`;
    if (c.first) m.move(win, { scale: [1.08, 1] }, 0, u(0.7), style.enter);
    else m.move(win, { translate: [[1000, 0], [0, 0]], turn: [[8, -38], [0, 0]], opacity: [0, 1] }, 0, u(0.85), style.enter);
    p.caps.forEach((text, i) => {
      const at = p.at[i] * beat, end = (p.at[i + 1] ?? p.zoomBeat) * beat, out = u(0.24);
      wordsIn(m, c, words(`${id}-${i}`, text).ids, at, { solid: c.first && !i });
      if (!i && !c.first) m.set(`${id}-cap0`, "opacity", 0, 1, at);
      if (i) m.set(`${id}-cap${i}`, "opacity", 0, 1, at);
      if (i < p.caps.length - 1 || s.zoom || !c.last) m.move(`${id}-cap${i}`, { translate: [[0, 0], [-90, 0]], opacity: [1, 0], blur: [0, 12] }, end - out, out, style.exit);
    });
    let scale = 1, pos = [0, 0];
    if (s.zoom) {
      const cover = Math.max(W / p.w, H / (p.h - p.top)); // fills the frame with the recording
      scale = cover * s.zoomBy;
      const mid = [p.x + p.w / 2, p.y + p.h / 2], scr = { x: p.x, y: p.y + p.top, w: p.w, h: p.h - p.top };
      const f = [scr.x + (scr.w * s.focusX) / 100, scr.y + (scr.h * s.focusY) / 100];
      pos = [0, 1].map((k) => {
        const size = [W, H][k], lo = [scr.x, scr.y][k], hi = lo + [scr.w, scr.h][k];
        const want = size / 2 - mid[k] - (f[k] - mid[k]) * scale;
        return Math.min(-mid[k] - (lo - mid[k]) * scale, Math.max(size - mid[k] - (hi - mid[k]) * scale, want)); // never past the edge
      });
      const go = u(0.7), at = p.zoomBeat * beat - go / 2;
      m.move(win, { translate: [[0, 0], pos], scale: [1, scale], borderRadius: ["22px", "0px"] }, at, go, "inOut");
    }
    if (!c.last) {
      const out = u(0.3);
      m.move(win, { scale: [scale, scale * 1.18], translate: [pos, pos.map((v) => v * 1.18)], opacity: [1, 0], blur: [0, 18] }, dur - out, out, style.exit);
    }
  },
};

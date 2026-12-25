import { esc } from "../html.js";
import { rows, scrollHTML, scroll, timed, lineup } from "./parts.js";

const keys = (s) => String(s.keys ?? "").split("+").map((x) => x.trim()).filter(Boolean).slice(0, 3);
const lead = (s) => (keys(s).length ? 4 : 0);
const lines = (s, c) => lineup(s.lines, 6, c, lead(s));

export default {
  type: "full-screen", name: "Full-screen feature", about: "Keys are pressed, then your clip fills the screen beside moving lines.",
  bars: 4, music: "full", min: (s) => 1 + (keys(s).length ? 1 : 0) + (!timed(s.lines) && rows(s.lines, 6).length > 4 ? 1 : 0),
  defaults: { keys: "Shift + L", media: null, clipStart: 0, lines: "Big picture.\nBig words.\nNothing in the way.", bg: "dark", glow: true },
  fields: [
    { key: "keys", label: "Keys to press first", kind: "text", max: 24, hint: "Joined with +, such as Shift + L. Leave empty to skip." },
    { key: "media", label: "Recording or picture", kind: "media" },
    { key: "clipStart", label: "Start the recording at", kind: "number", min: 0, step: 0.1, unit: "s", when: (s) => s.media?.kind === "video" },
    { key: "lines", label: "Lines, one per row", kind: "lines", max: 200, shown: 6, hint: "Up to 6, spread over the beats. Or paste timed lyrics, such as [1:20.4] words, and they follow the song." },
    { key: "bg", label: "Background", kind: "select", options: { dark: "Dark", light: "Light", accent: "Main colour" } },
    { key: "glow", label: "Colour glow", kind: "toggle", when: (s) => s.bg === "dark" },
  ],
  sounds(s, c) {
    const k = keys(s);
    return [...(c.first ? [{ fx: "impact", at: 0, level: 0.34 }] : []), ...k.map((_, i) => ({ fx: "tick", at: (1 + i * (k.length > 2 ? 0.5 : 1)) * c.beat, level: 0.24 })), { fx: "whoosh", at: Math.max(c.u(0.2), lead(s) * c.beat), level: 0.14 }];
  },
  warn: (s, dur, t) => (!s.media ? ["add a recording or picture."] : s.media.kind === "video" && s.media.duration - s.clipStart < dur - lead(s) * t.beat - 0.1 ? ["the recording is shorter than the scene, so its last frame will be held."] : []),
  clip: (s, beat) => (s.media?.kind === "video" ? { file: s.media.file, from: s.clipStart, duration: s.media.duration, lead: lead(s) * beat } : null),
  html(s, c) {
    const id = s.id, k = keys(s), list = lines(s, c).list, hasLines = list.length > 0, box = c.tall ? { x: 50, y: hasLines ? 300 : 660, w: 980, h: 620 } : hasLines ? { x: 70, y: 235, w: 1084, h: 610 } : { x: 160, y: 90, w: 1600, h: 900 };
    const side = c.tall ? { x: 70, y: 1040, w: 940, h: 620, size: 104, pitch: 142 } : { x: 1220, y: 190, w: 640, h: 700, size: 88, pitch: 124 };
    return `${s.glow && s.bg === "dark" ? `<div class="glow" id="${id}-glow"></div>` : ""}
      ${k.length ? `<div class="keys" id="${id}-keys">${k.map((t, i) => `${i ? `<b>+</b>` : ""}<kbd id="${id}-key${i}">${esc(t)}</kbd>`).join("")}</div>` : ""}
      <div class="panel" id="${id}-pic" style="left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px">${c.media(s, lead(s) * c.beat)}</div>
      ${hasLines ? `<div id="${id}-side" class="scroll" style="left:${side.x}px;top:${side.y}px;width:${side.w}px;height:${side.h}px">${scrollHTML(id, list, side)}</div>` : ""}`;
  },
  motion(s, c, m) {
    const id = s.id, k = keys(s), { beat, u, dur, style } = c, at = lead(s) * beat, { list, times } = lines(s, c);
    k.forEach((_, i) => {
      const press = (1 + i * (k.length > 2 ? 0.5 : 1)) * beat, key = `${id}-key${i}`;
      if (!c.first) m.move(key, { opacity: [0, 1], scale: [0.7, 1] }, i * u(0.07), u(0.35), style.pop);
      m.move(key, { translate: [[0, 0], [0, 16]], boxShadow: ["0 20px 0 #b9b7b1", "0 4px 0 #b9b7b1"] }, press - 0.04, 0.05, "outSoft");
      m.move(key, { translate: [[0, 16], [0, 0]], boxShadow: ["0 4px 0 #b9b7b1", "0 20px 0 #b9b7b1"] }, 3 * beat, u(0.12), "outSoft");
    });
    if (k.length) { const out = Math.min(u(0.3), beat * 0.8); m.move(`${id}-keys`, { scale: [1, 1.5], opacity: [1, 0], blur: [0, 24] }, at - out, out, style.exit); }
    if (!(c.first && !at)) m.move(`${id}-pic`, { scale: [1.5, 1], opacity: [0, 1], blur: [16, 0] }, at, u(0.6), style.enter);
    else m.move(`${id}-pic`, { scale: [1.08, 1] }, 0, u(0.6), style.enter);
    if (list.length) { if (at || !c.first) m.move(`${id}-side`, { opacity: [0, 1], translate: [[90, 0], [0, 0]] }, at + u(0.08), u(0.5), style.enter); scroll(m, c, id, list.length, times, c.tall ? 142 : 124); }
    if (s.glow && s.bg === "dark") m.move(`${id}-glow`, { opacity: [c.first ? 0.7 : 0.15, 1] }, at, u(0.8), "outSoft");
    if (!c.last) { const out = u(0.3); m.move(`${id}-all`, { scale: [1, 1.12], opacity: [1, 0], blur: [0, 18] }, dur - out, out, style.exit); }
  },
};

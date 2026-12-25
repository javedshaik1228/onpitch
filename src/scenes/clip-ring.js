import { words } from "../html.js";
import { wordsIn } from "./parts.js";

const shape = (c) => (c.tall ? { n: 12, rx: 430, ry: 700, w: 330, h: 230 } : { n: 14, rx: 800, ry: 350, w: 350, h: 210 });
const second = (c) => Math.max(2, Math.floor(c.beats / 2));

export default {
  type: "clip-ring", name: "Ring of clips", about: "Your pictures circle around a line of text.",
  bars: 3, music: "full", min: (s) => (s.line2 ? 2 : 1),
  defaults: { items: [], line1: "All of this.", line2: "In one place.", bg: "dark" },
  fields: [
    { key: "items", label: "Pictures or recordings", kind: "medias", max: 12, hint: "Recordings show as stills. Add at least four different ones for the best look." },
    { key: "line1", label: "First line", kind: "text", max: 32 },
    { key: "line2", label: "Second line", kind: "text", max: 32 },
    { key: "bg", label: "Background", kind: "select", options: { dark: "Dark", light: "Light", accent: "Main colour" } },
  ],
  sounds: (s, c) => [c.first ? { fx: "impact", at: 0, level: 0.34 } : { fx: "whoosh", at: c.u(0.22), level: 0.12 }, ...(s.line2 ? [{ fx: "tick", at: second(c) * c.beat, level: 0.13 }] : [])],
  warn: (s) => (s.items?.length ? [] : ["add pictures for the ring. Blank cards are shown until then."]),
  files: (s) => (s.items ?? []).map((x) => x.poster ?? x.file),
  html(s, c) {
    const id = s.id, q = shape(c), items = s.items ?? [], w = c.tall ? 900 : 1100, h = c.tall ? 620 : 380;
    return `${Array.from({ length: q.n }, (_, i) => { const it = items[i % items.length]; return `<div class="ringcard" id="${id}-k${i}" style="width:${q.w}px;height:${q.h}px;left:${(c.W - q.w) / 2}px;top:${(c.H - q.h) / 2}px;${it ? "" : `background:color-mix(in srgb, var(--accent) ${30 + ((i * 37) % 60)}%, var(--bg))`}">${it ? `<img src="${c.asset(it.poster ?? it.file)}" alt="">` : ""}</div>`; }).join("")}
      <div class="scrim" id="${id}-scrim"></div>
      <div class="big ringtext" id="${id}-text" data-fit style="left:${(c.W - w) / 2}px;top:${(c.H - h) / 2}px;width:${w}px;height:${h}px;--size:${c.tall ? 150 : 150}px">
        ${s.line1 ? `<div id="${id}-l1">${words(`${id}-1`, s.line1).html}</div>` : ""}${s.line2 ? `<div id="${id}-l2">${words(`${id}-2`, s.line2).html}</div>` : ""}</div>`;
  },
  motion(s, c, m) {
    const id = s.id, q = shape(c), { u, beat, dur, style } = c, open = Math.min(u(0.95), dur * 0.6), out = c.last ? 0 : u(0.34);
    for (let i = 0; i < q.n; i++) {
      const spots = [], pts = { translate: [], scale: [], opacity: [], zIndex: [] };
      for (let t = 0; t < open; t += 0.05) spots.push(t);
      for (let t = open; t < dur - out - 0.02; t += 0.12) spots.push(t);
      if (out) for (let k = 0; k < 6; k++) spots.push(dur - out + (out * k) / 6); spots.push(dur);
      for (const t of spots) {
        const e = c.first ? 0.6 + 0.4 * (1 - (1 - Math.min(1, t / open)) ** 4) : 1 - (1 - Math.min(1, t / open)) ** 4, gone = out ? Math.max(0, (t - dur + out) / out) ** 3 : 0;
        const a = (i / q.n) * Math.PI * 2 + 0.3 * t + (1 - e) * 1.6, r = e * (1 + gone * 1.1), near = (Math.sin(a) + 1) / 2;
        pts.translate.push([t, [Math.cos(a) * q.rx * r, Math.sin(a) * q.ry * r]]); pts.scale.push([t, (0.5 + 0.5 * near) * (0.4 + 0.6 * e) * (1 + gone * 0.6)]); pts.opacity.push([t, (0.42 + 0.58 * near) * (c.first ? 1 : Math.min(1, t / (open * 0.4))) * (1 - gone)]); pts.zIndex.push([t, Math.round(near * 20)]);
      }
      for (const [k, v] of Object.entries(pts)) m.path(`${id}-k${i}`, k, v);
    }
    const start = c.first ? 0 : beat, next = second(c) * beat;
    if (s.line1) { wordsIn(m, c, words(`${id}-1`, s.line1).ids, start, { solid: c.first }); if (s.line2) m.move(`${id}-l1`, { opacity: [1, 0.42] }, next, u(0.3), "outSoft"); }
    if (s.line2) wordsIn(m, c, words(`${id}-2`, s.line2).ids, next);
    if (!c.last) m.move(`${id}-text`, { scale: [1, 1.12], opacity: [1, 0], blur: [0, 22] }, dur - out, out, style.exit);
  },
};

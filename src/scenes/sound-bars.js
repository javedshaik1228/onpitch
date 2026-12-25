import { words } from "../html.js";
import { wordsIn } from "./parts.js";

const size = (c) => (c.tall ? { n: 15, w: 40, gap: 26, h: 900 } : { n: 29, w: 34, gap: 26, h: 620 });
const turn = (c) => Math.max(2, Math.floor(c.beats / 8) * 4 || 2);
/** How high bar i jumps on beat b: taller in the middle, different every beat. */
const height = (i, b, n) => (0.3 + 0.7 * Math.sin((Math.PI * (i + 0.5)) / n)) * (0.35 + 0.65 * Math.abs(Math.sin(i * 1.31 + b * 2.17 + 0.4)));

export default {
  type: "sound-bars", name: "Sound bars", about: "Bars jump on every beat, then become a play button.",
  bars: 2, music: "full", min: () => 1,
  defaults: { text: "Turn it up.", bg: "dark" },
  fields: [
    { key: "text", label: "Text under the play button", kind: "text", max: 40 },
    { key: "bg", label: "Background", kind: "select", options: { dark: "Dark", light: "Light", accent: "Main colour" } },
  ],
  sounds: (s, c) => [
    ...(c.first ? [{ fx: "impact", at: 0, level: 0.34 }] : []),
    { fx: "pop", at: turn(c) * c.beat, level: 0.2 },
    ...(c.last ? [] : [{ fx: "whoosh", at: c.dur - c.u(0.14), level: 0.13 }]),
  ],
  html(s, c) {
    const id = s.id, q = size(c), left = (c.W - q.n * q.w - (q.n - 1) * q.gap) / 2, disc = c.tall ? 380 : 330, y = c.H / 2 - (s.text ? 100 : 0);
    return `${Array.from({ length: q.n }, (_, i) => `<div class="soundbar" id="${id}-b${i}" style="left:${left + i * (q.w + q.gap)}px;top:${(c.H - q.h) / 2}px;width:${q.w}px;height:${q.h}px"></div>`).join("")}
      <div class="disc" id="${id}-disc" style="width:${disc}px;height:${disc}px;left:${(c.W - disc) / 2}px;top:${y - disc / 2}px"><svg id="${id}-tri" viewBox="0 0 100 100"><path d="M39 28v44l36-22z"/></svg></div>
      ${s.text ? `<div class="big" id="${id}-text" data-fit style="position:absolute;left:80px;width:${c.W - 160}px;top:${y + disc / 2 + 60}px;height:${c.tall ? 330 : 170}px;text-align:center;--size:${c.tall ? 150 : 140}px">${words(id, s.text).html}</div>` : ""}`;
  },
  motion(s, c, m) {
    const id = s.id, { u, beat, dur, style } = c, q = size(c), at = turn(c) * beat, fold = Math.min(u(0.26), beat * 0.7), mid = (c.W - q.w) / 2, left = (c.W - q.n * q.w - (q.n - 1) * q.gap) / 2;
    for (let i = 0; i < q.n; i++) {
      const bar = `${id}-b${i}`, low = (b) => height(i, b, q.n) * 0.36; let last = c.first ? height(i, 0, q.n) : 0.02;
      for (let b = 0; b * beat < at - 1e-6; b++) {
        const up = height(i, b, q.n), rise = Math.min(0.07, beat * 0.2), t = b * beat;
        m.move(bar, { scale: [[1, last], [1, up]] }, t, rise, "outSoft"); m.move(bar, { scale: [[1, up], [1, low(b)]] }, t + rise, beat - rise, "outSoft"); last = low(b);
      }
      m.move(bar, { translate: [[0, 0], [mid - left - i * (q.w + q.gap), s.text ? -100 : 0]] }, at - fold, fold, style.exit);
      m.set(bar, "opacity", 1, 0, at);
    }
    m.move(`${id}-disc`, { scale: [0, 1] }, at, u(0.5), style.pop);
    if (s.text) { wordsIn(m, c, words(id, s.text).ids, at + Math.min(beat, u(0.3))); }
    if (c.last) return;
    const out = u(0.34); // the button grows until it is the whole picture
    m.move(`${id}-disc`, { scale: [1, c.tall ? 7 : 8] }, dur - out, out, style.exit);
    m.move(`${id}-tri`, { opacity: [1, 0] }, dur - out, out * 0.6, "linear");
    if (s.text) m.move(`${id}-text`, { opacity: [1, 0], translate: [[0, 0], [0, 60]] }, dur - out, out * 0.6, "inSoft");
  },
};

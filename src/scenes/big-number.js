import { esc, words } from "../html.js";
import { wordsIn } from "./parts.js";

const land = (c) => (c.beats > 4 ? 4 : 2);
const num = (v, d) => { const n = Number(String(v ?? "").replace(/,/g, "")); return Number.isFinite(n) ? n : d; };
/** The numbers shown on the way up, two per beat, slowing down as they arrive. */
export function counts(s, c) {
  const a = num(s.from, 0), b = num(s.to, 100), places = Math.min(3, (String(s.to).split(".")[1] ?? "").length), n = land(c) * 2;
  return Array.from({ length: n + 1 }, (_, i) => `${s.before ?? ""}${(a + (b - a) * (1 - (1 - i / n) ** 2)).toLocaleString("en-US", { minimumFractionDigits: places, maximumFractionDigits: places })}${s.after ?? ""}`);
}

export default {
  type: "big-number", name: "Big number", about: "A number counts up in time and lands on the beat.",
  bars: 2, music: "full", min: () => 1,
  defaults: { label: "Set up in", from: "0", to: "30", before: "", after: " sec", bg: "light" },
  fields: [
    { key: "label", label: "Line above", kind: "text", max: 40 },
    { key: "from", label: "Count from", kind: "text", max: 12 },
    { key: "to", label: "Count to", kind: "text", max: 12 },
    { key: "before", label: "Before the number", kind: "text", max: 4, hint: "For example $ or +" },
    { key: "after", label: "After the number", kind: "text", max: 8, hint: "For example % or  sec" },
    { key: "bg", label: "Background", kind: "select", options: { light: "Light", dark: "Dark", accent: "Main colour" } },
  ],
  warn: (s) => (Number.isNaN(num(s.to, NaN)) || Number.isNaN(num(s.from, NaN)) ? ["the number is not a number, so a stand-in is shown."] : []),
  sounds: (s, c) => { const n = land(c) * 2; return [...Array.from({ length: n }, (_, i) => ({ fx: i || !c.first ? "tick" : "impact", at: (i * c.beat) / 2, level: i || !c.first ? 0.08 + (0.08 * i) / n : 0.34 })), { fx: "impact", at: land(c) * c.beat, level: 0.3 }]; },
  html(s, c) {
    const id = s.id, all = counts(s, c), h = c.tall ? 420 : 400, top = (c.H - h) / 2 + (s.label ? 50 : 0);
    return `${s.label ? `<div class="big" data-fit style="position:absolute;left:80px;width:${c.W - 160}px;top:${top - (c.tall ? 330 : 170)}px;height:${c.tall ? 300 : 130}px;text-align:center;display:flex;flex-direction:column;justify-content:flex-end;--size:${c.tall ? 130 : 110}px"><div>${words(id, s.label).html}</div></div>` : ""}
      <div class="big number" id="${id}-num" data-fit="width" style="left:70px;width:${c.W - 140}px;top:${top}px;height:${h}px;--size:${c.tall ? 360 : 400}px">${all.map((t, i) => `<div id="${id}-n${i}"><span class="w">${esc(t).replace(/ /g, "&nbsp;")}</span></div>`).join("")}</div>
      <div class="meter" style="left:${c.W * 0.2}px;width:${c.W * 0.6}px;top:${top + h + (c.tall ? 60 : 70)}px"><i id="${id}-meter"></i></div>`;
  },
  motion(s, c, m) {
    const id = s.id, { beat, u, dur, style } = c, n = land(c) * 2, half = beat / 2;
    if (s.label) wordsIn(m, c, words(id, s.label).ids, 0, { solid: c.first });
    for (let i = 0; i <= n; i++) { if (i) m.set(`${id}-n${i}`, "opacity", 0, 1, i * half); if (i < n) m.set(`${id}-n${i}`, "opacity", 1, 0, (i + 1) * half); }
    for (let i = 0; i < n; i++) m.move(`${id}-num`, { scale: [0.8 + (0.12 * i) / n + 0.05, 0.8 + (0.12 * i) / n] }, i * half, half, "outSoft");
    m.move(`${id}-num`, { scale: [1.16, 1] }, n * half, u(0.5), style.enter);
    m.path(`${id}-meter`, "scale", Array.from({ length: n + 1 }, (_, i) => [i * half, [1 - (1 - i / n) ** 2, 1]]));
    if (!c.last) { const out = u(0.28); m.move(`${id}-all`, { translate: [[0, 0], [0, -120]], opacity: [1, 0], blur: [0, 18] }, dur - out, out, style.exit); }
  },
};

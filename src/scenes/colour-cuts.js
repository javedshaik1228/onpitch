import { esc } from "../html.js";
import { inkOn, turnHue } from "../colour.js";

const list = (s) => String(s.words ?? "").split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 16);
const pace = (s) => (Number(s.pace) === 2 ? 2 : 1);
const VOICES = [["Anton", 400, "normal", 1.02], ["Figtree", 900, "normal", 1], ["Playfair", 500, "italic", 1.1], ["Fredoka", 600, "normal", 1]];
const colours = (b) => [b.accent, b.dark, turnHue(b.accent, 150), b.light, turnHue(b.accent, -60), turnHue(b.accent, 60)];

export default {
  type: "colour-cuts", name: "Colour cuts", about: "One giant word per beat, each on a new colour.",
  bars: 1, music: "full", min: (s) => Math.max(1, Math.ceil((list(s).length * pace(s)) / 4)),
  defaults: { words: "Louder.\nFaster.\nBolder.\nYours.", pace: "1", mixed: true },
  fields: [
    { key: "words", label: "Words, one per line", kind: "lines", max: 16, hint: "The last one stays until the scene ends." },
    { key: "pace", label: "Change every", kind: "select", options: { 1: "Beat", 2: "Two beats" } },
    { key: "mixed", label: "A different font for each word", kind: "toggle" },
  ],
  fonts: (s) => (s.mixed ? ["anton", "figtree", "playfair", "fredoka"] : []),
  sounds: (s, c) => (list(s).length ? list(s) : [""]).map((_, i) => ({ fx: i || !c.first ? "tick" : "impact", at: i * pace(s) * c.beat, level: i || !c.first ? 0.15 : 0.34 })),
  warn: (s, dur, t) => [...(list(s).length ? [] : ["add a word."]), ...(list(s).some((w) => w.length > 14) ? ["a word is long, so it will be small. Short words hit harder."] : []), ...(t.beat * pace(s) < 0.36 ? ["the words change very quickly at this tempo. Try every two beats."] : [])],
  html: (s, c) => list(s).map((w, i) => {
    const bg = colours(c.brand)[i % 6], [font, weight, slant, k] = VOICES[i % 4];
    return `<div class="fill cut" id="${s.id}-x${i}" style="background:${bg};color:${inkOn(bg, c.brand.dark)}"><div class="big" id="${s.id}-t${i}" data-fit="grow" style="position:absolute;left:${c.tall ? 60 : 110}px;top:${c.tall ? 360 : 90}px;width:${c.W - (c.tall ? 120 : 220)}px;height:${c.H - (c.tall ? 720 : 180)}px;display:grid;place-content:center;text-align:center;--size:${c.tall ? 640 : 760}px;${s.mixed ? `font-family:'${font}';font-weight:${weight};font-style:${slant};line-height:${k};letter-spacing:${font === "Figtree" ? "-.05em" : "0"}` : ""}"><span class="w">${esc(w)}</span></div></div>`;
  }).join(""),
  motion(s, c, m) {
    const n = list(s).length, step = pace(s) * c.beat;
    for (let i = 0; i < n; i++) {
      if (i) m.set(`${s.id}-x${i}`, "opacity", 0, 1, i * step);
      m.move(`${s.id}-t${i}`, { scale: [i % 2 ? 1.16 : 0.86, 1] }, i * step, Math.min(c.u(0.32), step), c.style.enter);
    }
  },
};

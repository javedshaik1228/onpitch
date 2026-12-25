import { esc, words } from "../html.js";

export default {
  type: "big-word", name: "Big word", about: "One line grows a step on every beat, before something important.",
  bars: 1, music: "build", min: () => 1,
  defaults: { text: "Now watch.", note: "", bg: "dark", glow: true },
  fields: [
    { key: "text", label: "Big line", kind: "text", max: 24 },
    { key: "note", label: "Small line below", kind: "text", max: 60 },
    { key: "bg", label: "Background", kind: "select", options: { dark: "Dark", light: "Light", accent: "Main colour" } },
    { key: "glow", label: "Colour glow", kind: "toggle", when: (s) => s.bg === "dark" },
  ],
  sounds: (s, c) => [0, 1, 2, 3].map((b) => ({ fx: b ? "tick" : "impact", at: b * c.beat, level: b ? 0.12 + b * 0.02 : c.first ? 0.34 : 0.26 })),
  html(s, c) {
    const id = s.id, base = c.tall ? 1330 : 850;
    return `${s.glow && s.bg === "dark" ? `<div class="glow" id="${id}-glow"></div>` : ""}
      <div class="base" id="${id}-line" style="top:${base}px"></div>
      <div class="big" id="${id}-word" data-fit style="position:absolute;left:70px;width:${c.W - 140}px;top:${base - (c.tall ? 560 : 330)}px;height:${c.tall ? 540 : 310}px;text-align:center;display:flex;flex-direction:column;justify-content:flex-end;transform-origin:50% 100%;--size:${c.tall ? 250 : 290}px"><div>${words(id, s.text).html}</div></div>
      ${s.note ? `<div class="small note" id="${id}-note" style="top:${base + 46}px">${esc(s.note)}</div>` : ""}`;
  },
  motion(s, c, m) {
    const id = s.id, { beat, u, dur, style } = c, step = Math.min(u(0.4), beat);
    m.move(`${id}-line`, { scale: [[c.first ? 0.5 : 0, 1], [1, 1]] }, 0, u(0.4), style.enter);
    [[c.first ? 0.4 : 0, 0.62], [0.62, 0.92], [0.92, 1.3], [1.3, 1.75]].forEach(([a, b], i) => m.move(`${id}-word`, { scale: [[1, a], [1, b]] }, i * beat, step, i ? style.pop : style.enter));
    if (s.glow && s.bg === "dark") m.move(`${id}-glow`, { opacity: [c.first ? 0.6 : 0.2, 1] }, 0, Math.min(dur, c.bar), "inSoft");
    if (s.note) m.move(`${id}-note`, { opacity: [0, 1], translate: [[0, 24], [0, 0]] }, u(0.1), u(0.35), style.enter);
    if (!c.last) { const out = Math.min(u(0.16), beat * 0.4); m.move(`${id}-all`, { scale: [1, 1.14], opacity: [1, 0] }, dur - out, out, style.exit); }
  },
};

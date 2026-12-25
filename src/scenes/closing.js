import { esc, words } from "../html.js";
import { nameHTML, nameIn, wordsIn } from "./parts.js";

const claims = (s) => String(s.claims ?? "").split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 4);
/** Claims take at least 0.6 s each, on whole beats; the end card follows on a beat. */
const plan = (s, c) => {
  const list = claims(s), each = Math.max(1, Math.ceil(0.6 / c.beat)), card = list.length ? list.length * each + (each > 1 ? 1 : 2) : 0;
  return { list, each, card };
};

export default {
  type: "closing", name: "Closing", about: "Short claims, then your name and what to do next.",
  bars: 4, music: "soft", min: (s, beat) => Math.max(2, Math.ceil((plan(s, { beat }).card + 6) / 4)),
  defaults: { claims: "No fuss.\nNo sign-up.", title: "", line1: "You make it.", line2: "Now show it.", button: "yourproduct.com", bg: "dark", glow: true },
  fields: [
    { key: "claims", label: "Short claims, one per line", kind: "lines", max: 4, peek: 0.25 },
    { key: "title", label: "Name", kind: "text", max: 24, hint: "Leave empty to use the brand name." },
    { key: "line1", label: "Closing line, first half", kind: "text", max: 40 },
    { key: "line2", label: "Closing line, second half", kind: "text", max: 40 },
    { key: "button", label: "Button or link", kind: "text", max: 48 },
    { key: "bg", label: "Background", kind: "select", options: { dark: "Dark", light: "Light", accent: "Main colour" } },
    { key: "glow", label: "Colour glow", kind: "toggle", when: (s) => s.bg === "dark" },
  ],
  sounds(s, c) {
    const p = plan(s, c);
    return [
      ...(c.first ? [{ fx: "impact", at: 0, level: 0.34 }] : []),
      ...p.list.slice(c.first ? 1 : 0).map((_, i) => ({ fx: "tick", at: (i + (c.first ? 1 : 0)) * p.each * c.beat, level: 0.14 })),
      ...(p.card || !c.first ? [{ fx: "impact", at: p.card * c.beat, level: 0.3 }] : []),
      ...(s.button ? [{ fx: "pop", at: (p.card + 3) * c.beat, level: 0.15 }] : []),
    ];
  },
  html(s, c) {
    const id = s.id, p = plan(s, c), n = nameHTML(id, s.title || c.brand.name);
    return `${s.glow && s.bg === "dark" ? `<div class="glow" id="${id}-glow"></div>` : ""}
      ${p.list.length ? `<div class="big claims" id="${id}-claims" data-fit style="--size:${c.tall ? 170 : 180}px">${p.list.map((t, i) => `<div id="${id}-row${i}">${words(`${id}-${i}`, t).html}</div>`).join("")}</div>` : ""}
      <div class="stage end" id="${id}-card">
        <div class="row" data-group="${c.tall ? 940 : 1500}"><div class="vline short" id="${id}-line"></div>${n.html}</div>
        <div class="tag">${s.line1 ? `<span id="${id}-l1">${esc(s.line1)}</span>` : ""} ${s.line2 ? `<span id="${id}-l2">${esc(s.line2)}</span>` : ""}</div>
        ${s.button ? `<div class="btn" id="${id}-btn" style="font-size:${Math.min(c.tall ? 44 : 38, (c.W - 230) / (s.button.length * 0.58)).toFixed(1)}px">${esc(s.button)}</div>` : ""}
      </div>`;
  },
  motion(s, c, m) {
    const id = s.id, p = plan(s, c), { u, beat, dur, style } = c, at = p.card * beat;
    p.list.forEach((text, i) => {
      const t = i * p.each * beat;
      wordsIn(m, c, words(`${id}-${i}`, text).ids, t, { solid: c.first && !i, gap: 0.07 });
      if (i < p.list.length - 1) m.move(`${id}-row${i}`, { opacity: [1, 0.38] }, t + p.each * beat, u(0.3), "outSoft");
    });
    if (p.list.length) {
      const out = Math.min(u(0.32), beat * 0.9);
      m.move(`${id}-claims`, { scale: [1, 1.12], opacity: [1, 0], blur: [0, 26] }, at - out, out, style.exit);
      m.set(`${id}-card`, "opacity", 0, 1, at);
    }
    nameIn(m, c, `${id}-line`, nameHTML(id, s.title || c.brand.name).ids, at, { solid: c.first && !at });
    if (s.glow && s.bg === "dark") m.move(`${id}-glow`, { opacity: [c.first ? 0.6 : 0, 1], scale: [0.8, 1.1] }, at, u(1.2), "outSoft");
    if (s.line1) m.move(`${id}-l1`, { opacity: [0, 1], translate: [[0, 24], [0, 0]] }, at + beat, u(0.4), style.enter);
    if (s.line2) m.move(`${id}-l2`, { opacity: [0, 1], translate: [[0, 24], [0, 0]] }, at + beat * 2, u(0.4), style.enter);
    if (s.button) m.move(`${id}-btn`, { opacity: [0, 1], translate: [[0, 50], [0, 0]], scale: [0.85, 1] }, at + beat * 3 - u(0.06), u(0.5), style.pop);
    if (!c.last) { const out = u(0.24); m.move(`${id}-all`, { opacity: [1, 0], scale: [1, 1.1], blur: [0, 20] }, dur - out, out, style.exit); }
  },
};

import { esc } from "../html.js";
import { nameHTML, nameIn, logoHTML } from "./parts.js";

export default {
  type: "logo-reveal", name: "Logo reveal", about: "Your name slides out from behind a line.",
  bars: 2, music: "soft", min: () => 2,
  defaults: { intro: "Introducing", title: "", tagline: "One line that says what it does.", bg: "light", logo: true },
  fields: [
    { key: "intro", label: "Small line above", kind: "text", max: 40 },
    { key: "title", label: "Name", kind: "text", max: 24, hint: "Leave empty to use the brand name." },
    { key: "tagline", label: "Line below", kind: "text", max: 60 },
    { key: "bg", label: "Background", kind: "select", options: { light: "Light", dark: "Dark", accent: "Main colour" } },
    { key: "logo", label: "Show the logo", kind: "toggle" },
  ],
  sounds: (s, c) => [
    ...(c.first ? [{ fx: "impact", at: 0, level: 0.34 }] : []),
    { fx: "whoosh", at: c.u(0.42), level: 0.12 },
    ...(c.last ? [] : [{ fx: "whoosh", at: c.dur - c.u(0.12), level: 0.11 }]),
  ],
  html(s, c) {
    const id = s.id, n = nameHTML(id, s.title || c.brand.name);
    const logo = s.logo && c.logo ? `<div id="${id}-logo">${logoHTML(c, c.tall ? 330 : 300)}</div>` : "";
    const name = `<div class="vline" id="${id}-line"></div>
      <div class="col" id="${id}-col">
        ${s.intro ? `<div class="small soft" id="${id}-intro">${esc(s.intro)}</div>` : ""}
        ${n.html}
        ${s.tagline ? `<div class="small" id="${id}-tag">${esc(s.tagline)}</div>` : ""}
      </div>`;
    return c.tall ? `<div class="stage upright">${logo}<div class="row" data-group="940">${name}</div></div>` : `<div class="stage row" data-group="1640">${logo}${name}</div>`;
  },
  motion(s, c, m) {
    const id = s.id, { u, dur, beat, style } = c, ids = nameHTML(id, s.title || c.brand.name).ids;
    nameIn(m, c, `${id}-line`, ids, 0, { solid: c.first });
    const up = { translate: [[0, 34], [0, 0]], opacity: [0, 1], blur: [10, 0] };
    if (s.logo && c.logo) m.move(`${id}-logo`, { scale: [0.6, 1], opacity: [c.first ? 1 : 0, 1] }, 0, u(0.55), style.pop);
    if (s.intro) m.move(`${id}-intro`, up, beat, u(0.45), style.enter);
    if (s.tagline) m.move(`${id}-tag`, up, beat * 2, u(0.45), style.enter);
    if (c.last) return;
    const out = u(0.34);
    m.move(`${id}-col`, { translate: [[0, 0], [150, 0]], opacity: [1, 0], blur: [0, 14] }, dur - out, out, style.exit);
    if (s.logo && c.logo) m.move(`${id}-logo`, { opacity: [1, 0] }, dur - out, out, style.exit);
    m.move(`${id}-line`, { translate: [[0, 0], [1900, 0]] }, dur - out, out, style.exit);
  },
};

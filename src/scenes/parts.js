/* Moves shared by scenes. */
import { chars, esc } from "../html.js";

/** Words rise one by one, thin and soft first, then settle bold and sharp. */
export function wordsIn(m, c, ids, at, { solid = false, gap = c.style.gap } = {}) {
  const { u, style, heavy, light } = c;
  m.move(ids, { translate: [[0, solid ? style.rise / 2 : style.rise], [0, 0]], opacity: [solid ? 1 : 0, 1], blur: [solid ? 0 : style.blur, 0] }, at, u(0.45), style.enter, u(gap));
  if (style.tilt) ids.forEach((id, i) => m.move(id, { rotate: [i % 2 ? style.tilt : -style.tilt, 0] }, at + i * u(gap), u(0.55), style.pop));
  m.move(ids, { fontWeight: [light, heavy] }, at + u(0.07), u(0.5), style.settle, u(gap));
}

/** The name slides out from behind a line. */
export const nameHTML = (id, name) => {
  const n = chars(`${id}-n`, name);
  return { ids: n.ids, html: `<div class="nameclip"><div class="big name" id="${id}-name">${n.html}</div></div>` };
};
export function nameIn(m, c, line, ids, at, { solid = false } = {}) {
  const { u, style, heavy } = c, each = Math.min(0.035, 0.32 / ids.length);
  m.move(line, { scale: [[1, solid ? 0.4 : 0], [1, 1]] }, at, u(0.45), solid ? "out" : "inOut");
  const from = at + u(solid ? 0.1 : 0.24);
  if (style.title === "slide") m.move([...ids].reverse(), { translate: [[-1500, 0], [0, 0]] }, from, u(0.85), style.enter, u(each));
  else if (style.title === "soft") m.move(ids, { translate: [[-46, 0], [0, 0]], opacity: [0, 1], blur: [16, 0] }, from, u(0.6), style.enter, u(each));
  else { m.move(ids, { translate: [[0, 330], [0, 0]] }, from, u(0.5), "hop", u(each)); ids.forEach((id, i) => m.move(id, { rotate: [i % 2 ? 16 : -16, 0] }, from + i * u(each), u(0.6), style.pop)); }
  m.move(ids, { fontWeight: [Math.min(400, heavy), heavy] }, at + u(0.65), u(0.5), style.settle, u(each));
}

export const logoHTML = (c, size) => (c.logo ? `<img class="logo" src="${c.logo}" alt="" style="height:${size}px;max-width:${size * 1.8}px">` : "");

/* Lines that glide up one at a time, the current one bright. */
export const rows = (text, max) => String(text ?? "").split("\n").map((x) => x.trim()).filter(Boolean).slice(0, max);
export const scrollHTML = (id, list, { w, h, size, pitch }) =>
  `<div class="big" data-fit="width" style="position:absolute;left:0;top:${h / 2 - pitch / 2}px;width:${w}px;height:${pitch}px;--size:${size}px">${list.map((t, i) => `<div class="row1" id="${id}-r${i}" style="height:${pitch}px;line-height:${pitch}px"><span class="w">${esc(t)}</span></div>`).join("")}</div>`;
const TAG = /^\[(\d+):(\d+(?:\.\d+)?)\]\s*/;
export const timed = (text) => String(text ?? "").split("\n").some((x) => TAG.test(x.trim()));
/** Which lines show and when each becomes the current one, in seconds from the scene's start.
    Plain lines are spread over the beats. Lines like [1:20.4] words follow the song's own clock. */
export function lineup(text, max, c, lead = 0) {
  if (!timed(text)) { const list = rows(text, max), room = c.beats - lead; return { list, times: list.map((_, i) => (lead + Math.max(i, Math.round((i * room) / list.length))) * c.beat) }; }
  const from = lead * c.beat, all = rows(text, 400).filter((x) => TAG.test(x)).map((x) => { const [tag, min, sec] = TAG.exec(x); return { t: Number(min) * 60 + Number(sec) - c.songStart - c.start, text: x.slice(tag.length) }; }).filter((x) => x.text).sort((a, b) => a.t - b.t);
  const first = Math.max(0, all.findLastIndex((x) => x.t <= from + 0.05)), show = all.slice(first).filter((x, i) => !i || x.t < c.dur - 0.1).slice(0, 24);
  return { list: show.map((x) => x.text), times: show.map((x, i) => (i ? x.t : from)) };
}
/** times: when each line becomes the current one. The first is current from the start. */
export function scroll(m, c, id, count, times, pitch) {
  const look = (i, k) => ({ opacity: i === k ? 1 : Math.abs(i - k) > 2 ? 0 : 0.42, scale: i === k ? 1 : 0.94 });
  for (let i = 0; i < count; i++) {
    const row = `${id}-r${i}`, y = (k) => [0, (i - k) * pitch];
    if (count === 1) return;
    times.slice(1).forEach((t, n) => {
      const k = n + 1, wait = Math.min(Math.max(i - k + 1, 0), 4) * 0.025, room = Math.max(0.08, (times[k + 1] ?? Infinity) - t - 0.1), a = look(i, k - 1), b = look(i, k);
      m.move(row, { translate: [y(k - 1), y(k)] }, t + wait, Math.min(c.u(0.5), room), c.style.enter);
      m.move(row, { opacity: [a.opacity, b.opacity], scale: [a.scale, b.scale] }, t, Math.min(c.u(0.3), room), "outSoft");
    });
  }
}

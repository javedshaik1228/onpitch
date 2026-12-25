/* Moves shared by scenes. */
import { chars } from "../html.js";

/** Words rise one by one, thin and soft first, then settle bold and sharp. */
export function wordsIn(m, c, ids, at, { solid = false, gap = c.style.gap } = {}) {
  const { u, style, heavy, light } = c;
  m.move(ids, { translate: [[0, solid ? style.rise / 2 : style.rise], [0, 0]], opacity: [solid ? 1 : 0, 1], blur: [solid ? 0 : style.blur, 0] }, at, u(0.45), style.enter, u(gap));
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
  m.move([...ids].reverse(), { translate: [[-1500, 0], [0, 0]] }, at + u(solid ? 0.1 : 0.24), u(0.85), style.enter, u(each));
  m.move(ids, { fontWeight: [Math.min(400, heavy), heavy] }, at + u(0.65), u(0.5), style.settle, u(each));
}

export const logoHTML = (c, size) => (c.logo ? `<img class="logo" src="${c.logo}" alt="" style="height:${size}px;max-width:${size * 1.8}px">` : "");

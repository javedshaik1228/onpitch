export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
/** Splits text into elements that can move one by one, and gives back their ids. */
export function words(id, text) {
  const list = String(text ?? "").trim().split(/\s+/).filter(Boolean);
  return { ids: list.map((_, i) => `${id}-w${i}`), html: list.map((w, i) => `<span class="w" id="${id}-w${i}">${esc(w)}</span>`).join(" ") };
}
export function chars(id, text) {
  const list = [...seg.segment(String(text ?? "").trim())].map((x) => x.segment);
  return { ids: list.map((_, i) => `${id}-c${i}`), html: list.map((c, i) => `<span class="ch" id="${id}-c${i}">${c === " " ? "&nbsp;" : esc(c)}</span>`).join("") };
}
export const count = (text) => String(text ?? "").trim().split(/\s+/).filter(Boolean).length;

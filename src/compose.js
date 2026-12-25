/* Turns an ad file into one web page. The editor previews this page and the
   renderer records it, so what you see is what you get. */
import { SCENES } from "./scenes/index.js";
import { STYLES, timeline, compile } from "./motion.js";
import { SHAPES, FONTS, timing, clock, inkOn } from "./model.js";
import { esc } from "./html.js";

const round = (n) => Math.round(n * 10000) / 10000;

function context(ad, t, row, asset) {
  const { W, H } = SHAPES[ad.shape], heavy = FONTS[ad.brand.font]?.heavy ?? 800;
  return { ...clock(t, row), W, H, index: row.index, start: round(row.start), brand: ad.brand, logo: ad.brand.logo && asset(ad.brand.logo), asset, style: STYLES[ad.style], heavy, light: heavy === 800 ? 300 : heavy };
}

/** Every sound effect in the ad, in seconds from its start. */
export function soundList(ad) {
  const t = timing(ad);
  return t.scenes.flatMap((row) => SCENES[row.scene.type].sounds(row.scene, context(ad, t, row, String)).map((s) => ({ ...s, at: row.start + s.at, scene: row.scene.id })));
}

export function build(ad, { asset, fontUrl, audio = null, at = 0 }) {
  const t = timing(ad), m = timeline(), { W, H } = SHAPES[ad.shape], b = ad.brand, total = round(t.total);
  const font = FONTS[b.font] ?? { family: "Brand", weight: "100 900" };
  const paint = { light: [b.light, inkOn(b.light, b.dark)], dark: [b.dark, inkOn(b.dark)], accent: [b.accent, inkOn(b.accent, b.dark)] };
  const body = t.scenes.map((row) => {
    const s = row.scene, d = SCENES[s.type], c = context(ad, t, row, asset), [bg, ink] = paint[s.bg] ?? paint.light;
    const local = timeline();
    d.motion(s, c, local);
    local.list.forEach((x) => m.list.push({ ...x, start: x.start + row.start, end: x.end + row.start }));
    if (row.index) m.set(s.id, "opacity", 0, 1, row.start);
    if (row.index < t.scenes.length - 1) m.set(s.id, "opacity", 1, 0, row.start + row.dur);
    return `<div class="scene" id="${s.id}" style="--bg:${bg};--ink:${ink};--inv:${inkOn(ink)}"><div class="fill" id="${s.id}-all">${d.html(s, c)}</div></div>`;
  }).join("\n");
  const src = b.font === "custom" ? asset(b.fontFile) : fontUrl(font.file);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=${W}, height=${H}"><title>${esc(ad.name)}</title>
<style>
@font-face { font-family: "${font.family}"; src: url("${src}"); font-weight: ${font.weight}; font-style: ${font.italic ? "italic" : "normal"}; font-display: block; }
* { box-sizing: border-box; margin: 0; }
html, body { background: #000; overflow: hidden; }
#root { position: relative; width: ${W}px; height: ${H}px; overflow: hidden; --accent: ${b.accent}; font-family: "${font.family}", "Segoe UI", system-ui, sans-serif; font-style: ${font.italic ? "italic" : "normal"}; font-synthesis: none; }
.scene, .fill, .stage { position: absolute; inset: 0; }
.scene { background: var(--bg); color: var(--ink); overflow: hidden; }
.stage.row { display: flex; align-items: center; justify-content: center; }
.row { display: flex; align-items: center; justify-content: center; gap: 36px; }
.big { font-weight: ${FONTS[b.font]?.heavy ?? 800}; letter-spacing: ${b.font === "figtree" ? "-0.05em" : "-0.01em"}; line-height: 1; font-size: var(--size); }
.w, .ch { display: inline-block; }
.w { text-align: center; }
.col { display: flex; flex-direction: column; gap: 10px; }
.small { font-size: 56px; font-weight: 600; letter-spacing: -0.03em; line-height: 1.2; white-space: nowrap; }
.soft { opacity: 1; color: color-mix(in srgb, var(--ink) 68%, var(--bg)); font-weight: 500; }
.nameclip { overflow: hidden; }
.name { --size: 270px; white-space: nowrap; line-height: 1.22; padding-right: 0.06em; }
.end .name { --size: 240px; }
.vline { flex: none; width: 6px; height: 500px; background: var(--ink); }
.vline.short { height: 300px; }
.logo { display: block; object-fit: contain; }
.cap { position: absolute; }
.win { position: absolute; border-radius: 22px; overflow: hidden; background: #17171a; box-shadow: 0 46px 100px rgb(0 0 0 / .3); will-change: transform; }
.bar { position: absolute; inset: 0 0 auto; height: 58px; display: flex; align-items: center; gap: 11px; padding: 0 24px; background: #26262b; }
.bar i { width: 15px; height: 15px; border-radius: 50%; background: #55555e; }
.bar b { margin: 0 auto; min-width: 420px; height: 34px; padding: 0 20px; border-radius: 10px; background: #17171a; color: #c9c9d1; font: 500 19px/34px "Segoe UI", system-ui, sans-serif; letter-spacing: 0; text-align: center; transform: translateX(-34px); }
.screen { position: absolute; inset: 0; background: #17171a; }
.media { position: absolute; left: 0; top: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
.empty { display: grid; place-items: center; height: 100%; color: #a9a9b4; font-size: 40px; font-weight: 600; background: repeating-linear-gradient(135deg, #1c1c21 0 26px, #202026 26px 52px); }
.claims { position: absolute; left: 160px; top: 140px; width: ${W - 320}px; height: ${H - 280}px; text-align: center; display: grid; align-content: center; line-height: 1.08; }
.end { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 46px; }
.tag { font-size: 62px; font-weight: 600; letter-spacing: -0.03em; line-height: 1.2; text-align: center; max-width: 1600px; }
.tag span { display: inline-block; }
.btn { padding: 0 52px; height: 92px; border-radius: 46px; background: var(--ink); color: var(--inv); font-size: 38px; font-weight: 700; letter-spacing: -0.02em; line-height: 92px; white-space: nowrap; }
.glow { position: absolute; inset: -10%; background: radial-gradient(ellipse 46% 60% at 30% 36%, color-mix(in srgb, var(--accent) 46%, transparent), transparent 72%), radial-gradient(ellipse 40% 56% at 74% 66%, color-mix(in srgb, var(--accent) 30%, transparent), transparent 72%); }
</style></head>
<body>
<div id="root" data-composition-id="main" data-no-timeline data-start="0" data-width="${W}" data-height="${H}" data-duration="${total}">
${body}
${audio ? `<audio id="music" src="${audio}" data-start="0" data-duration="${total}" data-track-index="10" data-volume="1"></audio>` : ""}
</div>
<script>
const TOTAL = ${total}, TRACKS = ${JSON.stringify(compile(m.list, t.total)).replace(/</g, "\\u003c")};
for (const { id, frames } of TRACKS) {
  const el = document.getElementById(id);
  if (!el) continue;
  const move = el.animate(frames, { duration: TOTAL * 1000, fill: "both" });
  move.pause(); move.currentTime = ${Math.round(at * 1000)};
}
${fit.toString()}
fit();
document.fonts.ready.then(fit);
</script>
</body></html>`;
}

/* Runs inside the page. Shrinks text that would not fit, and holds every word at
   its final width so lines do not jump while the letters gain weight. */
function fit() {
  const copyOf = (el) => {
    const c = el.cloneNode(true);
    for (const n of [c, ...c.querySelectorAll("*")]) { n.removeAttribute("id"); n.style.removeProperty("width"); if (n.tagName === "VIDEO") n.remove(); }
    c.setAttribute("style", el.getAttribute("style") || "");
    c.style.visibility = "hidden";
    el.parentNode.append(c);
    return c;
  };
  for (const el of document.querySelectorAll("[data-fit]")) {
    el.dataset.size ??= getComputedStyle(el).getPropertyValue("--size");
    el.style.setProperty("--size", el.dataset.size);
    const c = copyOf(el), max = parseFloat(el.dataset.size);
    let size = max;
    const over = () => c.scrollHeight > c.clientHeight + 1 || [...c.querySelectorAll(".w")].some((w) => w.offsetWidth > c.clientWidth);
    while (over() && size > max * 0.3) { size -= max * 0.02; c.style.setProperty("--size", size + "px"); }
    el.style.setProperty("--size", size + "px");
    const from = c.querySelectorAll(".w");
    el.querySelectorAll(".w").forEach((w, i) => { w.style.width = Math.ceil(from[i].getBoundingClientRect().width / (c.getBoundingClientRect().width / c.offsetWidth || 1)) + "px"; });
    c.remove();
  }
  for (const el of document.querySelectorAll("[data-group]")) {
    const name = el.querySelector(".name");
    name.style.removeProperty("width"); name.style.removeProperty("--size");
    const base = parseFloat(getComputedStyle(name).getPropertyValue("--size")), c = copyOf(el), n = c.querySelector(".name"), max = Number(el.dataset.group);
    Object.assign(c.style, { position: "absolute", inset: "auto", width: "max-content" });
    let size = base;
    while (c.offsetWidth > max && size > base * 0.25) { size -= base * 0.02; n.style.setProperty("--size", size + "px"); }
    name.style.setProperty("--size", size + "px");
    name.style.width = n.offsetWidth + 1 + "px";
    c.remove();
  }
}

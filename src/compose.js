/* Turns an ad file into one web page. The editor previews this page and the
   renderer records it, so what you see is what you get. */
import { SCENES } from "./scenes/index.js";
import { STYLES, timeline, compile } from "./motion.js";
import { SHAPES, FONTS, timing, clock, inkOn } from "./model.js";
import { esc } from "./html.js";

const round = (n) => Math.round(n * 10000) / 10000;

function context(ad, t, row, asset) {
  const { W, H } = SHAPES[ad.shape], heavy = FONTS[ad.brand.font]?.heavy ?? 800;
  const style = STYLES[ad.style], time = clock(t, row, style.pace);
  /** A scene's recording or picture. lead: seconds before it starts. */
  const media = (s, lead = 0) => (!s.media ? `<div class="empty">Your recording goes here</div>`
    : s.media.kind === "video" ? `<video id="${s.id}-video" class="media" src="${asset(s.media.file)}" data-start="${round(row.start + lead)}" data-duration="${round(row.dur - lead)}" data-from="${round(s.clipStart ?? 0)}" data-track-index="${20 + row.index}" muted playsinline></video>`
    : `<img class="media" src="${asset(s.media.file)}" alt="">`);
  return { ...time, W, H, tall: H > W, media, songStart: t.songStart, index: row.index, start: round(row.start), brand: ad.brand, logo: ad.brand.logo && asset(ad.brand.logo), asset, style, heavy, light: heavy === 800 ? 300 : heavy };
}

/** Every sound effect in the ad, in seconds from its start. */
export function soundList(ad) {
  const t = timing(ad), { fx, loud } = STYLES[ad.style];
  return t.scenes.flatMap((row) => SCENES[row.scene.type].sounds(row.scene, context(ad, t, row, String)).map((s) => ({ fx: fx[s.fx] ?? s.fx, level: s.level * loud, at: row.start + s.at, scene: row.scene.id })));
}

/** Fonts that scenes use besides the brand's own. */
export const extraFonts = (ad) => [...new Set(ad.scenes.flatMap((s) => SCENES[s.type].fonts?.(s) ?? []))].filter((k) => k !== ad.brand.font).map((k) => FONTS[k]);

export function build(ad, { asset, fontUrl, audio = null, at = 0 }) {
  const t = timing(ad), m = timeline(), { W, H } = SHAPES[ad.shape], b = ad.brand, total = round(t.total);
  const font = FONTS[b.font] ?? { family: "Brand", weight: "100 900" };
  const paint = { light: [b.light, inkOn(b.light, b.dark)], dark: [b.dark, inkOn(b.dark)], accent: [b.accent, inkOn(b.accent, b.dark)] };
  const body = t.scenes.map((row) => {
    const s = row.scene, d = SCENES[s.type], c = context(ad, t, row, asset), [bg, ink] = paint[s.bg] ?? paint.light;
    const local = timeline();
    d.motion(s, c, local);
    local.list.forEach((x) => m.list.push({ ...x, start: x.start + row.start, end: x.end + row.start }));
    // scenes meet on the bar line: a cut, a fade across it, or a slide that lands on it
    const { join, joinTime } = c.style, span = Math.min(c.u(joinTime), t.beat), late = join === "fade" ? span / 2 : 0;
    if (row.index && join === "fade") m.move(s.id, { opacity: [0, 1] }, row.start - late, span, "inOutSoft");
    else if (row.index) m.set(s.id, "opacity", 0, 1, row.start - span);
    if (row.index && join === "slide") m.move(s.id, { translate: [[0, H], [0, 0]] }, row.start - span, span, "outSoft");
    if (row.index < t.scenes.length - 1) m.set(s.id, "opacity", 1, 0, row.start + row.dur + late);
    return `<div class="scene" id="${s.id}" data-bg="${paint[s.bg] ? s.bg : "light"}" style="--bg:${bg};--ink:${ink};--inv:${inkOn(ink)}"><div class="fill" id="${s.id}-all">${d.html(s, c)}</div></div>`;
  }).join("\n");
  const src = b.font === "custom" ? asset(b.fontFile) : fontUrl(font.file);
  const extra = extraFonts(ad).map((f) => `@font-face { font-family: "${f.family}"; src: url("${fontUrl(f.file)}"); font-weight: ${f.weight}; font-style: ${f.italic ? "italic" : "normal"}; font-display: block; }`).join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=${W}, height=${H}"><title>${esc(ad.name)}</title>
<style>
@font-face { font-family: "${font.family}"; src: url("${src}"); font-weight: ${font.weight}; font-style: ${font.italic ? "italic" : "normal"}; font-display: block; }
${extra}
* { box-sizing: border-box; margin: 0; }
html, body { background: #000; overflow: hidden; }
#root { position: relative; width: ${W}px; height: ${H}px; overflow: hidden; --accent: ${b.accent}; font-family: "${font.family}", "Segoe UI", system-ui, sans-serif; font-style: ${font.italic ? "italic" : "normal"}; font-synthesis: none; }
.scene, .fill, .stage { position: absolute; inset: 0; }
.scene { background: var(--bg); color: var(--ink); overflow: hidden; isolation: isolate; --mark: var(--accent); }
.scene[data-bg=accent] { --mark: var(--ink); }
.stage.upright { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 90px; }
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
.claims { position: absolute; left: ${H > W ? 60 : 160}px; top: 140px; width: ${W - (H > W ? 120 : 320)}px; height: ${H - 280}px; text-align: center; display: grid; align-content: center; line-height: 1.08; }
.end { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 46px; }
.tag { font-size: 62px; font-weight: 600; letter-spacing: -0.03em; line-height: 1.2; text-align: center; max-width: ${Math.min(1600, W - 140)}px; }
.tag span { display: inline-block; }
.btn { padding: 0 52px; height: 92px; border-radius: 46px; background: var(--ink); color: var(--inv); font-size: 38px; font-weight: 700; letter-spacing: -0.02em; line-height: 92px; white-space: nowrap; }
.glow { position: absolute; inset: -10%; background: radial-gradient(ellipse 46% 60% at 30% 36%, color-mix(in srgb, var(--accent) 46%, transparent), transparent 72%), radial-gradient(ellipse 40% 56% at 74% 66%, color-mix(in srgb, var(--accent) 30%, transparent), transparent 72%); }
.soundbar { position: absolute; border-radius: 24px; background: var(--ink); }
.disc { position: absolute; border-radius: 50%; background: var(--mark); }
.disc svg { display: block; width: 100%; fill: var(--bg); stroke: var(--bg); stroke-width: 6; stroke-linejoin: round; }
.ringcard { position: absolute; border-radius: 20px; overflow: hidden; box-shadow: 0 24px 60px rgb(0 0 0 / .28); }
.ringcard img { width: 100%; height: 100%; object-fit: cover; display: block; }
.scrim { position: absolute; inset: 0; z-index: 30; background: radial-gradient(ellipse ${H > W ? "80% 27%" : "46% 40%"} at 50% 50%, var(--bg) 40%, transparent); }
.ringtext { position: absolute; z-index: 31; display: grid; align-content: center; text-align: center; line-height: 1.12; }
.base { position: absolute; left: 12%; width: 76%; height: 6px; background: var(--ink); }
.note { position: absolute; left: 60px; right: 60px; text-align: center; white-space: normal; }
.number { position: absolute; font-variant-numeric: tabular-nums; }
.number > div { position: absolute; inset: 0; display: grid; place-content: center; white-space: nowrap; }
.meter { position: absolute; height: 12px; border-radius: 6px; overflow: hidden; background: color-mix(in srgb, var(--ink) 16%, transparent); }
.meter i { position: absolute; inset: 0; background: var(--mark); transform-origin: 0 50%; }
.keys { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; gap: ${H > W ? 26 : 50}px; font-size: ${H > W ? 84 : 130}px; font-weight: ${FONTS[b.font]?.heavy ?? 800}; letter-spacing: -0.02em; }
.keys kbd { font: inherit; min-width: 1.9em; padding: .42em .5em; border-radius: .24em; text-align: center; background: #f4f3f0; color: #1b1b1e; box-shadow: 0 20px 0 #b9b7b1; }
.panel { position: absolute; border-radius: 28px; overflow: hidden; background: #17171a; box-shadow: 0 46px 100px rgb(0 0 0 / .3); }
.scroll { position: absolute; mask-image: linear-gradient(transparent, #000 26%, #000 74%, transparent); }
.row1 { position: absolute; left: 0; top: 0; white-space: nowrap; transform-origin: 0 50%; }
.row1 .w { text-align: left; }
${H > W ? ".small { white-space: normal; max-width: 860px; } .vline { height: 430px; } .end { gap: 60px; } .btn { height: 108px; border-radius: 54px; line-height: 108px; }" : ""}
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
    const c = copyOf(el), max = parseFloat(el.dataset.size), mode = el.dataset.fit;
    let size = max;
    const over = () => (mode !== "width" && Math.max(c.scrollHeight, c.firstElementChild?.offsetHeight ?? 0) > c.clientHeight + size * 0.2) || [...c.querySelectorAll(".w")].some((w) => w.offsetWidth > c.clientWidth);
    // the room under the letters of the last line counts as overflow to the browser, but not to the eye
    while (over() && size > max * (mode === "grow" ? 0.08 : 0.25)) { size -= max * (mode === "grow" ? 0.01 : 0.02); c.style.setProperty("--size", size + "px"); }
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

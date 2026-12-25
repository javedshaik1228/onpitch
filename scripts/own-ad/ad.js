/* OnPitch's own ad: 30 bars. With a song at 120 beats a minute that is 60 seconds.
   The name arrives at the start of bar 6, so the song's big moment belongs there. */
import { newAd, newScene } from "../../src/model.js";
export const INTRO_BAR = 5;

/** shots: recordings for the product demos and the full-screen feature. stills: pictures for the ring. */
export function ownAd({ song = null, logo = "logo.svg", shots = {}, stills = [] } = {}) {
  const ad = newAd("OnPitch ad"), scene = (type, o) => ({ ...newScene(type), ...o }), shot = (k) => shots[k] ?? null;
  Object.assign(ad.brand, { name: "OnPitch", logo, accent: "#ffb454", light: "#f4f3f0", dark: "#1d1d20" });
  ad.song = song;
  ad.scenes = [
    scene("closing", { bars: 3, music: "full", claims: "You built it.\nNobody noticed.", title: "Make some noise.", line1: "", line2: "", button: "" }),
    scene("sound-bars", { bars: 2, music: "build", text: "Like this." }),
    scene("logo-reveal", { bars: 2, music: "full", tagline: "Product ads, cut to the beat." }),
    scene("demo", { bars: 3, music: "soft", media: shot("song"), captions: "Drop in a song.\nIt finds the beat.", zoomAt: 50, zoomBy: 2, focusX: 88, focusY: 40 }),
    scene("demo", { bars: 4, music: "soft", media: shot("scenes"), bg: "accent", captions: "Pick a scene.\nDrag it.\nType.", zoomAt: 75, zoomBy: 1.2, focusX: 62, focusY: 36 }),
    scene("demo", { bars: 4, music: "build", media: shot("look"), captions: "Your colours.\nThree styles.\nWide or vertical.", zoom: false }),
    scene("colour-cuts", { bars: 1, music: "full", words: "Bold.\nLoud.\nFast.\nYours." }),
    scene("big-word", { bars: 1, music: "build", text: "Now play it." }),
    scene("full-screen", { bars: 3, music: "full", keys: "Space", media: shot("play"), lines: "Music that follows.\nEffects that hit.\nCuts on the beat." }),
    scene("clip-ring", { bars: 2, music: "full", items: stills, line1: "Nine scenes.", line2: "Any order.", bg: "light" }),
    scene("big-number", { bars: 1, music: "full", label: "Rendered at", from: "0", to: "60", after: " fps", bg: "accent" }),
    scene("closing", { bars: 4, music: "soft", claims: "No uploads.\nNo subscription.", line1: "Make your pitch.", line2: "Make it move.", button: "Runs on your own computer" }),
  ];
  return ad;
}

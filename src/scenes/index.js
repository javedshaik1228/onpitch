import logo from "./logo-reveal.js";
import demo from "./demo.js";
import closing from "./closing.js";
import soundBars from "./sound-bars.js";
import clipRing from "./clip-ring.js";
import colourCuts from "./colour-cuts.js";
import bigWord from "./big-word.js";
import bigNumber from "./big-number.js";
import fullScreen from "./full-screen.js";
/** In the order they are offered in the editor. */
export const SCENES = Object.fromEntries([soundBars, clipRing, colourCuts, logo, bigWord, demo, bigNumber, fullScreen, closing].map((s) => [s.type, s]));

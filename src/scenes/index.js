import logo from "./logo-reveal.js";
import demo from "./demo.js";
import closing from "./closing.js";
export const SCENES = Object.fromEntries([logo, demo, closing].map((s) => [s.type, s]));

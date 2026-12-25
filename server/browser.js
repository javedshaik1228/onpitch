/* The browser that HyperFrames installs, for stills and for filming. */
import { readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import puppeteer from "puppeteer-core";
import { run } from "./audio.js";

async function find() {
  const cache = path.join(os.homedir(), ".cache/hyperframes/chrome/chrome-headless-shell"), newest = (await readdir(cache)).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1), files = await readdir(path.join(cache, newest), { recursive: true });
  return path.join(cache, newest, files.find((f) => /chrome-headless-shell(\.exe)?$/.test(f)));
}
export async function launch() {
  const file = await find().catch(async () => { // not there yet: the renderer fetches the same one
    await run(process.execPath, [path.join(path.dirname(createRequire(import.meta.url).resolve("hyperframes/package.json")), "bin/hyperframes.mjs"), "browser", "ensure"]);
    return find();
  });
  return puppeteer.launch({ executablePath: file, headless: "shell", args: ["--mute-audio", "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required"] });
}

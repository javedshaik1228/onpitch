/* The browser that HyperFrames installs, for filming and for stills. */
import { readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import puppeteer from "puppeteer-core";

export async function launch() {
  const cache = path.join(os.homedir(), ".cache/hyperframes/chrome/chrome-headless-shell"), newest = (await readdir(cache)).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1), files = await readdir(path.join(cache, newest), { recursive: true });
  return puppeteer.launch({ executablePath: path.join(cache, newest, files.find((f) => /chrome-headless-shell(\.exe)?$/.test(f))), headless: "shell", args: ["--mute-audio", "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required"] });
}

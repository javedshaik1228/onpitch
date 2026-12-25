/* Ads live in ads/<folder>/: ad.json, media/, renders/. */
import { mkdir, readFile, writeFile, readdir, rename, cp, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import path from "node:path";
import { clean, newAd } from "../src/model.js";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const ADS = process.env.ONPITCH_ADS ? path.resolve(process.env.ONPITCH_ADS) : path.join(ROOT, "ads");
const SLUG = /^[a-z0-9][a-z0-9-]{0,60}$/;
export const slugOf = (name) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "ad";
export const problem = (status, message) => Object.assign(new Error(message), { status });

export function folder(slug, ...rest) {
  if (!SLUG.test(slug)) throw problem(404, "No such ad.");
  return path.join(ADS, slug, ...rest);
}
async function freeSlug(name) {
  const base = slugOf(name), taken = new Set(await readdir(ADS).catch(() => []));
  let slug = base; for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
  return slug;
}
/** Changes whenever the ad's file does, so two people (or a person and an AI) never overwrite each other. */
export const version = async (slug) => createHash("sha1").update(await readFile(folder(slug, "ad.json")).catch(() => { throw problem(404, "No such ad."); })).digest("base64url");
const busy = new Map();
/** Saves only if the ad is still the version the caller last saw. */
export function saveOver(slug, input, seen) {
  const job = (busy.get(slug) ?? Promise.resolve()).then(async () => { if (seen && seen !== (await version(slug))) throw problem(412, "This ad was changed somewhere else."); const ad = await save(slug, input); return { ad, version: await version(slug) }; });
  busy.set(slug, job.catch(() => {})); return job;
}
export async function load(slug) {
  try { return clean(JSON.parse(await readFile(folder(slug, "ad.json"), "utf8"))); }
  catch (e) { if (e.code === "ENOENT") throw problem(404, "No such ad."); if (e instanceof SyntaxError) throw problem(422, "This ad's file is damaged and cannot be read."); throw e; }
}
let turn = 0;
export async function save(slug, input) {
  const ad = clean(input), file = folder(slug, "ad.json"), tmp = `${file}.${process.pid}-${turn++}.tmp`;
  await writeFile(tmp, JSON.stringify(ad, null, 2) + "\n");
  for (let i = 0; ; i++) try { await rename(tmp, file); break; } catch (e) { if (i > 5) throw e; await new Promise((r) => setTimeout(r, 40)); } // Windows may hold the file briefly
  return ad;
}
export async function create(name, from) {
  const slug = await freeSlug(name);
  await mkdir(folder(slug, "media"), { recursive: true });
  if (from) await cp(folder(from, "media"), folder(slug, "media"), { recursive: true });
  await save(slug, from ? { ...(await load(from)), name } : newAd(name));
  return slug;
}
export async function list() {
  const rows = await Promise.all((await readdir(ADS, { withFileTypes: true }).catch(() => [])).filter((d) => d.isDirectory() && SLUG.test(d.name)).map(async (d) => {
    try { const ad = await load(d.name); return { slug: d.name, name: ad.name, changed: (await stat(folder(d.name, "ad.json"))).mtimeMs }; } catch { return null; }
  }));
  return rows.filter(Boolean).sort((a, b) => b.changed - a.changed);
}

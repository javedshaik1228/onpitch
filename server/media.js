/* Files people add: checked, tidied and given safe names. */
import { rename, rm } from "node:fs/promises";
import path from "node:path";
import { run } from "./audio.js";
import { problem } from "./store.js";

const KINDS = {
  song: [".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".opus"],
  picture: [".png", ".jpg", ".jpeg", ".webp", ".svg"],
  video: [".mp4", ".mov", ".webm", ".mkv", ".m4v"],
  font: [".woff2", ".woff", ".ttf", ".otf"],
};
const ACCEPT = { song: ["song"], instrumental: ["song"], logo: ["picture"], clip: ["video", "picture"], font: ["font"] };

export async function info(file) {
  const { out } = await run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", file]);
  const j = JSON.parse(out), v = j.streams.find((s) => s.codec_type === "video");
  return { duration: Number(j.format.duration) || 0, width: v?.width, height: v?.height, audio: j.streams.some((s) => s.codec_type === "audio") };
}

export function check(use, name) {
  const ext = path.extname(name).toLowerCase(), kind = (ACCEPT[use] ?? []).find((k) => KINDS[k].includes(ext));
  if (!kind) throw problem(415, `That file type does not work here. Use ${(ACCEPT[use] ?? []).flatMap((k) => KINDS[k]).join(", ")}.`);
  const stem = path.basename(name, path.extname(name)).normalize("NFKD").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || kind;
  return { kind, ext, stem };
}

/** Takes an uploaded temporary file and turns it into something the ad can use. */
export async function take(tmp, dir, use, name) {
  const { kind, ext, stem } = check(use, name), id = Date.now().toString(36);
  if (kind === "video") {
    // one format and colour standard that every browser plays the same, with frequent key frames so scrubbing is quick
    const file = `${stem}-${id}.mp4`;
    await run("ffmpeg", ["-y", "-v", "error", "-i", tmp, "-an", "-vf", "scale='trunc(min(2560,iw)/2)*2':-2:out_color_matrix=bt709:out_range=tv,fps='min(60,source_fps)'", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-g", "12", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-movflags", "+faststart", path.join(dir, file)])
      .catch(() => { throw problem(422, "That video could not be read."); });
    await rm(tmp, { force: true });
    const facts = await info(path.join(dir, file)), poster = `${stem}-${id}.jpg`; // a still, for scenes that show many clips at once
    await run("ffmpeg", ["-y", "-v", "error", "-ss", String(facts.duration * 0.4), "-i", path.join(dir, file), "-frames:v", "1", "-vf", "scale=960:-2:in_color_matrix=bt709:out_color_matrix=bt601:out_range=pc,format=yuvj420p", "-q:v", "3", path.join(dir, poster)]);
    return { kind, file, name, poster, ...facts };
  }
  if (kind === "song" && !(await info(tmp).catch(() => ({}))).audio) throw problem(422, "That file has no sound in it.");
  const file = `${stem}-${id}${ext}`;
  await rename(tmp, path.join(dir, file));
  return { kind: kind === "picture" ? "image" : kind, file, name };
}

/* Renders an ad without the editor: npm run render -- <ad folder> [draft] */
import { start, status } from "../server/render.js";
const [slug, quality] = process.argv.slice(2);
if (!slug) { console.log("Usage: npm run render -- <ad folder> [draft]"); process.exit(1); }
const job = await start(slug, quality); await job.done;
const r = status(job.id);
if (r.state === "done") console.log(`Saved ads/${slug}/renders/${r.file} in ${r.seconds} s`); else { console.error(r.error, r.detail ?? ""); process.exit(1); }

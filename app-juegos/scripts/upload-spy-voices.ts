// Puts the clips of scripts/generate-spy-voices.ts (public/audio/spy) on the media store and writes src/data/spyClips.ts.
// Run: npx tsx --env-file=<file with the Blob token> scripts/upload-spy-voices.ts
// A round is listed only when all its clips are online.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { list, put } from "@vercel/blob";
import { SPY_TALKS } from "../src/data/spyTalks";
import { clipName, spyRoundKey, spyVoicesOf } from "../src/lib/spyVoices";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIR = path.join(ROOT, "public/audio/spy");

async function online(): Promise<Set<string>> {
  const names = new Set<string>();
  for (let cursor: string | undefined; ;) {
    const page = await list({ prefix: "audio/spy/", cursor, limit: 1000 });
    page.blobs.forEach(b => names.add(b.pathname.slice("audio/spy/".length)));
    if (!page.hasMore) return names;
    cursor = page.cursor;
  }
}

async function main() {
  const before = await online();
  const files = (existsSync(DIR) ? readdirSync(DIR) : []).filter(f => f.endsWith(".mp3") && !before.has(f));
  let next = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < files.length) {
      const f = files[next++];
      await put(`audio/spy/${f}`, readFileSync(path.join(DIR, f)), { access: "public", addRandomSuffix: false, contentType: "audio/mpeg", cacheControlMaxAge: 31536000 });
    }
  }));
  const now = await online();
  const keys = Object.values(SPY_TALKS).flatMap(t => Object.values(t)).map(spyRoundKey)
    .filter(k => [...[0, 1, 2].map(i => clipName(k, i, i)), ...spyVoicesOf(k).map(v => clipName(k, 3, v))].every(n => now.has(n)));
  const file = path.join(ROOT, "src/data/spyClips.ts");
  writeFileSync(file, readFileSync(file, "utf8").replace(/SPY_CLIPS = ".*"/, `SPY_CLIPS = "${[...new Set(keys)].join(" ")}"`));
  console.log(`Uploaded ${files.length} clips. ${keys.length} rounds have voices now.`);
}
main().catch(e => { console.error(e.message ?? e); process.exit(1); });

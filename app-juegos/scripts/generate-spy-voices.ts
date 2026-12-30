// Records what the computer players say in Spy Among Us (src/data/spyTalks.ts) with ElevenLabs.
// Run: npx tsx scripts/generate-spy-voices.ts --plan            (what is left, and what it costs; spends nothing)
//      npx tsx scripts/generate-spy-voices.ts --credits=27000   (stops before it spends more than this)
// Files that exist already are skipped, so it can be stopped and started again. Then run scripts/upload-spy-voices.ts.
// Most used topics first, then the lowest level, grammar before the rest. Only whole rounds are started, a topic at a time.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SPY_TALKS } from "../src/data/spyTalks";
import { SPY_CLIPS } from "../src/data/spyClips";
import { TOPIC_OPTIONS } from "../src/data/topicOptions";
import { SPY_VOICES, clipName, spyRoundKey, spyVoicesOf } from "../src/lib/spyVoices";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "public/audio/spy");
const VOICE_IDS = { Will: "bIHbv24MWmeRgasZH58o", Jessica: "cgSgspJ2msm6clMCkdW9", Chris: "iP95p4xoKVk53GoZ742B" };
const MODEL = "eleven_flash_v2_5";
const cost = (text: string) => text.length * 0.2; // Flash through the API: 0.2 credits per character (measured on 30 Dec 2026)
// Topics that classes and students really use, most used first.
const FIRST = ("past_continuous used_to_past present_simple past_simple making_questions so_neither question_tags present_continuous_a1 sports_do_go_play daily_routines_frequency " +
  "superlatives daily_life_a2 house_objects_rooms_there_is_are irregular_verbs introducing_others comparatives_superlatives comparatives conjunctions " +
  "describing_locations there_is_are appearance past_perfect what_do_you_do personality clothes present_simple_vs_continuous feelings can_cant greetings_introductions " +
  "to_be possessive_s wish_if_only what_time_is_it future_continuous family_members auxiliary_verbs_be_do").split(" ");

type Clip = { file: string; text: string; voice: number };
const done = new Set(SPY_CLIPS.split(" "));
const clipsOf = (talks: string[]): Clip[] => {
  const key = spyRoundKey(talks);
  return [...[0, 1, 2].map(i => [i, i]), ...spyVoicesOf(key).map(v => [3, v])].map(([s, v]) => ({ file: clipName(key, s, v), text: talks[s], voice: v }));
};

const LEVELS = ["A1", "A2", "B1", "B2", "C1"];
const meta = new Map(TOPIC_OPTIONS.map((t, i) => [t.value, { level: LEVELS.indexOf(t.level ?? ""), grammar: t.focus === "grammar" ? 0 : 1, i }]));
const rank = (id: string) => { const f = FIRST.indexOf(id), m = meta.get(id); return [f < 0 ? 999 : f, m?.level ?? 9, m?.grammar ?? 1, m?.i ?? 999]; };
const topics = Object.keys(SPY_TALKS).sort((a, b) => { const x = rank(a), y = rank(b), i = x.findIndex((n, k) => n !== y[k]); return i < 0 ? 0 : x[i] - y[i]; });

async function record(clip: Clip, key: string) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE_IDS[SPY_VOICES[clip.voice]]}?output_format=mp3_44100_64`, {
      method: "POST",
      headers: { "xi-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({ text: clip.text, model_id: MODEL, language_code: "en" }),
    });
    if (res.ok) {
      const file = path.join(OUT, clip.file);
      writeFileSync(`${file}.part`, Buffer.from(await res.arrayBuffer()));
      renameSync(`${file}.part`, file);
      return;
    }
    const body = (await res.text()).slice(0, 300);
    // Only "too many at once" is worth another try. Anything else would fail again, or could charge twice.
    if (res.status !== 429 || attempt === 5) throw new Error(`HTTP ${res.status}: ${body}`);
    await new Promise(r => setTimeout(r, attempt * 2000));
  }
}

async function main() {
  const plan = process.argv.includes("--plan");
  const limit = Number(process.argv.find(a => a.startsWith("--credits="))?.slice(10) ?? 0);
  if (!plan && !(limit > 0)) throw new Error("Give --plan or --credits=<number>");
  mkdirSync(OUT, { recursive: true });
  const todo: Clip[] = [], names: string[] = [];
  let total = 0, spend = 0, full = false;
  for (const id of topics) {
    const clips = Object.values(SPY_TALKS[id]).filter(t => !done.has(spyRoundKey(t))).flatMap(clipsOf).filter(c => !existsSync(path.join(OUT, c.file)));
    const price = clips.reduce((n, c) => n + cost(c.text), 0);
    total += price;
    if (!price) continue;
    if (full || (limit && spend + price > limit)) { full = true; continue; }
    spend += price; todo.push(...clips); names.push(id);
  }
  console.log(`Everything that is left: ${Math.ceil(total)} credits. This run: ${names.length} topics, ${todo.length} clips, ${Math.ceil(spend)} credits.\n${names.join(", ")}`);
  if (plan) return;
  const key = readFileSync(path.join(ROOT, ".env"), "utf8").match(/^ELEVENLABS_API_KEY=(.*)$/m)?.[1].trim().replace(/^["']|["']$/g, "");
  if (!key) throw new Error("ELEVENLABS_API_KEY is missing in app-juegos/.env");
  let next = 0, ok = 0, failed = "";
  await Promise.all([0, 1, 2].map(async () => {
    while (!failed && next < todo.length) {
      const clip = todo[next++];
      try { await record(clip, key); if (++ok % 50 === 0) console.log(`${ok} of ${todo.length}`); }
      catch (e) { failed ||= (e as Error).message; }
    }
  }));
  console.log(`Recorded ${ok} of ${todo.length} clips.${failed ? `\nStopped: ${failed}` : ""}`);
  if (failed) process.exit(1);
}
main().catch(e => { console.error(e.message ?? e); process.exit(1); });

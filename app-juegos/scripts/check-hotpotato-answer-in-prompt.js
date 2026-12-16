#!/usr/bin/env node
// Flags Hot Potato `hotPotatoPrompts` items (src/data/topics.ts) where the prompt — the thing
// actually read aloud to the student — already contains the exact answer, leaving nothing to
// produce. Caught live (teacher report, 2026-12-07): greetings_introductions had
// `{prompt:"Say 'see you tomorrow' in English.", answer:"See you tomorrow!", ...}` — the prompt is
// in English and states the target phrase verbatim, so there's no actual task left.
//
// Deliberately narrow, same framing as every other check-*.js script in this repo: a prompt that
// shows every option including the correct one (a blank with "___", a "(was/were)" choice list, an
// "'X' or 'Y'" pair) is the established, correct convention elsewhere in this file and must never be
// flagged — only a prompt phrased as an instruction to PRODUCE a phrase, which then states that
// exact phrase itself, counts as this specific bug.
//
// Run: node scripts/check-hotpotato-answer-in-prompt.js
// Exits non-zero (and lists every flagged item) if any prompt hands over its own answer.

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TOPICS_PATH = path.join(__dirname, "..", "src", "data", "topics.ts");

function normalize(s) {
  return s
    .toLowerCase()
    .replace(/[!?.,;:"']/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// An imperative instruction to produce a phrase — the shape every confirmed case of this bug has
// taken. A grammar/vocab QUESTION ("Subject or object: '...'", "'For' or 'since'?") is never
// flagged by this list, which is what keeps this check from drowning in the hundreds of legitimate
// multiple-choice-style prompts elsewhere in this file.
const PRODUCTION_VERBS = /^(say|tell|ask|translate|respond|reply|write|give|make|complete|greet|introduce|describe|explain|wish|invite|order|offer|apologi[sz]e|thank|congratulate|suggest|request)\b/i;

function main() {
  const src = fs.readFileSync(TOPICS_PATH, "utf8");
  const lines = src.split("\n");

  let currentTopic = null;
  const flagged = [];
  let totalChecked = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const headerMatch = line.match(/^ {2}([a-zA-Z0-9_]+): \{$/);
    if (headerMatch) currentTopic = headerMatch[1];
    if (!line.trim().startsWith("{prompt:")) continue;

    const promptMatch = line.match(/prompt:"((?:[^"\\]|\\.)*)"/);
    const answerMatch = line.match(/answer:"((?:[^"\\]|\\.)*)"/);
    if (!promptMatch || !answerMatch) continue;
    totalChecked++;

    const promptText = promptMatch[1];
    const answerText = answerMatch[1];
    // A free-answer or multi-option answer (slash-separated) has no single fixed phrase to leak.
    if (answerText === "(free answer)" || answerText.includes("/")) continue;
    // All three of these are the established "show every option, correct one included" convention
    // used throughout this file — never the bug this script looks for.
    if (promptText.includes("___")) continue;
    if (/\([^)]*\/[^)]*\)/.test(promptText)) continue;
    if (/ or /i.test(promptText)) continue;

    const normAnswer = normalize(answerText);
    if (normAnswer.length < 3) continue;
    const normPrompt = normalize(promptText);

    // Case 1: a single-quoted span inside the prompt that IS the answer, word for word (the
    // confirmed bug's exact shape: "Say 'see you tomorrow' in English.").
    const quoted = [...promptText.matchAll(/'([^']+)'/g)].map(m => m[1]);
    const quotedHit = quoted.some(q => normalize(q) === normAnswer);
    // Case 2: no quotes, but the prompt is still phrased as an instruction to produce a phrase and
    // that phrase's text appears in the prompt regardless (catches an unquoted variant of the same
    // mistake).
    const productionHit = PRODUCTION_VERBS.test(promptText.trim()) && normPrompt.includes(normAnswer);

    if (quotedHit || productionHit) {
      flagged.push({ topic: currentTopic, line: i + 1, prompt: promptText, answer: answerText });
    }
  }

  console.log(`Checked ${totalChecked} hotPotatoPrompts items.\n`);

  if (flagged.length === 0) {
    console.log("OK — no hotPotatoPrompts item hands its own answer away in the prompt.");
    process.exit(0);
  }

  console.log(`FLAGGED — ${flagged.length} item(s) where the prompt already states the answer:\n`);
  for (const f of flagged) {
    console.log(`--- ${f.topic} line ${f.line} ---`);
    console.log(`  prompt: "${f.prompt}"`);
    console.log(`  answer: "${f.answer}"\n`);
  }
  process.exit(1);
}

main();

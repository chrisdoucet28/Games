#!/usr/bin/env node
// Flags Vault Heist `rewrite sentences` items (src/data/topics.ts) where the answer's word order
// looks like it doesn't match the fragment's own word order — the bug class documented in
// CLAUDE.md's "Vault Heist answers must keep the fragment's own word order" standing rule: a
// player reads the `question` fragment left to right and builds the answer by adding grammar glue
// roughly in place, never by picking up a chunk from later in the fragment and moving it earlier
// (or inventing a different sentence type). Caught live, twice, in `giving_directions` (2026-11)
// before the real fix (rewrite the ANSWER to match the fragment's order, never the reverse).
//
// Heuristic, not a final arbiter — same framing as check-vault-form-tags.js's own "deliberately
// narrow" disclaimer: this strips common function words (articles, pronouns, be/do/have/modal
// auxiliaries, bare negation) from both the fragment and the answer, then checks whether the
// CONTENT words that survive verbatim in both (nouns, adjectives, adverbs, non-auxiliary verbs,
// prepositions like "around"/"through" that carry real meaning) appear in the same relative order
// in the answer as in the fragment. A conjugated verb (break -> broke) or glue-inserted word never
// matches verbatim and is simply skipped — no false positive, but also no coverage for that one
// word. This catches the reported bug shape (a later fragment chunk's words ending up before an
// earlier chunk's words in the answer) without needing to understand grammar. It will also flag
// some legitimate restructurings (a real content word that happens to also double as a natural
// linking word moved for fluency) — every flagged item needs a human read before being called a
// real bug, exactly like the form-tag script's own output.
//
// Run: node scripts/check-vault-fragment-order.js
// Exits non-zero (and lists every flagged item) if any fragment/answer pair looks reordered.

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TOPICS_PATH = path.join(__dirname, "..", "src", "data", "topics.ts");

// Pure function words only — deliberately conservative so a real content word is never silently
// dropped from the check. Anything not in this list (nouns, adjectives, adverbs, non-auxiliary
// verbs, meaningful prepositions like "around"/"through"/"about") counts as content.
const STOPWORDS = new Set([
  "a", "an", "the",
  "i", "you", "he", "she", "it", "we", "they", "me", "him", "her", "us", "them",
  "this", "that", "these", "those", "who", "whom", "whose", "which", "what",
  "my", "your", "his", "its", "our", "their", "mine", "yours", "ours", "theirs",
  "be", "is", "are", "was", "were", "am", "been", "being",
  "do", "does", "did", "done",
  "have", "has", "had", "having",
  "will", "would", "shall", "should", "can", "could", "may", "might", "must",
  "not", "never", "no", "n", "t", "s", "re", "ve", "ll", "d", "m",
  "to", "and", "but", "or", "so", "than", "as",
]);

// A trailing "(despite)", "(in spite of)", "(just now)", "(already)" etc. is a HINT about which
// linking word/time-adverb to use, appended after the real fragment — its whole point is often to
// move somewhere specific in the answer by its own grammatical function (a contrast linker fronts
// the sentence; "despite"/"in spite of" is the clearest case: "the rain / we / go hiking" (despite)
// -> "Despite the rain, we went hiking." is correct, not reordered). It's not a fragment chunk, so
// it's excluded from the word-order check entirely rather than treated as content to keep in place.
function stripTrailingHint(text) {
  return text.replace(/\s*\([^)]*\)\s*$/, "");
}

function contentWords(text) {
  return (text.match(/[a-zA-Z']+/g) || [])
    .map(w => w.toLowerCase().replace(/'/g, ""))
    .filter(w => w.length > 0 && !STOPWORDS.has(w));
}

// Greedy left-to-right matching: each fragment content word is paired with the NEXT unused
// occurrence of that word in the answer, so a repeated word (e.g. two instances of "corner")
// doesn't cause a false inversion by matching the wrong occurrence.
function firstOccurrenceIndices(fragmentWords, answerWords) {
  const used = new Array(answerWords.length).fill(false);
  const positions = [];
  for (const w of fragmentWords) {
    let idx = -1;
    for (let i = 0; i < answerWords.length; i++) {
      if (!used[i] && answerWords[i] === w) { idx = i; used[i] = true; break; }
    }
    positions.push(idx); // -1 means this fragment word never appears verbatim in the answer
  }
  return positions;
}

function findInversion(fragmentWords, positions) {
  // Compare every pair of fragment words that BOTH matched verbatim in the answer (position !== -1).
  // An inversion is any pair where the one that comes first in the fragment lands AFTER the one
  // that comes later in the fragment, once placed in the answer.
  const matched = [];
  for (let i = 0; i < fragmentWords.length; i++) {
    if (positions[i] !== -1) matched.push({ word: fragmentWords[i], pos: positions[i], fragIdx: i });
  }
  for (let i = 0; i < matched.length; i++) {
    for (let j = i + 1; j < matched.length; j++) {
      if (matched[i].pos > matched[j].pos) {
        return { a: matched[i].word, b: matched[j].word, aPos: matched[i].pos, bPos: matched[j].pos };
      }
    }
  }
  return null;
}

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
    if (!line.includes('type:"rewrite sentences"')) continue;

    const qMatch = line.match(/question:"((?:[^"\\]|\\.)*)"/);
    const aMatch = line.match(/answer:"((?:[^"\\]|\\.)*)"/);
    if (!qMatch || !aMatch) continue;
    totalChecked++;

    // A fragment with 2+ separately single-quoted segments (e.g. 'Jake / be / 14' / 'Sam / be /
    // 16' / 'Leo / be / 19') is a different content shape entirely — a small table of independent
    // facts the player draws a comparative/superlative CONCLUSION from, not one clause built left
    // to right. The conclusion legitimately names whichever entity comes first in the comparison
    // ("Sam is older than Jake" even though Jake was listed first), which isn't the reordering bug
    // this check exists for — out of scope for this heuristic, not flaggable at all.
    const isComparisonTable = (qMatch[1].match(/'/g) || []).length >= 4;
    if (isComparisonTable) continue;

    const fragmentWords = contentWords(stripTrailingHint(qMatch[1]));
    const answerWords = contentWords(aMatch[1]);
    const positions = firstOccurrenceIndices(fragmentWords, answerWords);
    const inversion = findInversion(fragmentWords, positions);
    if (inversion) {
      flagged.push({
        topic: currentTopic,
        line: i + 1,
        question: qMatch[1],
        answer: aMatch[1],
        inversion,
      });
    }
  }

  console.log(`Checked ${totalChecked} rewrite-sentences items.\n`);

  if (flagged.length === 0) {
    console.log("OK — no fragment/answer pairs look reordered.");
    process.exit(0);
  }

  console.log(`FLAGGED — ${flagged.length} item(s) where the answer's word order may not match the fragment's (heuristic — needs a human read, not every hit is a real bug):\n`);
  for (const f of flagged) {
    console.log(`--- ${f.topic} line ${f.line} ---`);
    console.log(`  question: '${f.question}'`);
    console.log(`  answer:   '${f.answer}'`);
    console.log(`  '${f.inversion.a}' (fragment-earlier) lands after '${f.inversion.b}' (fragment-later) in the answer\n`);
  }
  process.exit(1);
}

main();

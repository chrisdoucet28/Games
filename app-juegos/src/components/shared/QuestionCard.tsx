import type { QuestionData } from "../../types";
import { FlagPromptButton } from "./FlagPromptButton";
import { Icon } from "./Icon";
import { FormNote, TopicTag } from "./TopicTag";

// A printed answer like "digital / technical" or "fired / let go" means either one is accepted —
// an established authoring convention (~460 answers use it), not something specific to one game.
// Without this note it reads as one odd literal answer instead of a choice, for anyone comparing
// their own wording against it: a student self-checking in Practice Mode, or a teacher reading it
// aloud to judge a live answer. Answers starting "(free" are a different, open-ended convention
// (any reasonable answer at all) that already says so in its own visible text — a slash inside one
// of those is illustrating examples, not offering a literal either/or, so it's excluded here.
function hasAlternateAnswers(answer: string | undefined): boolean {
  return !!answer && answer.includes("/") && !answer.trim().startsWith("(free");
}

interface QuestionCardProps {
  question: QuestionData | null;
  showAnswer: boolean;
  onReveal?: () => void; // left out while a computer player answers: no Reveal button
  gameId: string;
  // Rocket Fuel: the whole prompt is usually one word, so it can fill the card. Longer prompts step down.
  big?: boolean;
}

// Fixed arcade palette, not theme-driven — QuestionCard renders inside every game's own gameplay
// moment (the CLAUDE.md rule "individual games keep their own fixed visual identity and are never
// themed" applies here exactly like it does to a game board), so these colors stay put regardless
// of which accent theme the teacher picked for the surrounding chrome. Sky blue + bright orange is
// ClassCade's own signature combo (the Sky/default theme's exact hero and CTA colors, see
// data/themes.ts) — teacher feedback specifically asked for these over an unrelated palette.
const INK = "#1A1A2E";
const SKY = "#0EA5E9";
const ORANGE = "#F59E0B";
const ORANGE_DEEP = "#B45309";
const GREEN = "#22C55E";
const GREEN_DEEP = "#15803D";

// "use vocabulary in a sentence" is the one content type with genuinely no single right answer —
// any sentence that correctly uses the target word/phrase/tense counts, so `answer` is only ever
// a sample, never the literal only acceptable response (unlike "correct grammar mistakes", "fill
// in the blank", etc., which do have one canonical fix). Teachers playing Rocket Fuel (this type's
// main home) and students self-grading in Practice Mode both reported assuming a differently-
// worded but equally correct answer meant they'd gotten it wrong, because the green "answer" box
// below looked identical to every other type's definitive-answer box. Recolor it and label it
// explicitly instead of relying on everyone to already know this one type works differently.
function isExampleOnlyType(type: string | undefined): boolean {
  return type === "use vocabulary in a sentence";
}

export function QuestionCard({ question, showAnswer, onReveal, gameId, big }: QuestionCardProps) {
  if (!question) return null;
  const isSpeaking = question.type === "speaking task";
  const isExampleOnly = isExampleOnlyType(question.type);
  const accent = isSpeaking || isExampleOnly ? ORANGE : SKY;

  return (
    <div style={{
      background: "white",
      border: `4px solid ${INK}`,
      borderRadius: "20px",
      boxShadow: `6px 6px 0 ${INK}`,
      textAlign: "center",
      padding: "20px 26px 28px",
    }}>
      {/* A small tag instead of a full-width title bar — a bar spanning edge to edge is exactly
          what reads as an OS dialog box; a corner-style tag (like a game card's own rarity/type
          label) doesn't. Kept fully inside the card's own padding rather than pinned to poke over
          the border — every one of the 7 games that render this card puts its own content
          directly above it (a turn banner, a coordinate badge...), and a tag overlapping the top
          edge collided with whatever that happened to be. White with colored text/border rather
          than a solid fill for the same reason one layer down: several games' own badges right
          next to this card are already brightly colored, and a solid block here read as sitting
          on top of them rather than beside them. */}
      <div style={{ display: "flex", justifyContent: "flex-start", marginBottom: "14px" }}>
        <span style={{
          background: "white", border: `3px solid ${INK}`, borderRadius: "8px", padding: "4px 12px",
          color: accent, fontWeight: 900, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.08em",
          display: "inline-flex", alignItems: "center", gap: "6px",
        }}>
          {isSpeaking ? <><Icon name="mic" size={12} color={accent} /> Speaking Prompt</>
            : isExampleOnly ? <><Icon name="idea" size={12} color={accent} /> {question.type}</>
            : question.type}
        </span>
      </div>

      <TopicTag question={question} color={ORANGE_DEEP} />
      <p style={{ fontSize: !big ? "22px" : (question.question?.length ?? 0) <= 14 ? "46px" : (question.question?.length ?? 0) <= 32 ? "32px" : "25px", fontWeight: "800", color: INK, margin: "0 0 18px", lineHeight: 1.4 }}>
        {question.question}
      </p>
      <FormNote question={question} color={ORANGE_DEEP} />

      {isSpeaking ? (
        <div style={{ background: "white", border: `3px solid ${ORANGE}`, borderRadius: "14px", padding: "14px 16px", fontSize: "14px", color: ORANGE_DEEP, fontWeight: "700", position: "relative" }}>
          {/* No separate reveal step for open-response prompts — the prompt itself is the whole
              card, so the flag belongs here immediately rather than gated behind a Reveal Answer
              click that doesn't exist for this question type. */}
          <div style={{ position: "absolute", top: "8px", right: "8px" }}>
            <FlagPromptButton gameId={gameId} questionData={question} />
          </div>
          <div style={{ paddingRight: "26px", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px" }}>
            <Icon name="mic" size={16} color={ORANGE_DEEP} /> Open response — teacher listens and judges
          </div>
        </div>
      ) : showAnswer ? (
        <div style={{ background: "white", border: `3px solid ${isExampleOnly ? ORANGE : GREEN}`, borderRadius: "14px", padding: "16px", position: "relative" }}>
          <div style={{ position: "absolute", top: "8px", right: "8px" }}>
            <FlagPromptButton gameId={gameId} questionData={question} />
          </div>
          {isExampleOnly && (
            <div style={{ color: ORANGE_DEEP, fontSize: "11px", fontWeight: "900", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "8px" }}>
              Example — your own sentence can work too
            </div>
          )}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "9px" }}>
            <span style={{ background: isExampleOnly ? ORANGE : GREEN, width: "24px", height: "24px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, border: `2px solid ${INK}` }}>
              <Icon name={isExampleOnly ? "idea" : "check"} size={13} color="white" />
            </span>
            <span style={{ fontWeight: "900", fontSize: "20px", color: isExampleOnly ? ORANGE_DEEP : GREEN_DEEP }}>{question.answer}</span>
          </div>
          {hasAlternateAnswers(question.answer) && (
            <div style={{ color: isExampleOnly ? ORANGE_DEEP : GREEN_DEEP, fontSize: "12px", fontStyle: "italic", marginTop: "6px", opacity: 0.85 }}>
              (any of these are correct)
            </div>
          )}
          {question.hint && (
            <div style={{ color: isExampleOnly ? ORANGE_DEEP : GREEN_DEEP, fontSize: "13px", marginTop: "9px", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}>
              <Icon name="idea" size={13} color={isExampleOnly ? ORANGE_DEEP : GREEN_DEEP} /> {question.hint}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* A chunky "buzzer" block — a hard, unblurred offset shadow doubling as the button's
              own physical base, so it actually sinks flush into the card on click (the shadow
              collapses to nothing as the button shifts down-right by its exact offset) instead
              of just changing color. The stepped transition (no smooth easing) keeps the motion
              feeling like a discrete pixel-grid snap rather than a soft, rounded-UI glide. */}
          <style>{`
            .qc-reveal-btn { background: ${ORANGE}; box-shadow: 6px 6px 0 ${INK}; transition: transform 0.08s steps(2), box-shadow 0.08s steps(2); }
            .qc-reveal-btn:hover { filter: brightness(1.08); }
            .qc-reveal-btn:active { transform: translate(6px, 6px); box-shadow: 0 0 0 ${INK}; }
          `}</style>
          {onReveal && <button onClick={onReveal} className="qc-reveal-btn" style={{
            color: "white", border: `3px solid ${INK}`, borderRadius: "999px", padding: "13px 34px",
            fontSize: "16px", fontWeight: "900", cursor: "pointer", letterSpacing: "0.05em",
            textTransform: "uppercase", display: "inline-flex", alignItems: "center", gap: "9px",
            textShadow: `2px 2px 0 ${ORANGE_DEEP}`,
          }}>
            <Icon name="eye" size={18} color="white" /> Reveal Answer
          </button>}
        </>
      )}
    </div>
  );
}

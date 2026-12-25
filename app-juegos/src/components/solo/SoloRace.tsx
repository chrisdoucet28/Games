import { useEffect, useRef, useState } from "react";
import { TEAM_COLORS } from "../../data/constants";
import { buildTrack, POWERUPS, TOTAL, TRACK_BOTTOM_MARGIN, TRACK_TOP, type FxRing } from "../../lib/raceTrack";
import { pickRivals, shuffled, stripQuotes, words, type SoloAnswer, type SoloGameProps, type SoloLevel, type McqItem, type SentenceItem, type FixItem } from "../../lib/soloGames";
import { d6, land, SOLO_ZONES, soloZone, travel, type Racer } from "../../lib/soloRace";
import { playSound } from "../../lib/sounds";
import { Icon, type IconName } from "../shared/Icon";
import { DiceFace, RaceBoard, RaceTrackStyles } from "../shared/RaceBoard";
import { MascotSprite } from "../shared/TeamIcon";
import { TurnTimerBar } from "../shared/TurnTimerBar";
import { bigButton, SOLO_INK } from "./soloStyles";

// Race Track for one student, on the classroom game's own 60-space board, with its spaces, coins and
// shop. A right answer rolls the dice; a wrong one means staying put. Two computer players race too.
const RIVAL_ROLLS: Record<SoloLevel, number> = { easy: 0.42, medium: 0.58, hard: 0.74 };

type Question = { kind: "mcq"; item: McqItem } | { kind: "sentence"; item: SentenceItem } | { kind: "fix"; item: FixItem };
type Kind = Question["kind"];
// Putting words in order takes longer than choosing. Easy has no clock.
const SECONDS: Record<SoloLevel, Record<Kind, number> | null> = {
  easy: null, medium: { mcq: 30, sentence: 30, fix: 60 }, hard: { mcq: 18, sentence: 18, fix: 40 },
};
const KIND_LABEL: Record<Kind, string> = { fix: "Fix the mistake", mcq: "Choose the right word", sentence: "Correct, or a mistake?" };

type Effect = { title: string; msg: string; color: string; icon: IconName; wrong: boolean; rivals: string[]; over: boolean };

export function SoloRace({ questions, level, mascot, onFinish }: SoloGameProps) {
  const [track, setTrack] = useState(buildTrack);
  const [racers, setRacers] = useState<Racer[]>(() => [{ name: "You", mascot }, ...pickRivals(mascot)].map((r, i) => {
    const color = TEAM_COLORS[[3, 1, 0][i]];
    return { ...r, bg: color.bg, dark: color.dark, pos: 0, coins: 0, shields: 0, skip: false, powerups: [] };
  }));
  const me = racers[0];
  // The dice and the moves run over a few seconds, so those steps read the latest race from here.
  const race = useRef({ racers, track });
  const commit = (next: Racer[]) => { race.current.racers = next; setRacers(next); };
  const setBanana = (at: number, banana: boolean) => {
    race.current.track = race.current.track.map((s, i) => (i === at ? { ...s, banana } : s));
    setTrack(race.current.track);
  };

  const firstKind: Kind = questions.fixes.length > 0 ? "fix" : "mcq";
  const drawn = useRef({ mcq: 0, sentence: 0, fix: 0, [firstKind]: 1 });
  // Works through each pool in order and starts again when it runs out.
  const draw = (pos: number): Question => {
    const zone = soloZone(pos).id;
    let kind = (zone === "mixed" ? shuffled<Kind>(["mcq", "sentence", "fix"])[0] : zone) as Kind;
    if (kind === "fix" && questions.fixes.length === 0) kind = "mcq";
    const n = drawn.current[kind]++;
    if (kind === "fix") return { kind, item: questions.fixes[n % questions.fixes.length] };
    if (kind === "sentence") return { kind, item: questions.sentences[n % questions.sentences.length] };
    return { kind, item: questions.mcq[n % questions.mcq.length] };
  };
  const [question, setQuestion] = useState<Question>(() => (firstKind === "fix" ? { kind: "fix", item: questions.fixes[0] } : { kind: "mcq", item: questions.mcq[0] }));
  const [turn, setTurn] = useState(1);
  const [phase, setPhase] = useState<"task" | "rolling" | "effect">("task");
  const [dice, setDice] = useState<{ value: number | null; spinning: boolean }>({ value: null, spinning: false });
  const [effect, setEffect] = useState<Effect | null>(null);
  const [answers, setAnswers] = useState<SoloAnswer[]>([]);
  const [shopOpen, setShopOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  const [fxRing, setFxRing] = useState<FxRing | null>(null);
  const fxKey = useRef(0);

  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };
  useEffect(() => () => { timers.current.forEach(clearTimeout); timers.current = []; }, []);

  const say = (text: string) => { fxKey.current += 1; setToast({ text, key: fxKey.current }); };
  const ring = (idx: number, color: string, icon: IconName | null) => { fxKey.current += 1; setFxRing({ idx, color, icon, key: fxKey.current }); };

  // The two computer players take their turn while the student reads the result card.
  const rivalsMove = (): { notes: string[]; over: boolean } => {
    const next = [...race.current.racers];
    const notes: string[] = [];
    let over = false;
    for (let i = 1; i < next.length && !over; i += 1) {
      const r = next[i];
      if (r.skip) { next[i] = { ...r, skip: false }; notes.push(`${r.name} is stuck in the mud.`); continue; }
      if (Math.random() >= RIVAL_ROLLS[level]) { notes.push(`${r.name} gets it wrong and stays.`); continue; }
      const roll = d6();
      const at = travel(r.pos, roll, race.current.track);
      const l = land(r, at, race.current.track);
      if (l.usedBanana) setBanana(at, false);
      next[i] = { ...l.racer, powerups: [] };
      notes.push(`${r.name} rolls ${roll}.${l.icon === "check" ? "" : ` ${l.msg}`}`);
      over = l.racer.pos >= TOTAL;
    }
    commit(next);
    return { notes, over };
  };
  const show = (e: Omit<Effect, "rivals" | "over">) => {
    const { notes, over } = race.current.racers[0].pos >= TOTAL ? { notes: [], over: true } : rivalsMove();
    setEffect({ ...e, rivals: notes, over });
    setPhase("effect");
  };

  const rollOnce = (done: (value: number) => void) => {
    playSound("dice");
    let ticks = 0;
    const tick = () => {
      ticks += 1;
      const last = ticks > 9;
      const value = d6();
      setDice({ value, spinning: !last });
      if (last) done(value); else later(tick, 55 + ticks * 14);
    };
    tick();
  };

  const roll = () => {
    const now = race.current.racers[0];
    const used = [...now.powerups];
    const spend = (id: string) => { const i = used.indexOf(id); if (i < 0) return false; used.splice(i, 1); return true; };
    const double = spend("double");
    const rest = race.current.racers.slice(1);
    if (now.skip && !double) {
      commit([{ ...now, skip: false }, ...rest]);
      rollOnce(() => later(() => show({ title: "Right answer!", msg: "But you were stuck in the mud, so you lose this roll. You're free now.", color: "#D6A574", icon: "mud", wrong: false }), 400));
      return;
    }
    // A Double Roll gets you out of the mud, and is used up doing that.
    const twice = double && !now.skip;
    if (double) say(now.skip ? "Double Roll pulls you out of the mud!" : "Double Roll!");
    const rocket = spend("rocket");
    commit([{ ...now, skip: false, powerups: used }, ...rest]);
    const go = (total: number) => {
      if (rocket) { playSound("rtShortcut"); say("Rocket! 6 extra spaces!"); }
      later(() => {
        const cur = race.current.racers[0];
        const at = travel(cur.pos, total + (rocket ? 6 : 0), race.current.track);
        commit([{ ...cur, pos: at }, ...race.current.racers.slice(1)]);
        later(() => ring(at, "#F7C948", null), 650);
        later(() => {
          const l = land(race.current.racers[0], at, race.current.track);
          if (l.usedBanana) setBanana(at, false);
          commit([l.racer, ...race.current.racers.slice(1)]);
          if (l.sfx) playSound(l.sfx);
          const moved = l.racer.pos !== at;
          if (moved) later(() => ring(l.racer.pos, l.color, l.icon), 350);
          later(() => show({ title: `You rolled ${total}${rocket ? " + 6" : ""}`, msg: l.msg, color: l.color, icon: l.icon, wrong: false }), moved ? 750 : 250);
        }, 1050);
      }, 350);
    };
    rollOnce(a => { if (twice) later(() => rollOnce(b => go(a + b)), 450); else go(a); });
  };

  const answer = (correct: boolean, timedOut = false) => {
    if (phase !== "task") return;
    playSound(correct ? "correct" : "wrong");
    setAnswers(a => [...a, { item: question.item, correct }]);
    setShopOpen(false);
    if (correct) { setPhase("rolling"); roll(); }
    else show({ title: timedOut ? "Out of time. You stay here." : "Not this time. You stay here.", msg: "", color: "#EF4444", icon: "close", wrong: true });
  };

  const seconds = SECONDS[level]?.[question.kind] ?? null;
  const [timeLeft, setTimeLeft] = useState(seconds ?? 0);
  const answerRef = useRef(answer);
  useEffect(() => { answerRef.current = answer; });
  useEffect(() => {
    if (seconds === null || phase !== "task") return;
    const endAt = Date.now() + seconds * 1000;
    const t = setInterval(() => {
      const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      setTimeLeft(left);
      if (left === 0) { clearInterval(t); answerRef.current(false, true); }
    }, 250);
    return () => clearInterval(t);
  }, [turn, seconds, phase]);

  const next = () => {
    if (!effect) return;
    if (effect.over) {
      const won = me.pos >= TOTAL;
      const ahead = racers.filter(r => r.pos > me.pos).length;
      onFinish({
        won, headline: won ? "You won the race!" : `${racers.find(r => r.pos >= TOTAL)?.name ?? ""} got there first!`,
        result: won ? `You reached the finish in ${turn} turns.` : `You came ${ahead === 1 ? "2nd" : "3rd"}, ${TOTAL - me.pos} spaces from the finish.`,
        best: won ? { value: turn, lowerIsBetter: true, unit: "turns" } : null, answers,
      });
      return;
    }
    const upcoming = draw(me.pos);
    setQuestion(upcoming);
    setTimeLeft(SECONDS[level]?.[upcoming.kind] ?? 0);
    setTurn(turn + 1);
    setEffect(null);
    setPhase("task");
  };

  const buy = (id: string) => {
    const pu = POWERUPS.find(p => p.id === id)!;
    if (me.coins < pu.cost || phase === "rolling") return;
    commit([{ ...me, coins: me.coins - pu.cost, shields: me.shields + (id === "shield" ? 1 : 0), powerups: id === "shield" ? me.powerups : [...me.powerups, id] }, ...racers.slice(1)]);
    say(id === "shield" ? "Shield on!" : `You bought ${pu.label}!`);
  };
  // Rocket and Double Roll work by themselves on the next roll. Swap and Banana wait for a tap.
  const activate = (i: number) => {
    const id = me.powerups[i];
    const mine = { ...me, powerups: me.powerups.filter((_, j) => j !== i) };
    if (id === "swap") {
      const k = racers.indexOf(shuffled(racers.slice(1))[0]);
      commit(racers.map((r, j) => (j === 0 ? { ...mine, pos: racers[k].pos } : j === k ? { ...r, pos: me.pos } : r)));
      say(`You swap places with ${racers[k].name}!`);
    } else if (id === "banana") {
      commit([mine, ...racers.slice(1)]);
      setBanana(Math.max(1, Math.min(TOTAL - 1, me.pos)), true);
      say("Banana dropped on your space!");
    } else say(`${POWERUPS.find(p => p.id === id)?.label} is ready for your next roll.`);
  };

  // The question sits inside the track, as on the big screen. The track is measured and grows to fit it,
  // and never shrinks back, so the board doesn't jump between questions.
  const stageRef = useRef<HTMLDivElement>(null);
  const centerRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState({ width: 360, height: 440 });
  const wide = stage.width >= 640;
  useEffect(() => {
    const el = stageRef.current, center = centerRef.current;
    if (!el || !center) return;
    const measure = () => {
      const w = el.clientWidth;
      if (!w) return;
      const isWide = w >= 640;
      const needed = Math.ceil(center.offsetHeight / (isWide ? w / 800 : 1)) + TRACK_TOP + TRACK_BOTTOM_MARGIN + (isWide ? 56 : 44);
      setStage(s => ({ width: w, height: Math.max(s.width === w ? s.height : isWide ? 480 : 440, needed) }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(center);
    return () => ro.disconnect();
  }, []);

  const right = question.kind === "mcq" ? question.item.choices[question.item.correctIdx]
    : question.kind === "sentence" ? (question.item.isCorrect ? "The sentence is correct." : "The sentence has a mistake.")
      : String(question.item.question.answer);
  const why = question.kind === "sentence" ? question.item.explanation : undefined;
  const zone = soloZone(Math.max(1, me.pos));
  const text = question.kind === "mcq" ? question.item.prompt : question.kind === "sentence" ? question.item.sentence : stripQuotes(String(question.item.question.question));
  const badge = (icon: IconName, label: string, bg: string, color: string) => (
    <span key={label} style={{ fontSize: 12, fontWeight: 800, padding: "1px 6px", borderRadius: 10, background: bg, color, display: "inline-flex", alignItems: "center", gap: 3 }}><Icon name={icon} size={11} />{label}</span>
  );

  return (
    <div style={{ position: "relative", color: "#FFFFFF" }}>
      <RaceTrackStyles />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 10 }}>
        <span style={{ background: zone.color, color: "#0B0F17", borderRadius: 10, padding: "6px 14px", fontWeight: 800, fontSize: 14, display: "inline-flex", alignItems: "center", gap: 5 }}><Icon name={zone.icon} size={13} /> {zone.label}</span>
        <button type="button" className="rt-btn" aria-expanded={shopOpen} disabled={phase === "rolling"} onClick={() => setShopOpen(v => !v)} style={{ background: "#172438", color: "#F7C948", border: "1px solid #F7C948", borderRadius: 8, minHeight: 40, padding: "6px 14px", fontWeight: 800, fontSize: 14, fontFamily: "inherit", cursor: "pointer" }}><Icon name="cart" size={14} /> Shop</button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8, marginBottom: 10 }}>
        {racers.map((r, i) => (
          <div key={r.name} style={{ background: r.dark, border: "2px solid #1A1A2E", borderRadius: 12, padding: "6px 8px", boxShadow: i === 0 ? "3px 3px 0 #F7C948" : "2px 2px 0 #1A1A2E" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 5, fontWeight: 800, fontSize: 15, color: "#F3F4F6" }}><MascotSprite mascot={r.mascot} fallback={null} size={22} /> {r.name}</div>
            <div style={{ fontSize: 13, color: "#E5E7EB", fontWeight: 700, marginTop: 2 }}>Space {r.pos}/{TOTAL}</div>
            <div style={{ display: "flex", gap: 3, marginTop: 3, flexWrap: "wrap", minHeight: 18 }}>
              {i === 0 && badge("coin", String(r.coins), "#3B2A05", "#FBBF24")}
              {r.shields > 0 && badge("shield", `×${r.shields}`, "#1E3A5F", "#93C5FD")}
              {r.skip && badge("mud", "stuck", "#4B2E0E", "#FCA5A5")}
            </div>
          </div>
        ))}
      </div>

      {me.powerups.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
          {me.powerups.map((id, i) => {
            const pu = POWERUPS.find(p => p.id === id)!;
            const tap = id === "swap" || id === "banana";
            return <button key={`${id}${i}`} type="button" className="rt-chip" disabled={phase === "rolling"} onClick={() => activate(i)} style={{ minHeight: 40, padding: "4px 12px", borderRadius: 10, border: "1.5px solid #C084FC", background: "#3B2A5C", color: "#E9D5FF", fontSize: 13, fontWeight: 800, fontFamily: "inherit", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 5 }}><Icon name={pu.icon} size={14} /> {tap ? `Use ${pu.label}` : `${pu.label} ready`}</button>;
          })}
        </div>
      )}

      <div ref={stageRef} style={{ position: "relative", background: "#060F1C", borderRadius: 14, overflow: "hidden" }}>
        <div role="img" aria-label={racers.map(r => `${r.name}: space ${r.pos} of ${TOTAL}`).join(", ")}>
          <RaceBoard track={track} zones={SOLO_ZONES} height={stage.height} width={wide ? 800 : stage.width} fxRing={fxRing}
            racers={racers.map(r => ({ id: r.name, pos: r.pos, bg: r.bg, marker: <g transform="translate(-12,-12)"><MascotSprite mascot={r.mascot} fallback={null} size={24} /></g> }))} />
        </div>
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: wide ? "center" : "flex-start", paddingLeft: wide ? 0 : 60 }}>
          <div ref={centerRef} style={{ width: wide ? "79%" : stage.width - 106 }}>
            {phase === "rolling" ? (
              <div style={{ textAlign: "center", padding: "20px 0" }}>
                <div role="status" style={{ fontWeight: 900, fontSize: 24, marginBottom: 10 }}>Right! Rolling…</div>
                <div style={{ width: 70, height: 70, background: "#FFFFFF", color: SOLO_INK, borderRadius: 16, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto", boxShadow: "0 4px 18px rgba(0,0,0,.5)" }}><DiceFace value={dice.value} size={44} spinning={dice.spinning} /></div>
              </div>
            ) : phase === "effect" && effect ? (
              <div role="status" style={{ textAlign: "center" }}>
                <div style={{ background: "#172438", border: `2px solid ${effect.color}`, borderRadius: 14, padding: "14px 12px", marginBottom: 12, lineHeight: 1.4 }}>
                  <div style={{ color: effect.color }}><Icon name={effect.icon} size={34} /></div>
                  <div style={{ fontSize: 18, fontWeight: 900 }}>{effect.title}</div>
                  {effect.msg && <div style={{ fontSize: 16, fontWeight: 700, color: "#DDE8FF", marginTop: 4 }}>{effect.msg}</div>}
                  {effect.wrong && <div style={{ fontSize: 16, marginTop: 8, color: "#BBF7D0" }}>Answer: <strong>{right}</strong></div>}
                  {why && <div style={{ fontSize: 14, marginTop: 6, color: "#DDE8FF" }}>{why}</div>}
                </div>
                {effect.rivals.map(n => <div key={n} style={{ fontSize: 14, color: "#CBD5E1", lineHeight: 1.5 }}>{n}</div>)}
                <button type="button" className="rt-btn" onClick={next} style={{ marginTop: 12, minHeight: 48, background: "#F7C948", color: "#150F00", border: "none", borderRadius: 12, padding: "12px 26px", fontSize: 16, fontWeight: 800, fontFamily: "inherit", cursor: "pointer" }}>{effect.over ? "See the result" : "Next question"} <Icon name="next" size={14} /></button>
              </div>
            ) : (
              <>
                {seconds !== null && <div style={{ display: "flex", justifyContent: "center", marginBottom: 8 }}><TurnTimerBar timeLeft={timeLeft} totalSeconds={seconds} /></div>}
                {/* The look of the classroom question card (QuestionCard), with answers to tap. */}
                <div style={{ background: "#FFFFFF", color: SOLO_INK, border: `4px solid ${SOLO_INK}`, borderRadius: 20, boxShadow: `4px 4px 0 ${SOLO_INK}`, padding: wide ? "18px 24px 22px" : "12px 10px 14px", textAlign: "center" }}>
                  <div style={{ display: "inline-block", border: `2px solid ${SOLO_INK}`, borderRadius: 8, padding: "2px 10px", color: "#0369A1", fontWeight: 900, fontSize: 13, marginBottom: 10 }}>{KIND_LABEL[question.kind]}</div>
                  <div style={{ fontSize: wide ? 22 : 18, lineHeight: 1.35, fontWeight: 800, marginBottom: 12, overflowWrap: "break-word" }}>{text}</div>
                  {question.kind === "mcq" ? (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 8 }}>
                      {question.item.choices.map((c, i) => <button key={`${turn}-${c}`} type="button" onClick={() => answer(i === question.item.correctIdx)} style={{ ...bigButton("#E0F2FE"), minHeight: 46, padding: "8px 10px" }}>{c}</button>)}
                    </div>
                  ) : question.kind === "sentence" ? (
                    <div style={{ display: "flex", flexDirection: wide ? "row" : "column", gap: 8 }}>
                      <button type="button" onClick={() => answer(question.item.isCorrect)} style={{ ...bigButton("#86EFAC"), minHeight: 46 }}><Icon name="check" size={16} /> Correct</button>
                      <button type="button" onClick={() => answer(!question.item.isCorrect)} style={{ ...bigButton("#FCA5A5"), minHeight: 46 }}><Icon name="close" size={16} /> Mistake</button>
                    </div>
                  ) : <SentenceTiles key={turn} answer={right} onCheck={ok => answer(ok)} />}
                </div>
              </>
            )}
          </div>
        </div>

        {shopOpen && phase !== "rolling" && (
          <div style={{ position: "absolute", zIndex: 3, top: 0, right: 0, bottom: 0, width: 270, maxWidth: "88%", background: "rgba(8,16,30,.97)", borderLeft: "1px solid #1E3352", display: "flex", flexDirection: "column" }}>
            <div style={{ padding: "10px 14px", borderBottom: "1px solid #1E3352", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontWeight: 900, color: "#F7C948", fontSize: 16 }}><Icon name="cart" size={14} /> Powerup Shop</div>
                <div style={{ fontSize: 14, fontWeight: 800, color: "#FBBF24" }}><Icon name="coin" size={12} /> {me.coins} coins</div>
              </div>
              <button type="button" aria-label="Close the shop" onClick={() => setShopOpen(false)} style={{ background: "none", border: "none", color: "#CBD5E1", minWidth: 44, minHeight: 44, cursor: "pointer" }}><Icon name="close" size={16} /></button>
            </div>
            <div style={{ flex: 1, overflowY: "auto", padding: "10px 12px", display: "flex", flexDirection: "column", gap: 8 }}>
              {me.coins === 0 && <div style={{ fontSize: 13, color: "#CBD5E1" }}>Land on coins to buy these.</div>}
              {POWERUPS.map(pu => {
                const ok = me.coins >= pu.cost;
                const desc = pu.id === "swap" ? "Switch places with a random rival" : pu.id === "banana" ? "Drop a trap on your space" : pu.desc;
                return (
                  <div key={pu.id} style={{ display: "flex", alignItems: "center", gap: 8, background: "#172438", border: "1px solid #1E3352", borderRadius: 10, padding: 8 }}>
                    <span style={{ color: "#C084FC" }}><Icon name={pu.icon} size={20} /></span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 800, fontSize: 14, color: "#DDE8FF" }}>{pu.label}</div>
                      <div style={{ fontSize: 12, color: "#A9BBD6", lineHeight: 1.3 }}>{desc}</div>
                      <div style={{ fontSize: 13, fontWeight: 800, color: "#FBBF24" }}><Icon name="coin" size={10} /> {pu.cost}</div>
                    </div>
                    <button type="button" aria-label={`Buy ${pu.label}`} disabled={!ok} className="rt-btn" onClick={() => buy(pu.id)} style={{ background: ok ? "#F7C948" : "#1E3352", color: ok ? "#150F00" : "#A9BBD6", border: "none", borderRadius: 8, minHeight: 40, padding: "6px 12px", fontWeight: 800, fontSize: 13, fontFamily: "inherit" }}>Buy</button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {toast && <div key={toast.key} role="status" style={{ position: "absolute", bottom: 14, left: "50%", transform: "translateX(-50%)", background: "#172438", border: "2px solid #F7C948", borderRadius: 10, padding: "8px 14px", color: "#F7C948", fontWeight: 800, fontSize: 14, zIndex: 10, animation: "rtToast 2.6s ease-in-out forwards", width: "max-content", maxWidth: "88%", boxSizing: "border-box", textAlign: "center", pointerEvents: "none" }}>{toast.text}</div>}
      </div>
    </div>
  );
}

// The words of the correct sentence, mixed up. Tap to place a word, tap it again to take it back.
function SentenceTiles({ answer, onCheck }: { answer: string; onCheck: (correct: boolean) => void }) {
  const [tiles] = useState(() => shuffled(words(answer)));
  const [placed, setPlaced] = useState<number[]>([]);
  const tile = (i: number, onClick: () => void) => (
    <button key={i} type="button" onClick={onClick}
      style={{ minHeight: 42, padding: "6px 11px", borderRadius: 10, border: `2px solid ${SOLO_INK}`, background: "#E0F2FE", color: "#150F00", fontSize: 16, fontWeight: 800, fontFamily: "inherit", cursor: "pointer" }}>{tiles[i]}</button>
  );
  const full = placed.length === tiles.length;
  return (
    <div>
      <div style={{ fontSize: 14, color: "#4B5563", textAlign: "center", marginBottom: 8 }}>Tap the words to write it correctly.</div>
      <div style={{ minHeight: 60, boxSizing: "border-box", border: "2px dashed #64748B", borderRadius: 12, padding: 7, display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
        {placed.map(i => tile(i, () => setPlaced(p => p.filter(x => x !== i))))}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center", marginBottom: 12 }}>
        {tiles.map((_, i) => (placed.includes(i) ? null : tile(i, () => setPlaced(p => (p.includes(i) ? p : [...p, i])))))}
      </div>
      <button type="button" disabled={!full} onClick={() => onCheck(placed.map(i => tiles[i]).join(" ") === words(answer).join(" "))} style={bigButton("#FCD34D", "#150F00", !full)}>Check</button>
    </div>
  );
}

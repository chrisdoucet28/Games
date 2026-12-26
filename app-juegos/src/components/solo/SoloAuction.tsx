import { useEffect, useState } from "react";
import { setMusicContext } from "../../lib/music";
import { pickRivals, type SoloAnswer, type SoloGameProps, type SoloLevel } from "../../lib/soloGames";
import { playSound } from "../../lib/sounds";
import { Icon } from "../shared/Icon";
import { TEAM_COLORS } from "../../data/constants";
import { AmbientBackdrop, AuctionStyles, ChipStack, MascotAvatar } from "../shared/AuctionStage";
import { bigButton } from "./soloStyles";

// Sentence Auction for one student, on the classroom game's own stage (AuctionGame): the same 200 coins and the same bets as in class, against two
// computer players. Two differences: "All in" works once (doubling every time would make the scores
// silly), and nobody drops below 25 coins, instead of sitting out a round.
const ROUNDS = 10;
const START = 200;
const COLORS = [TEAM_COLORS[3], TEAM_COLORS[1], TEAM_COLORS[0]];
const LOAN = 25; // the least anyone can have
const BETS = [25, 50, 100];
// How often the computer players are right, how much they like each bet (25, 50, 100), and how often one
// that is behind goes ALL IN on the last sentence, as the student can.
const RIVALS: Record<SoloLevel, { right: number; betWeights: number[]; allIn: number }> = {
  easy: { right: 0.65, betWeights: [1, 1, 1], allIn: 0.2 },
  medium: { right: 0.78, betWeights: [1, 2, 3], allIn: 0.4 },
  hard: { right: 0.86, betWeights: [1, 2, 3], allIn: 0.7 },
};

type Player = { name: string; mascot: string; bank: number };
type Move = { right: boolean; bet: number };

// Never below the smallest bet, or there would be nothing left to play with.
const settle = (bank: number, m: Move) => Math.max(LOAN, m.right ? bank + m.bet : bank - m.bet);
function rivalMove(bank: number, level: SoloLevel, lastAndBehind: boolean): Move {
  const { right, betWeights, allIn } = RIVALS[level];
  const options = BETS.flatMap((b, i) => (b <= bank ? Array<number>(betWeights[i]).fill(b) : []));
  const bet = lastAndBehind && Math.random() < allIn ? bank : options[Math.floor(Math.random() * options.length)] ?? bank;
  return { right: Math.random() < right, bet };
}

export function SoloAuction({ questions, level, mascot, onFinish }: SoloGameProps) {
  const [deck] = useState(() => questions.sentences.slice(0, ROUNDS));
  const [players, setPlayers] = useState<Player[]>(() => [{ name: "You", mascot }, ...pickRivals(mascot)].map(p => ({ ...p, bank: START })));
  const [round, setRound] = useState(0);
  const [vote, setVote] = useState<boolean | null>(null);
  const [bet, setBet] = useState<number | "all" | null>(null);
  const [allInUsed, setAllInUsed] = useState(false);
  const [moves, setMoves] = useState<Move[] | null>(null);
  const [answers, setAnswers] = useState<SoloAnswer[]>([]);

  // As in class: tense music while betting, the calmer track while reading the result.
  const betting = moves === null;
  useEffect(() => { setMusicContext(betting ? "tension" : "gameplay"); }, [betting]);

  const item = deck[round];
  const bank = players[0].bank;
  const last = round + 1 >= deck.length;

  const place = () => {
    if (vote === null || bet === null || moves) return;
    const mine: Move = { right: vote === item.isCorrect, bet: bet === "all" ? bank : bet };
    if (bet === "all") setAllInUsed(true);
    const all = [mine, ...players.slice(1).map(p => rivalMove(p.bank, level, last && players.some(o => o.bank > p.bank)))];
    playSound("auction");
    setMoves(all);
    setAnswers(a => [...a, { item, correct: mine.right }]);
    setPlayers(ps => ps.map((p, i) => ({ ...p, bank: settle(p.bank, all[i]) })));
  };

  const next = () => {
    if (!moves) return;
    if (last) {
      const richest = players.slice(1).reduce((a, b) => (b.bank > a.bank ? b : a));
      const bestRival = richest.bank;
      const won = bank > bestRival;
      onFinish({
        won, headline: won ? "You won the auction!" : bank === bestRival ? "A tie!" : `${richest.name} won this one!`,
        result: `You finished with ${bank} coins. ${players.slice(1).map(p => `${p.name}: ${p.bank}`).join(". ")}.`,
        best: { value: bank, unit: "game coins" }, answers,
      });
      return;
    }
    setRound(round + 1); setVote(null); setBet(null); setMoves(null);
  };

  const mine = COLORS[0];
  const voteButton = (value: boolean, label: string, icon: "check" | "close", color: string) => {
    const on = vote === value;
    return (
      <button type="button" className="auction-btn" aria-pressed={on} onClick={() => setVote(value)} style={{ flex: 1, minHeight: 50, fontWeight: 800, fontSize: 17, fontFamily: "inherit", border: `2px solid ${mine.bg}`, borderRadius: 10, cursor: "pointer", background: on ? color : "rgba(255,255,255,.06)", color: on ? "#FFFFFF" : "#E5E7EB", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
        <Icon name={icon} size={15} /> {label}
      </button>
    );
  };
  const betButton = (b: number) => (
    <button key={b} type="button" className="auction-btn" aria-pressed={bet === b} onClick={() => setBet(b)} style={{ flex: "1 1 56px", minHeight: 46, fontWeight: 700, fontSize: 16, fontFamily: "inherit", border: `2px solid ${mine.bg}`, borderRadius: 8, cursor: "pointer", background: bet === b ? mine.bg : "rgba(255,255,255,.06)", color: bet === b ? "#1F1300" : "#E5E7EB" }}>{b}</button>
  );
  const name = (p: Player, i: number, size: number) => (
    <span style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 900, color: "#FFFFFF", fontSize: 16 }}><MascotAvatar mascot={p.mascot} color={COLORS[i].bg} size={size} /> {p.name}</span>
  );
  const chips = (amount: number) => <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><ChipStack amount={amount} /><span style={{ fontSize: 14, fontWeight: 800, color: "#FCD34D" }}>{amount}</span></span>;
  const ready = vote !== null && bet !== null;
  const verdict = item.isCorrect ? { main: "#22C55E", text: "#4ADE80", soft: "#86EFAC", bg: "#052E16" } : { main: "#EF4444", text: "#F87171", soft: "#FCA5A5", bg: "#450A0A" };

  return (
    <div>
      {/* Fixed, so the drifting coins and stars fill the whole screen behind the game. */}
      <div style={{ position: "fixed", inset: 0, pointerEvents: "none" }}><AmbientBackdrop /></div>
      <AuctionStyles />
      <div style={{ position: "relative", zIndex: 1 }}>
        <div style={{ position: "relative", background: "#3B0764", border: "3px solid #1A1A2E", borderRadius: 18, padding: "18px 16px", marginBottom: 14, textAlign: "center", boxShadow: "5px 5px 0 #1A1A2E", overflow: "hidden" }}>
          <div style={{ position: "absolute", top: -60, left: "50%", transform: "translateX(-50%)", width: 260, height: 200, background: "radial-gradient(ellipse at 50% 0%,rgba(253,224,71,.22),transparent 70%)", animation: "spotlightPulse 3s ease-in-out infinite" }} />
          <div style={{ position: "relative", marginBottom: 10 }}>
            <span style={{ background: "rgba(253,224,71,.15)", border: "1px solid #FCD34D55", color: "#FCD34D", padding: "3px 12px", borderRadius: 20, fontSize: 13, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 5 }}><Icon name="hammer" size={12} /> Lot №{round + 1} of {deck.length}</span>
          </div>
          <p style={{ position: "relative", fontSize: "clamp(19px,4vw,25px)", fontWeight: 800, color: "#FFFFFF", lineHeight: 1.45, margin: "0 0 8px", fontStyle: "italic" }}>"{item.sentence}"</p>
          {!moves && <p style={{ position: "relative", color: "#C4B5FD", fontSize: 15, margin: 0 }}>Is this sentence <strong style={{ color: "#FCD34D" }}>correct</strong> or <strong style={{ color: "#F87171" }}>incorrect</strong>?</p>}
        </div>

        {!moves ? (
          <>
            <div style={{ background: `linear-gradient(160deg,${mine.dark}44,#150C28)`, border: `2px solid ${mine.bg}`, borderRadius: 16, padding: 14, marginBottom: 12, boxShadow: `0 0 14px ${mine.bg}33` }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>{name(players[0], 0, 34)}{chips(bank)}</div>
              <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>{voteButton(true, "TRUE", "check", "#15803D")}{voteButton(false, "FALSE", "close", "#B91C1C")}</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {BETS.filter(b => b <= bank).map(betButton)}
                {!allInUsed && <button type="button" className="auction-btn auction-allin" aria-pressed={bet === "all"} onClick={() => setBet("all")} style={{ flex: "1 1 92px", minHeight: 46, fontWeight: 800, fontSize: 15, fontFamily: "inherit", border: "2px solid #FB923C", borderRadius: 8, cursor: "pointer", background: bet === "all" ? "#C2410C" : "rgba(251,146,60,.12)", color: bet === "all" ? "#FFFFFF" : "#FDBA74", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 4 }}><Icon name="flame" size={13} /> ALL IN</button>}
              </div>
              <div style={{ marginTop: 8, fontSize: 14, fontWeight: 700, color: "#FCD34D", background: "rgba(0,0,0,.25)", borderRadius: 8, padding: "6px 8px", textAlign: "center" }}>
                {ready ? `Betting ${bet === "all" ? bank : bet} on ${vote ? "TRUE" : "FALSE"}` : allInUsed ? "Choose TRUE or FALSE, then your bet." : "Choose TRUE or FALSE, then your bet. ALL IN works once."}
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 }}>
              {players.slice(1).map((p, k) => (
                <div key={p.name} style={{ background: COLORS[k + 1].dark, border: "2px solid #1A1A2E", boxShadow: "3px 3px 0 #1A1A2E", borderRadius: 14, padding: "8px 10px" }}>
                  {name(p, k + 1, 28)}
                  <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 4, marginTop: 6 }}>{chips(p.bank)}<span style={{ fontSize: 13, fontWeight: 800, color: "#BBF7D0" }}><Icon name="lock" size={12} /> Locked in</span></div>
                </div>
              ))}
            </div>
            <button type="button" onClick={place} disabled={!ready} style={bigButton("#F7C948", "#150F00", !ready)}><Icon name="hammer" size={18} /> Reveal Answer</button>
          </>
        ) : (
          <>
            <div role="status" style={{ background: verdict.bg, border: `3px solid ${verdict.main}`, borderRadius: 18, padding: "14px 16px", textAlign: "center", marginBottom: 14, overflow: "hidden", boxShadow: `5px 5px 0 ${verdict.main}` }}>
              <div style={{ display: "inline-block", transformOrigin: "80% 90%", animation: "gavelSwing .6s ease-out" }}><Icon name="hammer" size={36} color="#FCD34D" /></div>
              <div><span style={{ display: "inline-block", fontWeight: 900, fontSize: 24, letterSpacing: "0.06em", color: verdict.text, border: `4px solid ${verdict.text}`, borderRadius: 8, padding: "4px 20px", margin: "6px 0 12px", animation: "stampSlam .5s cubic-bezier(.2,1.4,.6,1)" }}>{item.isCorrect ? "SOLD! ✔" : "REJECTED! ✘"}</span></div>
              <div style={{ fontWeight: 800, fontSize: 16, color: "#FFFFFF" }}>This sentence is {item.isCorrect ? "CORRECT" : "INCORRECT"}</div>
              {item.explanation && <p style={{ color: verdict.soft, fontSize: 15, margin: "6px 0 0", lineHeight: 1.5 }}>{item.explanation}</p>}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8, marginBottom: 14 }}>
              {players.map((p, i) => {
                const m = moves[i], c = m.right ? { main: "#22C55E", bg: "#052E16", text: "#4ADE80" } : { main: "#EF4444", bg: "#450A0A", text: "#F87171" };
                return (
                  <div key={p.name} style={{ position: "relative", overflow: "hidden", background: c.bg, border: `3px solid ${c.main}`, boxShadow: `3px 3px 0 ${c.main}`, borderRadius: 14, padding: "10px 4px", textAlign: "center" }}>
                    {m.right && [0, 1, 2, 3, 4].map(k => <div key={k} style={{ position: "absolute", top: 6, left: `${14 + k * 18}%`, animation: `coinFall .9s ease-in ${k * 0.08}s both` }}><Icon name="coin" size={13} color="#FCD34D" /></div>)}
                    <div style={{ display: "flex", justifyContent: "center", marginBottom: 4 }}>{name(p, i, 26)}</div>
                    <div style={{ fontSize: 13, color: "#E5E7EB" }}>Voted <strong>{m.right === item.isCorrect ? "TRUE" : "FALSE"}</strong></div>
                    <div style={{ fontWeight: 900, fontSize: 22, color: c.text }}>{m.right ? "+" : "-"}{m.bet}</div>
                    {chips(p.bank)}
                  </div>
                );
              })}
            </div>
            {!moves[0].right && bank === LOAN && <p style={{ textAlign: "center", fontSize: 14, margin: "0 0 12px", color: "#FDE68A" }}>You always have at least {LOAN} coins to bet, so keep going.</p>}
            <button type="button" onClick={next} style={bigButton("#F7C948")}><Icon name={last ? "trophy" : "next"} size={18} /> {last ? "See Final Results" : "Next Sentence"}</button>
          </>
        )}
      </div>
    </div>
  );
}

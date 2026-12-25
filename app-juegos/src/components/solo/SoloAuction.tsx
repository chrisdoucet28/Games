import { useState } from "react";
import { pickRivals, type SoloAnswer, type SoloGameProps, type SoloLevel } from "../../lib/soloGames";
import { playSound } from "../../lib/sounds";
import { Icon } from "../shared/Icon";
import { MascotSprite } from "../shared/TeamIcon";
import { bigButton, panel, pill, GOOD, SOLO_INK } from "./soloStyles";

// Sentence Auction for one student: the same 200 coins and the same bets as in class, against two
// computer players. Two differences: "All in" works once (doubling every time would make the scores
// silly), and nobody drops below 25 coins, instead of sitting out a round.
const ROUNDS = 10;
const START = 200;
const LOAN = 25; // the least anyone can have
const BETS = [25, 50, 100];
const RIVAL_ACCURACY: Record<SoloLevel, number> = { easy: 0.5, medium: 0.68, hard: 0.78 };

type Player = { name: string; mascot: string; bank: number };
type Move = { right: boolean; bet: number };

// Never below the smallest bet, or there would be nothing left to play with.
const settle = (bank: number, m: Move) => Math.max(LOAN, m.right ? bank + m.bet : bank - m.bet);
function rivalMove(bank: number, level: SoloLevel): Move {
  const affordable = BETS.filter(b => b <= bank);
  return { right: Math.random() < RIVAL_ACCURACY[level], bet: affordable[Math.floor(Math.random() * affordable.length)] ?? bank };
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

  const item = deck[round];
  const bank = players[0].bank;
  const last = round + 1 >= deck.length;

  const place = () => {
    if (vote === null || bet === null || moves) return;
    const mine: Move = { right: vote === item.isCorrect, bet: bet === "all" ? bank : bet };
    if (bet === "all") setAllInUsed(true);
    const all = [mine, ...players.slice(1).map(p => rivalMove(p.bank, level))];
    playSound(mine.right ? "correct" : "wrong");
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

  const choice = (value: boolean, label: string, icon: "check" | "close", color: string) => {
    const on = vote === value;
    return (
      <button type="button" aria-pressed={on} disabled={!!moves} onClick={() => setVote(value)}
        style={{ flex: "1 1 0", minHeight: 62, borderRadius: 14, border: `3px solid ${on ? "#FFFFFF" : SOLO_INK}`, background: on ? color : "rgba(255,255,255,.12)", color: "#FFFFFF", fontSize: 16, fontWeight: 900, fontFamily: "inherit", cursor: moves ? "default" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
        <Icon name={icon} size={18} /> {label}
      </button>
    );
  };
  const chip = (value: number | "all", label: string, disabled: boolean) => {
    const on = bet === value;
    return (
      <button key={label} type="button" aria-pressed={on} disabled={disabled} onClick={() => setBet(value)}
        style={{ flex: "1 1 64px", minHeight: 50, borderRadius: 12, border: `3px solid ${on ? "#FFFFFF" : SOLO_INK}`, background: disabled ? "#4B5563" : on ? "#D97706" : "#FCD34D", color: disabled ? "#D1D5DB" : on ? "#FFFFFF" : "#451A03", fontSize: 16, fontWeight: 900, fontFamily: "inherit", cursor: disabled ? "not-allowed" : "pointer" }}>
        {label}
      </button>
    );
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 12 }}>
        <span style={pill}>Sentence {round + 1} of {deck.length}</span>
        <span style={{ ...pill, color: "#FCD34D" }}><Icon name="coin" size={14} /> {bank}</span>
      </div>

      <div style={{ background: "#FFFBEB", color: "#1F1300", border: `3px solid ${SOLO_INK}`, borderRadius: 16, boxShadow: `4px 4px 0 ${SOLO_INK}`, padding: "20px 16px", textAlign: "center", fontSize: "clamp(19px,5.2vw,26px)", lineHeight: 1.35, fontWeight: 800, marginBottom: 14 }}>
        {item.sentence}
        {moves && (
          <div style={{ marginTop: 12, fontSize: 15, fontWeight: 900, color: item.isCorrect ? "#15803D" : "#B91C1C" }}>
            {item.isCorrect ? "This sentence is correct" : "This sentence has a mistake"}
          </div>
        )}
      </div>

      {!moves ? (
        <>
          <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
            {choice(true, "Correct", "check", "#15803D")}
            {choice(false, "Has a mistake", "close", "#B91C1C")}
          </div>
          <div style={{ fontWeight: 900, fontSize: 15, marginBottom: 8, color: "#FFFFFF" }}>How sure are you? Choose your bet.</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
            {BETS.map(b => chip(b, String(b), b > bank))}
            {chip("all", "All in", allInUsed)}
          </div>
          <div style={{ fontSize: 13, color: "#DDD6FE", marginBottom: 14 }}>{allInUsed ? "You have used your All in." : "All in bets everything. You can use it once."}</div>
          <button type="button" onClick={place} disabled={vote === null || bet === null} style={bigButton("#FCD34D", "#1F1300", vote === null || bet === null)}>
            <Icon name="gavel" size={18} /> Place my bet
          </button>
        </>
      ) : (
        <>
          <div role="status" style={{ ...panel, background: moves[0].right ? "#14532D" : "#7F1D1D", marginBottom: 12, color: "#FFFFFF" }}>
            <div style={{ fontWeight: 900, fontSize: 18 }}>{moves[0].right ? `Right! You win ${moves[0].bet} coins.` : `Not this time. You lose ${moves[0].bet} coins.`}</div>
            {item.explanation && <div style={{ fontSize: 15, lineHeight: 1.45, marginTop: 6 }}>{item.explanation}</div>}
            {!moves[0].right && bank === LOAN && <div style={{ fontSize: 14, marginTop: 6, color: "#FDE68A" }}>You always have at least {LOAN} coins to bet, so keep going.</div>}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 14 }}>
            {players.map((p, i) => ({ p, m: moves[i], i })).sort((a, b) => b.p.bank - a.p.bank).map(({ p, m, i }) => (
              <div key={p.name} style={{ display: "flex", alignItems: "center", gap: 10, background: i === 0 ? "rgba(252,211,77,.22)" : "rgba(255,255,255,.08)", border: `2px solid ${i === 0 ? "#FCD34D" : SOLO_INK}`, borderRadius: 12, padding: "6px 12px", color: "#FFFFFF", fontWeight: 800, fontSize: 15 }}>
                <MascotSprite mascot={p.mascot} fallback={null} size={28} />
                <span style={{ flex: 1 }}>{p.name}</span>
                <span style={{ color: m.right ? "#86EFAC" : "#FCA5A5" }}>{m.right ? "+" : "-"}{m.bet}</span>
                <span style={{ minWidth: 48, textAlign: "right" }}>{p.bank}</span>
              </div>
            ))}
          </div>
          <button type="button" onClick={next} style={bigButton(last ? GOOD : "#FCD34D", "#1F1300")}>{last ? "See the result" : "Next sentence"} <Icon name="next" size={16} /></button>
        </>
      )}
    </div>
  );
}

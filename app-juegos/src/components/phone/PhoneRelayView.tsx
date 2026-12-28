import type { RelayStatePayload, RelayActionPayload } from "../../lib/liveSession";
import { RelayAnswer, RelayIdeas, RelayTopic, RelayWordBank } from "../shared/RelayHelp";
import { RelayJudge } from "../shared/RelayJudge";
import { guessPoints, QUESTIONS_PER_PERSON } from "../../lib/relay";
import { TeamIcon } from "../shared/TeamIcon";
import { RELAY_QUESTION_STARTERS } from "../../data/constants";

type Props = {
  state: RelayStatePayload;
  teamId: string | number;
  deviceId: string;
  onAction: (payload: RelayActionPayload) => void;
};

// Screen-authoritative, like PhoneBountyBoardView — this view never runs any game logic of its own,
// it renders whatever the screen's latest broadcast says and forwards taps back as one-shot
// actions. Each phone is one PERSON: the asker sees no word at all (they have to ask questions to
// find it out), everyone else connected (wordVisibleDeviceIds) sees the word, and the narrower
// "answerer" subset (answererDeviceIds) also holds the controls — a rival team can watch along
// without being the one who decides whether THIS team's guess counts. Which role a phone has is
// decided entirely by the screen — this file only compares those ids against its own deviceId.
export function PhoneRelayView({ state, teamId, deviceId, onAction }: Props) {
  const team = state.roster.find(t => t.id === teamId);
  const teamKey = String(teamId);

  const wrapStyle: React.CSSProperties = {
    minHeight: "100vh", padding: "20px 18px", fontFamily: "'Segoe UI',system-ui,sans-serif", color: "white",
    background: "radial-gradient(ellipse at 50% 105%,#0D9488 0%,#134E4A 45%,#042F2E 100%)",
  };
  const bigButton = (bg: string): React.CSSProperties => ({
    background: bg, color: "white", border: "none", borderRadius: "14px", padding: "18px", fontSize: "18px",
    fontWeight: "900", cursor: "pointer", width: "100%",
  });

  if (state.phase === "final") {
    return (
      <div style={{ ...wrapStyle, textAlign: "center", display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <div style={{ fontSize: "44px", marginBottom: "10px" }}>🏁</div>
        <div style={{ fontWeight: "900", fontSize: "20px", color: "#5EEAD4" }}>That's a wrap!</div>
        <div style={{ color: "#99F6E4", fontSize: "14px", marginTop: "8px" }}>Check the big screen for final results.</div>
      </div>
    );
  }

  if (state.playStyle === "together") return <TogetherView state={state} teamId={teamId} deviceId={deviceId} onAction={onAction} />;

  const amActiveTeam = state.activeTeamId === teamId;
  const iAmAsker = state.askerDeviceId === deviceId;
  const iAmAnswerer = state.answererDeviceIds.includes(deviceId);
  const canSeeWord = state.wordVisibleDeviceIds.includes(deviceId);
  const activeTeam = state.roster.find(t => t.id === state.activeTeamId);
  const queue = state.askerQueueByTeam[teamKey] ?? [];
  const placeInLine = queue.indexOf(deviceId);
  const questionsLeft = state.questionsLeftByTeam[teamKey] ?? 0;
  // Stamped with the turn sequence this phone is currently showing, so the screen can drop a
  // duplicate or out-of-date tap — see RelayActionPayload.seq.
  const send = (action: RelayActionPayload["action"], text?: string) => onAction({ teamId, deviceId, action, text, seq: state.turnSeq });
  // Points when the screen sends them, words for a screen still on an older build.
  const scoreLabel = (key: string) => state.pointsByTeam ? `${state.pointsByTeam[key] ?? 0} pts` : `${state.wordsByTeam[key] ?? 0} words`;
  const outOfQuestions = state.revealKind === "outOfQuestions";
  const teamFinished = state.revealTeamFinished === true;

  const header = (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "14px" }}>
      <span style={{ fontWeight: "900", fontSize: "15px" }}><TeamIcon team={team} /> {team?.name}</span>
      <span style={{ fontSize: "13px", fontWeight: "800", color: "#5EEAD4" }}>{scoreLabel(teamKey)} · {questionsLeft} questions left</span>
    </div>
  );

  const scoreboard = (
    <div style={{ display: "flex", flexDirection: "column", gap: "6px", maxWidth: "300px", margin: "18px auto 0" }}>
      {state.roster.map(t => (
        <div key={t.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: t.id === state.activeTeamId ? "rgba(94,234,212,0.15)" : "rgba(255,255,255,0.06)", border: `1.5px solid ${t.id === state.activeTeamId ? "#5EEAD4" : "rgba(255,255,255,0.15)"}`, borderRadius: "10px", padding: "8px 12px" }}>
          <span style={{ fontSize: "13px", fontWeight: "700" }}><TeamIcon team={t} /> {t.name}</span>
          <span style={{ fontSize: "13px", fontWeight: "800", color: "#5EEAD4" }}>{scoreLabel(String(t.id))}</span>
        </div>
      ))}
    </div>
  );

  // A phone from another team can still be an answerer — when the asking team has no other phone
  // of its own, the screen pulls everyone else's phones in so the game never stalls.
  const answeringForOtherTeam = !amActiveTeam && iAmAnswerer;

  // Someone else's turn — no controls, but still worth watching: if this phone can see the word
  // (any connected phone except the asker), show it so a waiting team has something to look at
  // instead of a blank "it's not your turn" screen.
  if (!amActiveTeam && !iAmAnswerer) {
    const justRevealed = state.phase === "reveal";
    return (
      <div style={{ ...wrapStyle, textAlign: "center" }}>
        {header}
        <div style={{ fontSize: "36px", marginBottom: "8px" }}>{justRevealed ? (outOfQuestions ? "⏱️" : "🎉") : "👀"}</div>
        <div style={{ fontWeight: "800", fontSize: "16px", color: "#5EEAD4", marginBottom: canSeeWord ? "14px" : "0" }}>
          {activeTeam
            ? (justRevealed
                ? `${activeTeam.name} ${outOfQuestions ? "ran out of questions" : "guessed their word"}${teamFinished ? " — and they're finished!" : "!"}`
                : `${activeTeam.name} is asking questions…`)
            : "Get ready — waiting for the game to start…"}
        </div>
        {canSeeWord && (
          <div style={{ background: "linear-gradient(160deg,#022C22,#031F19)", border: "3px solid #14B8A655", borderRadius: "18px", padding: "16px 10px", marginBottom: "14px" }}>
            <div style={{ color: "#5EEAD4", fontWeight: "800", fontSize: "11px", textTransform: "uppercase", marginBottom: "8px" }}>
              {justRevealed ? "The word was" : `${activeTeam?.name ?? "Their"}'s word`}
            </div>
            <div style={{ color: "#F0FDFA", fontWeight: "900", fontSize: "clamp(22px,7vw,32px)", overflowWrap: "anywhere" }}>{state.currentWord}</div>
          </div>
        )}
        {scoreboard}
      </div>
    );
  }

  // The word just got guessed (or the asker ran out of questions) — the whole team sees it. The
  // asker slot has already moved on, so whoever is now the asker is told they're next — unless that
  // was the team's last person, in which case the whole team is finished and just sits down.
  if (state.phase === "reveal") {
    const who = answeringForOtherTeam ? (activeTeam?.name ?? "A team") : "Your team";
    return (
      <div style={wrapStyle}>
        {header}
        <div style={{ textAlign: "center", background: "linear-gradient(160deg,#022C22,#031F19)", border: `4px solid ${outOfQuestions ? "#F59E0B" : "#22C55E"}`, borderRadius: "22px", padding: "22px 16px", marginBottom: "16px" }}>
          <div style={{ fontSize: "34px", marginBottom: "6px" }}>{outOfQuestions ? "⏱️" : "🎉"}</div>
          <div style={{ color: "#5EEAD4", fontWeight: "800", fontSize: "12px", textTransform: "uppercase", marginBottom: "8px" }}>
            {outOfQuestions ? `${who} ran out of questions — the word was:` : `${who} guessed it!${state.revealPoints ? ` +${state.revealPoints}` : ""}`}
          </div>
          <div style={{ fontWeight: "900", fontSize: "clamp(26px,8vw,40px)", color: "#F0FDFA", overflowWrap: "anywhere" }}>{state.currentWord}</div>
          <div style={{ marginTop: "12px", fontSize: "14px", fontWeight: "800", color: "#99F6E4" }}>
            {teamFinished
              ? (state.allTeamsFinished ? "That was the last turn — every team is finished!" : "Your team is finished! Everyone sit down and wait for the other teams.")
              : iAmAsker ? "You're up next — get ready to ask!"
              : answeringForOtherTeam ? (state.revealStartsNewRound ? "They're going again with a new word next turn." : "They swap in someone new next turn.")
              : (state.revealStartsNewRound ? "Round complete — your team goes again with a new word!" : "Time to swap — a teammate takes over!")}
          </div>
        </div>
        {iAmAnswerer && <button onClick={() => send("next")} style={bigButton("linear-gradient(135deg,#0D9488,#14B8A6)")}>Next team →</button>}
      </div>
    );
  }

  // Between turns (only happens when a team plays without phones, or right after a resume) — the
  // word isn't live yet, so nothing to hold or press.
  if (state.phase === "ready") {
    return (
      <div style={{ ...wrapStyle, textAlign: "center" }}>
        {header}
        <div style={{ fontSize: "36px", marginBottom: "8px" }}>🙋</div>
        <div style={{ fontWeight: "800", fontSize: "16px", color: "#5EEAD4" }}>
          {iAmAsker ? "You're up next — get ready to ask!" : "Get ready — your team's asker is stepping up."}
        </div>
      </div>
    );
  }

  // Their team's turn, and they're the one asking. They can't see the big screen either way
  // (facing away from it in person, or playing phone-only) — so the word pool and question
  // starters it shows to fill the empty space while they're asking go here too, since nothing
  // about either one gives away the live word (see liveSession.ts's wordPool).
  if (iAmAsker) {
    return (
      <div style={{ ...wrapStyle, textAlign: "center" }}>
        {header}
        <div style={{ background: "linear-gradient(160deg,#022C22,#031F19)", border: "4px solid #0D9488", borderRadius: "22px", padding: "28px 16px", marginBottom: "16px", boxShadow: "0 0 30px rgba(13,148,136,0.35)" }}>
          <div style={{ fontSize: "44px", marginBottom: "8px" }}>🙋</div>
          <div style={{ fontWeight: "900", fontSize: "22px", color: "#5EEAD4", marginBottom: "10px" }}>You're up!</div>
          <div style={{ fontSize: "15px", lineHeight: 1.6, color: "#CCFBF1", fontWeight: "600" }}>
            {state.isSolo
              ? <>Ask <strong>one yes/no question</strong> about your word. Then you can <strong>guess once</strong>. Naming a word is a guess.</>
              : <>Go to the front and ask <strong>one yes/no question</strong> about your team's word. Then you can <strong>guess once</strong>. Naming a word is a guess.</>}
          </div>
        </div>
        <div style={{ fontSize: "13px", fontWeight: "700", color: "#99F6E4", marginBottom: "20px" }}>
          {state.isSolo ? "The teacher knows the word, answers yes or no, and presses the buttons." : "Someone who knows the word answers yes or no and presses the buttons."}
        </div>
        <div style={{ marginBottom: "18px" }}>
          <RelayTopic name={state.topic} />
          <RelayIdeas help={state.help} onPick={q => send("idea", q ?? "")} />
        </div>
        {state.wordPool.length > 0 && (
          <div style={{ textAlign: "left" }}>
            <div style={{ fontSize: "11px", fontWeight: "800", color: "#5EEAD499", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px", textAlign: "center" }}>Possible words</div>
            <div style={{ marginBottom: "18px" }}>
              <RelayWordBank words={state.wordPool} crossed={state.help?.crossed} onToggle={state.help ? w => send("cross", w) : undefined} />
            </div>
            <div style={{ fontSize: "11px", fontWeight: "800", color: "#5EEAD499", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px", textAlign: "center" }}>Question starters</div>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              {RELAY_QUESTION_STARTERS.map(q => (
                <div key={q} style={{ background: "rgba(20,184,166,0.1)", color: "#CCFBF1", border: "1px solid #14B8A640", borderRadius: "8px", padding: "6px 10px", fontSize: "13px", fontWeight: "700", textAlign: "center" }}>{q}</div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Their team's turn, and they hold the word.
  if (iAmAnswerer) {
    const turnLeft = state.questionsLeftByTeam[String(state.activeTeamId)] ?? QUESTIONS_PER_PERSON;
    return (
      <div style={wrapStyle}>
        {header}
        <div style={{ textAlign: "center", fontSize: "12px", color: "#99F6E4", fontWeight: "700", marginBottom: "10px" }}>
          {answeringForOtherTeam
            ? `${activeTeam?.name ?? "The asking team"} has no other phone, so you answer. Don't say the word!`
            : "Say yes or no. Don't say the word!"}
        </div>
        <div style={{ background: "linear-gradient(160deg,#022C22,#031F19)", border: "4px solid #0D9488", borderRadius: "22px", padding: "22px 16px", textAlign: "center", marginBottom: "16px", boxShadow: "0 0 30px rgba(13,148,136,0.35)" }}>
          <div style={{ color: "#5EEAD4", fontWeight: "800", fontSize: "12px", textTransform: "uppercase", marginBottom: "10px" }}>The word is</div>
          <div style={{ background: "rgba(0,0,0,0.4)", borderRadius: "16px", border: "3px solid #14B8A655", padding: "20px 10px", color: "#F0FDFA", fontWeight: "900", fontSize: "clamp(28px,9vw,44px)", lineHeight: 1.1, minHeight: "80px", display: "flex", alignItems: "center", justifyContent: "center", overflowWrap: "anywhere" }}>
            {state.currentWord}
          </div>
        </div>
        <RelayTopic name={state.topic} />
        <RelayAnswer help={state.help} />
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <RelayJudge
            key={state.turnSeq} points={guessPoints(QUESTIONS_PER_PERSON - turnLeft + 1, QUESTIONS_PER_PERSON)}
            onRight={() => send("guessed")} onWrong={() => send("missed")}
          />
          <button onClick={() => send("changeWord")} style={{ background: "none", border: "none", color: "#99F6E499", fontSize: "12px", fontWeight: "700", cursor: "pointer", textDecoration: "underline" }}>Change this word</button>
        </div>
      </div>
    );
  }

  // On the asking team, but neither asker nor answerer (e.g. a spectating teammate when another
  // team's phones were pulled in as answerers) — follow along, seeing the word same as anyone else.
  return (
    <div style={{ ...wrapStyle, textAlign: "center" }}>
      {header}
      <div style={{ fontSize: "36px", marginBottom: "8px" }}>📣</div>
      <div style={{ fontWeight: "800", fontSize: "16px", color: "#5EEAD4", marginBottom: canSeeWord ? "14px" : "0" }}>Your team is asking questions!</div>
      {canSeeWord && (
        <div style={{ background: "linear-gradient(160deg,#022C22,#031F19)", border: "3px solid #14B8A655", borderRadius: "18px", padding: "16px 10px", marginBottom: "14px" }}>
          <div style={{ color: "#5EEAD4", fontWeight: "800", fontSize: "11px", textTransform: "uppercase", marginBottom: "8px" }}>The word is</div>
          <div style={{ color: "#F0FDFA", fontWeight: "900", fontSize: "clamp(22px,7vw,32px)", overflowWrap: "anywhere" }}>{state.currentWord}</div>
        </div>
      )}
      {placeInLine > 0 && <div style={{ marginTop: "8px", fontSize: "14px", fontWeight: "700", color: "#99F6E4" }}>You're #{placeInLine + 1} in line to ask.</div>}
      {scoreboard}
    </div>
  );
}

// "All at once" (state.playStyle === "together"): every team plays its own word at the same time,
// so this phone only ever cares about its OWN team's slice (state.byTeam[teamId]) — never another
// team's word or controls. Asker: no word, the pool + question starters. Every teammate: the word
// and the buttons (the screen ignores the asker's taps, see RelayGame.tsx). Reveal: the whole team
// sees the word, and any of them can tap on to the next word.
function TogetherView({ state, teamId, deviceId, onAction }: Props) {
  const team = state.roster.find(t => t.id === teamId);
  const teamKey = String(teamId);
  const mine = state.byTeam?.[teamKey];
  // Stamped with this team's current turn sequence, so the screen can drop a duplicate or
  // out-of-date tap — see RelayActionPayload.seq.
  const send = (action: RelayActionPayload["action"], text?: string) => onAction({ teamId, deviceId, action, text, seq: mine?.seq });
  const points = state.pointsByTeam?.[teamKey] ?? 0;

  const wrapStyle: React.CSSProperties = {
    minHeight: "100vh", padding: "20px 18px", fontFamily: "'Segoe UI',system-ui,sans-serif", color: "white",
    background: "radial-gradient(ellipse at 50% 105%,#0D9488 0%,#134E4A 45%,#042F2E 100%)",
  };
  const bigButton = (bg: string): React.CSSProperties => ({
    background: bg, color: "white", border: "none", borderRadius: "14px", padding: "18px", fontSize: "18px",
    fontWeight: "900", cursor: "pointer", width: "100%",
  });
  const header = (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "14px" }}>
      <span style={{ fontWeight: "900", fontSize: "15px" }}><TeamIcon team={team} /> {team?.name}</span>
      <span style={{ fontSize: "13px", fontWeight: "800", color: "#5EEAD4" }}>
        {points} pts{mine && mine.phase === "asking" ? ` · Q${mine.questionNumber} of ${mine.questionBudget}` : ""}
      </span>
    </div>
  );
  const scoreboard = (
    <div style={{ display: "flex", flexDirection: "column", gap: "6px", maxWidth: "300px", margin: "18px auto 0" }}>
      {state.roster.map(t => (
        <div key={t.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: t.id === teamId ? "rgba(94,234,212,0.15)" : "rgba(255,255,255,0.06)", border: `1.5px solid ${t.id === teamId ? "#5EEAD4" : "rgba(255,255,255,0.15)"}`, borderRadius: "10px", padding: "8px 12px" }}>
          <span style={{ fontSize: "13px", fontWeight: "700" }}><TeamIcon team={t} /> {t.name}</span>
          <span style={{ fontSize: "13px", fontWeight: "800", color: "#5EEAD4" }}>{state.pointsByTeam?.[String(t.id)] ?? 0} pts</span>
        </div>
      ))}
    </div>
  );

  // Lobby, or a screen that hasn't sent this team's slice yet.
  if (state.phase === "lobby" || !mine) {
    return (
      <div style={{ ...wrapStyle, textAlign: "center" }}>
        {header}
        <div style={{ fontSize: "36px", marginBottom: "8px" }}>⚡</div>
        <div style={{ fontWeight: "800", fontSize: "16px", color: "#5EEAD4" }}>Get ready — every team plays at the same time! Huddle up with your team.</div>
      </div>
    );
  }

  if (mine.phase === "done") {
    return (
      <div style={{ ...wrapStyle, textAlign: "center" }}>
        {header}
        <div style={{ fontSize: "40px", marginBottom: "8px" }}>✅</div>
        <div style={{ fontWeight: "900", fontSize: "18px", color: "#5EEAD4" }}>Your team is finished!</div>
        <div style={{ color: "#99F6E4", fontSize: "14px", fontWeight: "600", marginTop: "6px" }}>Sit down and wait while the other teams finish.</div>
        {scoreboard}
      </div>
    );
  }

  if (mine.phase === "reveal") {
    const out = mine.revealKind === "outOfQuestions";
    const iAmNextAsker = mine.askerDeviceId === deviceId;
    return (
      <div style={wrapStyle}>
        {header}
        <div style={{ textAlign: "center", background: "linear-gradient(160deg,#022C22,#031F19)", border: `4px solid ${out ? "#F59E0B" : "#22C55E"}`, borderRadius: "22px", padding: "22px 16px", marginBottom: "16px" }}>
          <div style={{ fontSize: "34px", marginBottom: "6px" }}>{out ? "⏱️" : "🎉"}</div>
          <div style={{ color: "#5EEAD4", fontWeight: "800", fontSize: "12px", textTransform: "uppercase", marginBottom: "8px" }}>
            {out ? "Out of questions — the word was:" : `You guessed it!${mine.revealPoints ? ` +${mine.revealPoints}` : ""}`}
          </div>
          <div style={{ fontWeight: "900", fontSize: "clamp(26px,8vw,40px)", color: "#F0FDFA", overflowWrap: "anywhere" }}>{mine.word}</div>
          <div style={{ marginTop: "12px", fontSize: "14px", fontWeight: "800", color: "#99F6E4" }}>
            {mine.revealTeamFinished
              ? "That was your team's last word!"
              : iAmNextAsker ? "You're asking next — get ready!"
              : mine.revealStartsNewRound ? "Round complete — a new word for the next round!" : "Time to swap — a teammate asks next!"}
          </div>
        </div>
        <button onClick={() => send("next")} style={bigButton("linear-gradient(135deg,#0D9488,#14B8A6)")}>
          {mine.revealTeamFinished ? "Finish ✓" : "Next word →"}
        </button>
      </div>
    );
  }

  // Asking — this phone's person is the asker: no word, just the pool and question starters.
  if (mine.askerDeviceId === deviceId) {
    return (
      <div style={{ ...wrapStyle, textAlign: "center" }}>
        {header}
        <div style={{ background: "linear-gradient(160deg,#022C22,#031F19)", border: "4px solid #0D9488", borderRadius: "22px", padding: "24px 16px", marginBottom: "16px", boxShadow: "0 0 30px rgba(13,148,136,0.35)" }}>
          <div style={{ fontSize: "44px", marginBottom: "8px" }}>🙋</div>
          <div style={{ fontWeight: "900", fontSize: "22px", color: "#5EEAD4", marginBottom: "10px" }}>You're asking!</div>
          <div style={{ fontSize: "15px", lineHeight: 1.6, color: "#CCFBF1", fontWeight: "600" }}>
            Ask your team <strong>one yes/no question</strong>. Then you can <strong>guess once</strong>. Naming a word is a guess. Your team presses the buttons, so don't look at their phones!
          </div>
        </div>
        <div style={{ marginBottom: "18px" }}>
          <RelayTopic name={mine.topic} />
          <RelayIdeas help={mine.help} onPick={q => send("idea", q ?? "")} />
        </div>
        {state.wordPool.length > 0 && (
          <div style={{ textAlign: "left" }}>
            <div style={{ fontSize: "11px", fontWeight: "800", color: "#5EEAD499", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px", textAlign: "center" }}>Possible words</div>
            <div style={{ marginBottom: "18px" }}>
              <RelayWordBank words={mine.wordPool ?? state.wordPool} crossed={mine.help?.crossed} onToggle={mine.help ? w => send("cross", w) : undefined} />
            </div>
            <div style={{ fontSize: "11px", fontWeight: "800", color: "#5EEAD499", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px", textAlign: "center" }}>Question starters</div>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              {RELAY_QUESTION_STARTERS.map(q => (
                <div key={q} style={{ background: "rgba(20,184,166,0.1)", color: "#CCFBF1", border: "1px solid #14B8A640", borderRadius: "8px", padding: "6px 10px", fontSize: "13px", fontWeight: "700", textAlign: "center" }}>{q}</div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Asking — a teammate who holds the word and the buttons.
  return (
    <div style={wrapStyle}>
      {header}
      <div style={{ textAlign: "center", fontSize: "12px", color: "#99F6E4", fontWeight: "700", marginBottom: "10px" }}>
        Say yes or no. Don't say the word!
      </div>
      <div style={{ background: "linear-gradient(160deg,#022C22,#031F19)", border: "4px solid #0D9488", borderRadius: "22px", padding: "22px 16px", textAlign: "center", marginBottom: "16px", boxShadow: "0 0 30px rgba(13,148,136,0.35)" }}>
        <div style={{ color: "#5EEAD4", fontWeight: "800", fontSize: "12px", textTransform: "uppercase", marginBottom: "10px" }}>Your team's word</div>
        <div style={{ background: "rgba(0,0,0,0.4)", borderRadius: "16px", border: "3px solid #14B8A655", padding: "20px 10px", color: "#F0FDFA", fontWeight: "900", fontSize: "clamp(28px,9vw,44px)", lineHeight: 1.1, minHeight: "80px", display: "flex", alignItems: "center", justifyContent: "center", overflowWrap: "anywhere" }}>{mine.word}</div>
      </div>
      <RelayTopic name={mine.topic} />
      <RelayAnswer help={mine.help} />
      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        <RelayJudge
          key={mine.seq} points={mine.pointsIfGuessedNow}
          onRight={() => send("guessed")} onWrong={() => send("missed")}
        />
        <button onClick={() => send("changeWord")} style={{ background: "none", border: "none", color: "#99F6E499", fontSize: "12px", fontWeight: "700", cursor: "pointer", textDecoration: "underline" }}>Change this word</button>
      </div>
      {scoreboard}
    </div>
  );
}

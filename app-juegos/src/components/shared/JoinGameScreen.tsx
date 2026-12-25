import { useEffect, useState } from "react";
import { cleanCode, gameJoinUrl, CLASS_CODE_LENGTH, GAME_CODE_LENGTH } from "../../lib/gameCode";
import { Icon } from "./Icon";

// /join: where a student types the game code from the teacher's screen when they can't scan it. No
// account and no database here: ClassJoinScreen says so if no game is running with that code. Same fixed
// sky/navy/amber palette as the other student pages.
const INK = "#0C1E3D";
const SKY = "#0369A1";

export function JoinGameScreen() {
  const [code, setCode] = useState("");
  const [error, setError] = useState<"length" | "class" | null>(null);
  useEffect(() => { document.title = "Join a Game | ClassCade"; }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length === GAME_CODE_LENGTH) window.location.assign(gameJoinUrl(code));
    else setError(code.length === CLASS_CODE_LENGTH ? "class" : "length");
  };

  return (
    <div style={{ minHeight: "100vh", background: "#F0F9FF", fontFamily: "'Segoe UI',system-ui,sans-serif", color: INK, colorScheme: "light" }}>
      <div style={{ background: "linear-gradient(160deg,#0C1E3D 0%,#0369A1 45%,#0EA5E9 100%)", padding: "36px 20px 70px", textAlign: "center" }}>
        <Icon name="phone" size={38} color="#FCD34D" />
        <h1 style={{ color: "#FFFFFF", fontSize: "30px", fontWeight: 900, margin: "8px 0 0" }}>Join a game</h1>
        <p style={{ color: "#BAE6FD", fontSize: "15px", lineHeight: 1.5, margin: "10px auto 0", maxWidth: "360px" }}>
          Type the game code on your teacher's screen. You don't need an account.
        </p>
      </div>
      <div style={{ maxWidth: "420px", margin: "-44px auto 0", padding: "0 16px 56px" }}>
        <form onSubmit={submit} style={{ background: "#FFFFFF", border: `3px solid ${INK}`, borderRadius: "20px", boxShadow: `5px 5px 0 ${INK}`, padding: "20px" }}>
          <label htmlFor="game-code" style={{ display: "block", fontSize: "14px", fontWeight: 800, marginBottom: "6px" }}>Game code</label>
          <input
            id="game-code" autoFocus value={code} onChange={e => { setCode(cleanCode(e.target.value).slice(0, CLASS_CODE_LENGTH)); setError(null); }}
            autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false}
            style={{ width: "100%", boxSizing: "border-box", border: "3px solid #BAE6FD", borderRadius: "14px", padding: "14px", fontSize: "30px", fontWeight: 900, letterSpacing: "0.2em", textAlign: "center", color: INK, background: "#FFFFFF", fontFamily: "'Consolas','Courier New',monospace" }}
          />
          {error && (
            <div role="alert" style={{ marginTop: "12px", background: "#FEF3C7", color: "#92400E", borderRadius: "12px", padding: "10px 12px", fontSize: "14px", lineHeight: 1.45 }}>
              {error === "class"
                ? <>A game code has {GAME_CODE_LENGTH} letters and numbers. Yours has {CLASS_CODE_LENGTH}, so it may be a class code. <a href={`/?joinClass=${code}`} style={{ color: SKY, fontWeight: 800 }}>Join a class with it</a></>
                : `A game code has ${GAME_CODE_LENGTH} letters and numbers. Check your teacher's screen.`}
            </div>
          )}
          <button type="submit" disabled={!code} style={{ marginTop: "14px", width: "100%", minHeight: "56px", borderRadius: "16px", border: `3px solid ${INK}`, background: code ? "linear-gradient(135deg,#F59E0B,#D97706)" : "#D1D5DB", color: "#FFFFFF", fontSize: "18px", fontWeight: 900, cursor: code ? "pointer" : "not-allowed", fontFamily: "inherit" }}>
            Join
          </button>
        </form>
        <p style={{ textAlign: "center", marginTop: "22px" }}>
          <a href="/students" style={{ color: SKY, fontWeight: 800, fontSize: "14px" }}>Go to the student page</a>
        </p>
      </div>
    </div>
  );
}

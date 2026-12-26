// The look of Hot Seat, shared by the classroom game and the solo version.
const EMBERS = Array.from({ length: 16 }, (_, i) => ({
  left: (i * 41) % 100,
  size: 4 + (i % 4) * 3,
  dur: 3 + (i % 5),
  delay: (i % 8) * 0.4,
}));

export function HotSeatStyles() {
  return (
    <style>{`
    @keyframes hsEmberRise{0%{transform:translateY(0) scale(1);opacity:0}15%{opacity:0.9}100%{transform:translateY(-280px) scale(0.4);opacity:0}}
    @keyframes hsLavaGlow{0%,100%{opacity:0.5}50%{opacity:0.85}}
    @keyframes hsPulseDanger{0%,100%{box-shadow:0 0 0px rgba(239,68,68,0)}50%{box-shadow:0 0 24px rgba(239,68,68,0.85)}}
    .hs-btn:hover:not(:disabled){filter:brightness(1.12)}
    .hs-btn:active:not(:disabled){transform:translate(4px,4px) !important;box-shadow:0 0 0 #1A1A2E !important}
  `}</style>
  );
}

export function EmberField() {
  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" }}>
      {EMBERS.map((e, i) => (
        <div key={i} style={{
          position: "absolute", left: `${e.left}%`, bottom: "-10px", width: `${e.size}px`, height: `${e.size}px`,
          borderRadius: "50%", background: "radial-gradient(circle,#FDE68A,#F97316 60%,transparent 100%)",
          animation: `hsEmberRise ${e.dur}s ease-in infinite ${e.delay}s`,
        }} />
      ))}
    </div>
  );
}

export function LavaGlow() {
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "150px", pointerEvents: "none", background: "radial-gradient(ellipse at 50% 100%,rgba(249,115,22,0.55),transparent 70%)", animation: "hsLavaGlow 3.2s ease-in-out infinite" }} />
  );
}

// The round clock: green, then amber, then red and pulsing for the last ten seconds.
export function HotSeatClock({ timeLeft, total, size = 78 }: { timeLeft: number; total: number; size?: number }) {
  const color = timeLeft > 45 ? "#22C55E" : timeLeft > 20 ? "#F59E0B" : "#EF4444";
  const around = 2 * Math.PI * 32;
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0, borderRadius: "50%", animation: timeLeft <= 10 ? "hsPulseDanger 0.8s ease-in-out infinite" : "none" }}>
      <svg width={size} height={size} viewBox="0 0 78 78" style={{ transform: "rotate(-90deg)" }}>
        <circle cx="39" cy="39" r="32" fill="none" stroke="#1C0701" strokeWidth="7" />
        <circle cx="39" cy="39" r="32" fill="none" stroke={color} strokeWidth="7" strokeDasharray={around} strokeDashoffset={around * (1 - timeLeft / total)} strokeLinecap="round" style={{ transition: "stroke-dashoffset 1s linear, stroke 0.3s" }} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: size > 60 ? 20 : 17, color }}>{timeLeft}</div>
    </div>
  );
}

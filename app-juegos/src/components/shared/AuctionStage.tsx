import { Icon, type IconName } from "./Icon";
import { MascotIcon } from "./MascotArt";
import { MASCOT_ICON_BY_EMOJI } from "./TeamIcon";

// Sentence Auction's stage, chips and animations, shared by the classroom game and the solo one.
const AMBIENT_BITS = Array.from({ length: 14 }, (_, i) => ({
  left: (i * 41) % 100,
  top: (i * 29) % 100,
  size: 10 + (i % 3) * 5,
  dur: 5 + (i % 5),
  delay: (i % 6) * 0.6,
  iconName: (["sparkle", "coin", "wallet", "star"] as const satisfies readonly IconName[])[i % 4],
}));

export function AuctionStyles() {
  return (
  <style>{`
    @keyframes auctionDrift{0%{transform:translateY(0) rotate(0deg);opacity:0.15}50%{opacity:0.4}100%{transform:translateY(-30px) rotate(20deg);opacity:0.15}}
    @keyframes spotlightPulse{0%,100%{opacity:0.55}50%{opacity:0.85}}
    @keyframes gavelSwing{0%{transform:rotate(-50deg)}45%{transform:rotate(18deg)}62%{transform:rotate(-8deg)}80%{transform:rotate(4deg)}100%{transform:rotate(0deg)}}
    @keyframes stampSlam{0%{transform:scale(2.6) rotate(-14deg);opacity:0}45%{transform:scale(0.9) rotate(-8deg);opacity:1}65%{transform:scale(1.1) rotate(-9deg)}100%{transform:scale(1) rotate(-7deg);opacity:1}}
    @keyframes chipShimmer{0%,100%{filter:brightness(1)}50%{filter:brightness(1.3)}}
    @keyframes coinFall{0%{transform:translateY(-6px) rotate(0deg);opacity:1}100%{transform:translateY(64px) rotate(200deg);opacity:0}}
    @keyframes ribbonPop{0%{transform:rotate(35deg) scale(0)}70%{transform:rotate(35deg) scale(1.15)}100%{transform:rotate(35deg) scale(1)}}
    @keyframes cardIn{0%{opacity:0;transform:translateY(10px) scale(0.96)}100%{opacity:1;transform:translateY(0) scale(1)}}
    .auction-btn:hover:not(:disabled){filter:brightness(1.08)}
    .auction-btn:active:not(:disabled){transform:translate(4px,4px) !important;box-shadow:0 0 0 #1A1A2E !important}
    .auction-allin:hover{box-shadow:0 0 14px #F9731688}
  `}</style>
  );
}

export function AmbientBackdrop() {
  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" }}>
      {AMBIENT_BITS.map((b, i) => (
        <div key={i} style={{
          position: "absolute", left: `${b.left}%`, top: `${b.top}%`, color: "#FCD34D", opacity: 0.55,
          animation: `auctionDrift ${b.dur}s ease-in-out infinite ${b.delay}s`,
        }}><Icon name={b.iconName} size={b.size} /></div>
      ))}
    </div>
  );
}

export function MascotAvatar({ mascot, color, size = 30 }: { mascot?: string | null; color: string; size?: number }) {
  const iconName = mascot ? MASCOT_ICON_BY_EMOJI[mascot] : undefined;
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
      width: `${size}px`, height: `${size}px`, borderRadius: "50%",
      background: `radial-gradient(circle at 35% 30%, ${color}66, #1E1033)`,
      border: `2px solid ${color}`,
      boxShadow: `0 0 8px ${color}77`,
    }}>{iconName && <MascotIcon name={iconName} size={Math.round(size * 0.8)} />}</span>
  );
}

export function ChipStack({ amount, max = 200 }: { amount: number; max?: number }) {
  const chipCount = amount <= 0 ? 0 : Math.min(6, Math.max(1, Math.ceil((amount / max) * 6)));
  return (
    <div style={{ display: "flex", alignItems: "center" }}>
      {Array.from({ length: chipCount }).map((_, i) => (
        <div key={i} style={{
          width: "15px", height: "15px", borderRadius: "50%",
          background: "radial-gradient(circle at 35% 30%, #FDE68A, #D97706 70%, #92400E)",
          border: "1.5px solid #FCD34D", marginLeft: i === 0 ? 0 : "-7px", flexShrink: 0,
          boxShadow: "0 1px 2px rgba(0,0,0,0.5)", animation: `chipShimmer 2.2s ease-in-out infinite ${i * 0.15}s`,
        }} />
      ))}
    </div>
  );
}

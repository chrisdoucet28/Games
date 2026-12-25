import { useMemo, type ReactNode } from "react";
import { computeTrackPositions, TOTAL, type FxRing, type TrackSpace, type ZoneDef } from "../../lib/raceTrack";
import { Icon, type IconName } from "./Icon";

// Race Track's board, dice and animations, shared by the classroom game and the solo one.
const DICE_PIPS: Record<number, [number, number][]> = {
  1: [[12, 12]],
  2: [[8, 8], [16, 16]],
  3: [[8, 8], [12, 12], [16, 16]],
  4: [[8, 8], [16, 8], [8, 16], [16, 16]],
  5: [[8, 8], [16, 8], [12, 12], [8, 16], [16, 16]],
  6: [[8, 8], [16, 8], [8, 12], [16, 12], [8, 16], [16, 16]],
};
export function DiceFace({ value, size = 36, spinning = false }: { value: number | null; size?: number; spinning?: boolean }) {
  if (value === null) return <Icon name="dice" size={size} />;
  const maskId = `rt-dice-${value}`;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" style={{ display: "inline-block", animation: spinning ? "dSpin 0.5s ease infinite" : "none" }}>
      <mask id={maskId}>
        <rect width="24" height="24" fill="white" />
        {DICE_PIPS[value].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.6" fill="black" />)}
      </mask>
      <rect x="3" y="3" width="18" height="18" rx="5" fill="currentColor" mask={`url(#${maskId})`} />
    </svg>
  );
}


export function RaceTrackStyles() {
  return (
    <style>{`
      @keyframes fxRingExpand{0%{r:4;opacity:1;stroke-width:4}70%{opacity:.55}100%{r:34;opacity:0;stroke-width:1}}
      @keyframes fxBurstIcon{0%{opacity:0;transform:scale(.3) translateY(6px)}18%{opacity:1;transform:scale(1.3) translateY(-4px)}80%{opacity:1;transform:scale(1.05) translateY(-10px)}100%{opacity:0;transform:scale(.9) translateY(-22px)}}
      @keyframes dSpin{0%{transform:rotate(0) scale(1)}25%{transform:rotate(50deg) scale(1.15)}60%{transform:rotate(-25deg) scale(.9)}100%{transform:rotate(0) scale(1)}}
      @keyframes rtToast{0%{opacity:0;transform:translate(-50%,10px)}15%{opacity:1;transform:translate(-50%,0)}85%{opacity:1;transform:translate(-50%,0)}100%{opacity:0;transform:translate(-50%,-6px)}}
      @keyframes rtConfetti{0%{transform:translateY(-20px) rotate(0deg);opacity:1}100%{transform:translateY(160px) rotate(360deg);opacity:0}}
      @keyframes rtSpeedLine{0%{transform:translateX(-130%);opacity:0}12%{opacity:.5}88%{opacity:.5}100%{transform:translateX(230%);opacity:0}}
      @keyframes rtLightPulse{0%,100%{opacity:.4}50%{opacity:1}}
      .rt-btn:hover:not(:disabled){filter:brightness(1.08)}
      .rt-btn:active:not(:disabled){transform:translate(4px,4px) !important;box-shadow:0 0 0 #1A1A2E !important}
      .rt-btn:disabled{opacity:.4;cursor:not-allowed}
      .rt-chip:hover{filter:brightness(1.2)}
    `}</style>
  );
}

export type BoardRacer = { id: string | number; pos: number; bg: string; marker: ReactNode };

// `width` 800 is the classroom board, scaled to fit. On a phone the solo game passes the real width
// instead, so the spaces stay big enough to see.
export function RaceBoard({ track, zones, height, width = 800, racers, fxRing }: {
  track: TrackSpace[]; zones: ZoneDef[]; height: number; width?: number; racers: BoardRacer[]; fxRing: FxRing | null;
}) {
  const TPOS = useMemo(() => computeTrackPositions(height, width), [height, width]);
  const TRACK_PATH_D = TPOS.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ") + " Z";
  const narrow = width < 640;
  const dot = narrow ? 12 : 14;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} style={{ width: "100%", height: "auto", display: "block" }}>
      <defs>
        <radialGradient id="rtbg" cx="50%" cy="50%" r="65%">
          <stop offset="0%" stopColor="#0E1F38" />
          <stop offset="100%" stopColor="#050C17" />
        </radialGradient>
      </defs>
      <rect x={0} y={0} width={width} height={height} fill="url(#rtbg)" />
      <path d={TRACK_PATH_D} fill="none" stroke="#0F1F35" strokeWidth={32} strokeLinejoin="round" />
      {zones.map((zone, zi) => {
        const zoneStart = zi === 0 ? 0 : zones[zi - 1].end;
        const pts = TPOS.slice(zoneStart, zone.end + 1);
        if (pts.length < 2) return null;
        const segD = pts.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ");
        return <path key={zone.id} d={segD} fill="none" stroke={zone.color} strokeWidth={20} strokeLinejoin="round" strokeLinecap="round" opacity={0.22} />;
      })}
      <path d={TRACK_PATH_D} fill="none" stroke="#F7C94840" strokeWidth={1.5} strokeDasharray="8 12" strokeLinejoin="round" />
      {zones.slice(0, -1).map(({ end: boundary }, bi) => {
        const nextZone = zones[bi + 1];
        const pos = TPOS[boundary];
        // Labels sit in the free margin above or below the track, never on it or in the middle.
        const lx = Math.min(Math.max(pos.x, 58), width - 58);
        const ly = pos.y < height / 2 ? 18 : height - 20;
        return (
          <g key={boundary}>
            <circle cx={pos.x} cy={pos.y} r={narrow ? 12 : 16} fill="#0D1E36" stroke={nextZone.color} strokeWidth={2.5} />
            <text x={pos.x} y={pos.y + 1} textAnchor="middle" dominantBaseline="middle" fontSize={10} fill={nextZone.color} fontWeight="bold">▶</text>
            <rect x={lx - 54} y={ly - 13} width={108} height={26} rx={8} fill="#0D1E36" stroke={nextZone.color} strokeWidth={1.5} opacity={0.9} />
            <g transform={`translate(${lx - 48},${ly - 7})`} style={{ color: nextZone.color }}><Icon name={nextZone.icon} size={14} /></g>
            <text x={lx + 9} y={ly + 1} textAnchor="middle" dominantBaseline="middle" fontSize={13} fontWeight="bold" fill={nextZone.color}>{nextZone.short}</text>
          </g>
        );
      })}
      {TPOS.map((pos, i) => {
        const sp = track[i];
        const isSE = i === 0 || i === TOTAL;
        const r = isSE ? (narrow ? 13 : 15) : narrow ? 9 : 11.5;
        const col = sp.banana ? "#FFE066" : sp.color;
        const dotIcon: IconName | null = sp.banana ? "banana" : (sp.icon ?? null);
        return (
          <g key={i}>
            <circle cx={pos.x} cy={pos.y} r={r} fill={col} stroke="#fff" strokeWidth={isSE ? 2 : 1.2} opacity={0.92} />
            {dotIcon && !isSE && <g transform={`translate(${pos.x - dot / 2},${pos.y - dot / 2})`} style={{ color: "#150F00" }}><Icon name={dotIcon} size={dot} /></g>}
            {i === 0 && (
              <>
                <text x={pos.x + 34} y={pos.y - 37} fill="#4ADE80" fontSize={14} fontWeight="bold">START</text>
              </>
            )}
            {i === TOTAL && (
              <>
                <g transform={`translate(${pos.x - 9},${pos.y - 9})`} style={{ color: "#150F00" }}><Icon name="checkeredFlag" size={18} /></g>
                <text transform={`translate(${pos.x - 27},${pos.y + 14}) rotate(-90)`} textAnchor="middle" fill="#F7C948" fontSize={14} fontWeight="bold">FINISH</text>
              </>
            )}
          </g>
        );
      })}
      {racers.map((t, ti) => {
        const pos = TPOS[t.pos];
        const same = racers.filter((o, j) => j < ti && o.pos === t.pos).length;
        const ox = racers.length > 1 ? (same % 3) * 22 - 18 : 0;
        const oy = Math.floor(same / 3) * -14;
        return (
          <g key={t.id} style={{ transition: "transform 0.65s cubic-bezier(0.34,1.2,0.4,1)" }} transform={`translate(${pos.x + ox},${pos.y + oy - 12})`}>
            <circle r={19} fill={t.bg} opacity={0.3} />
            <circle r={16} fill={t.bg} stroke="#fff" strokeWidth={2} />
            {t.marker}
          </g>
        );
      })}
      {fxRing && (
        <g key={fxRing.key}>
          <circle cx={TPOS[fxRing.idx].x} cy={TPOS[fxRing.idx].y} r={4} fill="none" stroke={fxRing.color} style={{ animation: "fxRingExpand 0.9s ease-out forwards" }} />
          {fxRing.icon && (
            <g transform={`translate(${TPOS[fxRing.idx].x - 9},${TPOS[fxRing.idx].y - 23})`} style={{ color: fxRing.color, animation: "fxBurstIcon 1.2s ease-out forwards" }}>
              <Icon name={fxRing.icon} size={18} />
            </g>
          )}
        </g>
      )}
    </svg>
  );
}

import { WARDROBE_BY_ID, type Equipped } from "../../data/studentWardrobe";

// The student's mascot with whatever they are wearing: the background colour, a hat above, glasses
// on the face, and something held at the side. All emoji layered by position, so any size works.
export function StudentAvatar({ mascot, equipped, size }: { mascot: string; equipped: Equipped; size: number }) {
  const bg = equipped.bg ? WARDROBE_BY_ID.get(equipped.bg) : undefined;
  const hat = equipped.hat ? WARDROBE_BY_ID.get(equipped.hat) : undefined;
  const face = equipped.face ? WARDROBE_BY_ID.get(equipped.face) : undefined;
  const held = equipped.held ? WARDROBE_BY_ID.get(equipped.held) : undefined;
  const layer: React.CSSProperties = { position: "absolute", lineHeight: 1, pointerEvents: "none" };
  return (
    <div style={{ position: "relative", width: size, height: size }}>
      <div style={{
        position: "absolute", inset: 0, borderRadius: "50%", overflow: "hidden",
        background: bg?.colors ? `linear-gradient(160deg,${bg.colors[0]},${bg.colors[1]})` : "#FFFFFF",
        display: "flex", alignItems: "center", justifyContent: "center", fontSize: size * 0.5,
      }}>
        <span style={{ lineHeight: 1 }}>{mascot}</span>
      </div>
      {face?.emoji && <span style={{ ...layer, left: "50%", top: "40%", transform: "translateX(-50%)", fontSize: size * 0.32 }}>{face.emoji}</span>}
      {hat?.emoji && <span style={{ ...layer, left: "50%", top: -size * 0.2, transform: "translateX(-50%) rotate(-8deg)", fontSize: size * 0.38 }}>{hat.emoji}</span>}
      {held?.emoji && <span style={{ ...layer, right: -size * 0.08, bottom: -size * 0.04, fontSize: size * 0.34 }}>{held.emoji}</span>}
    </div>
  );
}
